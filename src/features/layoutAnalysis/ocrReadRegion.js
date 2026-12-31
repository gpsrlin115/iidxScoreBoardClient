import { findBannerRows } from './ocrRows.js';

// Registration on the active badge works even when the top panel border is
// faint or touches a very long song title. Vertical offsets are fractions of
// the game crop height. Never sample the player's name, score or chat.
const panelRows = (image, badge) => {
  const cx = badge.left + badge.width / 2 + (badge.side === 'P1' ? 1 : -1) * image.width * 0.192;
  return [[0.339, 0.181, 0.28], [0.181, 0.075, 0.24]].map(([from, to, halfWidth]) => {
    const left = Math.max(0, Math.round(cx - image.width * halfWidth));
    const right = Math.min(image.width, Math.round(cx + image.width * halfWidth));
    const top = Math.max(0, Math.round(badge.top - image.height * from));
    return { left, top, width: right - left, height: Math.round(badge.top - image.height * to) - top, center: Math.round(cx) };
  });
};

// Trim the sloping frame decoration outside the central text. Blank gaps
// inside a name or between scripts must still be narrower than a full glyph.
const trimPanel = ({ data, width }, box) => {
  const center = box.center ?? Math.round(box.left + box.width / 2);
  const bright = x => {
    let n = 0;
    for (let y = box.top; y < box.top + box.height; y++) {
      const i = (width * y + x) * 4;
      const low = Math.min(data[i], data[i + 1], data[i + 2]);
      if (low >= 143 && Math.max(data[i], data[i + 1], data[i + 2]) - low < 65) n++;
    }
    return n >= Math.max(2, box.height * 0.105);
  };
  const lastGlyph = direction => {
    let last = center;
    for (let x = center; x >= box.left && x < box.left + box.width; x += direction) {
      if (Math.abs(x - last) > box.height * 0.9) break;
      if (bright(x)) last = x;
    }
    return last;
  };
  const left = lastGlyph(-1), right = lastGlyph(1);
  if (right - left < box.height * 0.18) return box;
  const pad = Math.round(box.height * 0.44);
  const radius = Math.max(center - left, right - center) + pad;
  const start = Math.max(box.left, center - radius);
  return { ...box, left: start, width: Math.min(box.left + box.width, center + radius + 1) - start };
};

export const locatePanelRows = (image, badge) => {
  if (badge) return panelRows(image, badge).map(box => trimPanel(image, box));
  const rows = findBannerRows(image);
  if (!rows || rows.some(row => row.top + row.height > image.height * 0.52)) return null;
  return rows;
};

const inside = ({ x0, x1, y0, y1 } = {}, box) => x0 < x1 && y0 < y1
  && x0 >= box.left && x1 <= box.left + box.width
  && (y0 + y1) / 2 >= box.top && (y0 + y1) / 2 < box.top + box.height
  && y1 - y0 <= box.height * 1.3;

// A line box often includes borders or an adjacent line. Measure the actual
// word boxes first and use a line box only if the engine gave no word boxes.
export const wordsInside = (lines, box) => {
  const words = lines.flatMap(line => line.words?.some(word => word.bbox) ? line.words : [line])
    .filter(word => word.text?.trim() && inside(word.bbox, box))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);
  if (!words.length) return null;
  const top = Math.min(...words.map(word => word.bbox.y0)), bottom = Math.max(...words.map(word => word.bbox.y1));
  const confidence = words.reduce((n, word) => n + (word.confidence || 0), 0) / words.length;
  const span = Math.max(...words.map(word => word.bbox.x1)) - words[0].bbox.x0;
  return { text: words.map(word => word.text.trim()).join(' '), confidence, height: bottom - top, span };
};

const grayscale = (context, width, height) => {
  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    // White lettering on a coloured plate. The least bright channel suppresses
    // saturated background colours better than a simple average.
    const ink = Math.min(data[i], data[i + 1], data[i + 2]);
    data[i] = data[i + 1] = data[i + 2] = 255 - (ink - 100) * 2;
  }
  context.putImageData(pixels, 0, 0);
};

export const readRegion = async (worker, canvas, box, { gray = false, whitelist = null } = {}) => {
  const crop = canvas.ownerDocument.createElement('canvas');
  const scale = Math.max(2, Math.min(4, Math.round(48 / box.height)));
  crop.width = box.width * scale + 24;
  crop.height = box.height * scale + 24;
  const context = crop.getContext('2d');
  context.fillStyle = '#222';
  context.fillRect(0, 0, crop.width, crop.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, box.left, box.top, box.width, box.height, 12, 12, box.width * scale, box.height * scale);
  if (gray) grayscale(context, crop.width, crop.height);
  const params = { tessedit_pageseg_mode: '7' };
  if (whitelist) params.tessedit_char_whitelist = whitelist;
  const { data } = await worker.recognize(crop, params, { text: true });
  return { text: (data.text || '').trim(), confidence: data.confidence || 0 };
};
