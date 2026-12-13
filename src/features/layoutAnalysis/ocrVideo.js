import { findDifficultyBadges, locateDifficulty } from './ocrBadge.js';
import { locatePanelRows, readRegion, wordsInside } from './ocrReadRegion.js';
import { normalizedTitle } from './ocrAgreement.js';
import { readLabels } from './ocrLabels.js';
import { buildOcrEvidence, usableBannerText } from './ocrEvidence.js';

const readRow = async (worker, canvas, box, role, initial, weak, anchored) => {
  const reads = initial ? [{ ...initial, partial: weak || initial.span < box.width * 0.6 }] : [];
  if (initial && !weak && initial.confidence >= 75 && initial.span >= box.width * 0.6
      && normalizedTitle(initial.text).length >= 5 && usableBannerText(initial.text, role, anchored)) return reads;
  const direct = await readRegion(worker, canvas, box);
  reads.push({ ...direct, isolated: true });
  if (direct.confidence < 70 || !usableBannerText(direct.text, role, anchored)) {
    const gray = await readRegion(worker, canvas, box, { gray: true });
    reads.push({ ...gray, isolated: true });
  }
  return reads;
};

const readPanel = async (worker, { canvas, lines, rows, badge, confirmed }) => {
  if (!rows) return { title: [], artist: [] };
  const [title, artist] = rows.map(box => wordsInside(lines, box));
  const wrongSize = title && artist && title.height < artist.height * 1.1;
  const anchored = !!badge;
  return {
    title: await readRow(worker, canvas, rows[0], 'title', title, wrongSize, anchored),
    artist: await readRow(worker, canvas, rows[1], 'artist', artist, wrongSize, anchored),
    confirmed, anchored,
  };
};

const near = (a, b, size) => Math.abs(a - b) <= size * 0.02 + 1;
const samePanel = (a, b, { width, height }) => !!a && !!b && a.every((box, i) => near(box.top, b[i].top, height)
  && near(box.height, b[i].height, height) && near(box.left, b[i].left, width) && near(box.width, b[i].width, width));

// A badge registers the song panel. Without one, rows found in a single frame
// can be a broadcast overlay or a notice, so partial text may leave only from
// a position that a second frame confirms.
const confirmPanels = frames => frames.forEach(frame => {
  frame.confirmed = !!frame.badge || frames.some(other => other !== frame && !other.badge
    && samePanel(frame.rows, other.rows, frame.canvas));
});

// Restrict the expensive first pass to the title panel when the badge
// supplies a registration. Translate the word boxes back to game coordinates.
const firstReading = async (worker, frame) => {
  let image = frame.canvas;
  let left = 0, top = 0;
  if (frame.badge && frame.rows) {
    const [title, artist] = frame.rows;
    left = Math.min(title.left, artist.left);
    top = title.top;
    image = frame.canvas.ownerDocument.createElement('canvas');
    image.width = Math.max(title.left + title.width, artist.left + artist.width) - left;
    image.height = artist.top + artist.height - top;
    image.getContext('2d').drawImage(frame.canvas, left, top, image.width, image.height, 0, 0, image.width, image.height);
  }
  const { data } = await worker.recognize(image, {}, { blocks: true, text: true });
  const move = item => {
    if (!item.bbox) return item;
    const { x0, x1, y0, y1 } = item.bbox;
    return { ...item, bbox: { x0: x0 + left, x1: x1 + left, y0: y0 + top, y1: y1 + top } };
  };
  frame.text = (data.text || '').trim();
  frame.lines = (data.blocks || []).flatMap(block => (block.paragraphs || []).flatMap(p => p.lines || []))
    .map(line => ({ ...move(line), words: (line.words || []).map(move) }));
};

// Files and shares have the same game coordinates once ocrRegion has applied
// the content rectangle. Do not pool words across frames before voting.
export const recognizeVideoBanner = async (worker, frames, side) => {
  const images = frames.map(({ canvas }) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
  const location = locateDifficulty(images.map(findDifficultyBadges), side);
  const selected = frames.map(({ canvas }, index) => {
    const badge = location.boxes[index];
    return { canvas, badge, rows: locatePanelRows(images[index], badge) };
  }).sort((a, b) => Number(!!b.badge) - Number(!!a.badge) || Number(!!b.rows) - Number(!!a.rows)).slice(0, 3);
  confirmPanels(selected);
  for (const frame of selected) await firstReading(worker, frame);
  const labels = await readLabels(worker, selected, location);
  const panels = [];
  for (const frame of selected) panels.push(await readPanel(worker, frame));
  const evidence = buildOcrEvidence(panels, labels);
  if (!location.boxes.length && !evidence.titles.length && !evidence.artists.length && !evidence.bannerLines.length) {
    // A timer and a difficulty label alone are also shown outside a game.
    labels.difficulties = evidence.difficulties = [];
    labels.colorDifficulty = labels.textDifficulty = labels.difficultyEvidence = null;
    labels.levels.best = evidence.level = null;
  }
  const raw = [...new Set(selected.map(frame => frame.text).filter(Boolean))];
  return { titles: evidence.titles, artists: evidence.artists, ...labels, raw, evidence };
};
