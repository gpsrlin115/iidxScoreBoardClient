// Only accept paired, near-black bars that uncover a wide game frame with a
// visible transition on both sides. A dark stage or a single browser toolbar
// is not an instruction to recenter the banner.
const barSize = (length, cross, sample) => {
  const visible = index => {
    let n = 0;
    for (let i = 0; i < cross; i++) if (sample(index, i) > 23) n++;
    return n / cross;
  };
  const depth = step => {
    const at = i => visible(step === 1 ? i : length - 1 - i);
    let size = 0;
    while (size < length * 0.4 && at(size) < 0.012) size++;
    if (size < 2 || size >= length * 0.4) return 0;
    return Math.max(at(size), at(size + 1), at(size + 2)) > 0.16 ? size : 0;
  };
  const a = depth(1), b = depth(-1);
  return a && b && Math.abs(a - b) <= Math.max(2, length * 0.012) ? Math.round((a + b) / 2) : 0;
};

export const gameRectFromBars = ({ width, height, data }, sourceWidth, sourceHeight) => {
  const value = (x, y) => {
    const i = (y * width + x) * 4;
    return Math.max(data[i], data[i + 1], data[i + 2]);
  };
  const x = Math.round(barSize(width, height, value) * sourceWidth / width);
  const y = Math.round(barSize(height, width, (row, col) => value(col, row)) * sourceHeight / height);
  if (!x && !y) return null;
  const w = sourceWidth - 2 * x, h = sourceHeight - 2 * y;
  if (w < 240 || h < 135 || Math.abs(w / h - 16 / 9) > 0.065) return null;
  return { x, y, width: w, height: h };
};

// Bars are looked for inside `within` (the whole frame when absent); the
// result is in frame coordinates.
export const measureGameRect = (frame, width, height, within = null) => {
  const area = within ?? { x: 0, y: 0, width, height };
  const sample = document.createElement('canvas');
  const scale = Math.min(1, 384 / Math.max(area.width, area.height));
  sample.width = Math.round(area.width * scale);
  sample.height = Math.round(area.height * scale);
  const context = sample.getContext('2d', { willReadFrequently: true });
  context.drawImage(frame, area.x, area.y, area.width, area.height, 0, 0, sample.width, sample.height);
  const rect = gameRectFromBars(context.getImageData(0, 0, sample.width, sample.height), area.width, area.height);
  return rect && { ...rect, x: rect.x + area.x, y: rect.y + area.y };
};

export const stableGameCrops = frames => {
  const measured = frames.filter(frame => frame.measured);
  const groups = measured.map(({ rect }) => measured.filter(other =>
    Math.abs(other.rect.x - rect.x) < rect.width * 0.008 && Math.abs(other.rect.y - rect.y) < rect.height * 0.008));
  const stable = groups.sort((a, b) => b.length - a.length)[0];
  return stable?.length >= 3 ? stable.map(frame => frame.measured) : frames;
};
