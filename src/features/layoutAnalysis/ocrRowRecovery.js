import { findBannerRows } from './ocrRows.js';
import { cleanWords, shortTitleReading, SCREEN_WORDS } from './ocrTitle.js';
import { agreedTitleCandidates } from './ocrShared.js';
import { agreedArtistCandidates } from './ocrArtist.js';

const samePosition = (a, b) => a.every((box, i) => {
  const other = b[i];
  return Math.abs(box.top - other.top) <= box.height * 0.35
    && Math.abs(box.left + box.width / 2 - other.left - other.width / 2) <= box.height;
});

const screenLabel = text => {
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words.every(word => SCREEN_WORDS.has(word)
    || /^(?:\d+|ex|fc|aaa|(?:lv|level|another|hyper|normal|leggendaria|beginner)\d*)$/.test(word));
};

async function readRow(worker, canvas, box) {
  const crop = canvas.ownerDocument.createElement('canvas');
  crop.width = box.width;
  crop.height = box.height;
  crop.getContext('2d').drawImage(canvas, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
  const { data } = await worker.recognize(crop, {}, { blocks: true, text: true });
  const lines = (data.blocks || []).flatMap(block => (block.paragraphs || []).flatMap(p => p.lines || []));
  if (lines.length !== 1 || screenLabel(lines[0].text)) return null;
  return lines[0];
}

// Each vote is from a different sampled frame. A visible pair of rows is enough
// to locate an artist even when the title's lettering cannot be recognized.
export async function recoverBannerRows(worker, canvases) {
  const frames = canvases.map(canvas => ({
    canvas,
    rows: findBannerRows(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)),
  })).filter(frame => frame.rows);
  const groups = frames.map(anchor => frames.filter(frame => samePosition(anchor.rows, frame.rows)));
  const stable = groups.sort((a, b) => b.length - a.length)[0] || [];
  if (stable.length < 2) return null;
  const titles = [];
  const artists = [];
  for (const { canvas, rows } of stable) {
    const title = await readRow(worker, canvas, rows[0]);
    const artist = await readRow(worker, canvas, rows[1]);
    if (title) {
      const text = cleanWords(title).join(' ');
      titles.push({ text: shortTitleReading(text) || text, line: title });
    }
    if (artist && artist.confidence >= 50) artists.push(artist);
  }
  return { titles: agreedTitleCandidates(titles), artists: agreedArtistCandidates(artists) };
}
