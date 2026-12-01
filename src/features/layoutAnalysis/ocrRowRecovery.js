import { findBannerRows } from './ocrRows.js';
import { cleanWords, hasClock, shortTitleReading, SCREEN_WORDS } from './ocrTitle.js';
import { agreedTitleCandidates } from './ocrShared.js';
import { agreedArtistCandidates } from './ocrArtist.js';

const MIN_ARTIST_CONFIDENCE = 50;
// How many times larger an artist row is read when the first reading misses.
const ENLARGED = 2;

const samePosition = (a, b) => a.every((box, i) => {
  const other = b[i];
  return Math.abs(box.top - other.top) <= box.height * 0.35
    && Math.abs(box.left + box.width / 2 - other.left - other.width / 2) <= box.height;
});

const screenLabel = text => {
  if (hasClock(text)) return true;
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words.every(word => SCREEN_WORDS.has(word)
    || /^(?:\d+|ex|fc|aaa|(?:lv|level|another|hyper|normal|leggendaria|beginner)\d*)$/.test(word));
};

function rowImage(canvas, box, scale) {
  const crop = canvas.ownerDocument.createElement('canvas');
  crop.width = box.width;
  crop.height = box.height;
  crop.getContext('2d').drawImage(canvas, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
  if (scale === 1) return crop;
  const enlarged = canvas.ownerDocument.createElement('canvas');
  enlarged.width = box.width * scale;
  enlarged.height = box.height * scale;
  const context = enlarged.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(crop, 0, 0, enlarged.width, enlarged.height);
  return enlarged;
}

async function readLines(worker, canvas, box, scale = 1) {
  const { data } = await worker.recognize(rowImage(canvas, box, scale), {}, { blocks: true, text: true });
  return (data.blocks || []).flatMap(block => (block.paragraphs || []).flatMap(p => p.lines || []));
}

// The one line a row holds, unless it is screen text.
const rowLine = lines => (lines.length === 1 && !screenLabel(lines[0].text) ? lines[0] : null);
const confident = line => (line && line.confidence >= MIN_ARTIST_CONFIDENCE ? line : null);

// "D.J. Amuro" was read right at 14-28 confidence, and at 91-93 when the same
// row was enlarged. Only an artist row that missed gets that second look, and
// the enlarged reading has to pass the same checks. Screen text is not looked
// at again. Nor is a title: a partly legible title, enlarged, can come back as
// a fragment of its name, and a fragment can match a different song.
async function readArtist(worker, canvas, box) {
  const lines = await readLines(worker, canvas, box);
  if (lines.length === 1 && screenLabel(lines[0].text)) return null;
  return confident(rowLine(lines))
    || confident(rowLine(await readLines(worker, canvas, box, ENLARGED)));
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
    const title = rowLine(await readLines(worker, canvas, rows[0]));
    const artist = await readArtist(worker, canvas, rows[1]);
    if (title) {
      const text = cleanWords(title).join(' ');
      titles.push({ text: shortTitleReading(text) || text, line: title });
    }
    if (artist) artists.push(artist);
  }
  return { titles: agreedTitleCandidates(titles), artists: agreedArtistCandidates(artists) };
}
