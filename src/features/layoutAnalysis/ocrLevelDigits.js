// A pale plate can erase the gap between "Lv." and a narrow glyph during
// binarisation. In the original pixels count only separated, near-solid
// vertical strokes after the marker. Rounded or connected digits need OCR.
export function pairedLevelStrokes({ data, width, height }) {
  if (height < 10 || width < 30) return null;
  const h = Math.ceil(height * 0.82);
  const counts = new Uint16Array(width);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) >= 191) counts[x]++;
    }
  }
  // Require the tall L and a low v on the left. Straight bars on their own
  // could be trim or separators rather than a level display.
  const marker = counts.slice(Math.round(width * 0.08), Math.round(width * 0.3));
  const small = counts.slice(Math.round(width * 0.3), Math.round(width * 0.45));
  if (!marker.some(n => n >= h * 0.4) || small.filter(n => n > 0 && n < h * 0.4).length < small.length / 2) return null;

  const strokes = [];
  for (let x = Math.round(width * 0.53); x < width * 0.93; x++) {
    if (!counts[x]) continue;
    const start = x;
    let peak = 0;
    while (x < width && counts[x]) {
      peak = Math.max(peak, counts[x]);
      x++;
    }
    if (peak < h * 0.44 || peak > h * 0.78 || x - start > h * 0.36) return null;
    strokes.push({ start, peak });
  }
  if (strokes.length !== 2) return null;
  const [a, b] = strokes;
  const separation = (b.start - a.start) / width;
  if (separation < 0.13 || separation > 0.25 || Math.abs(a.peak - b.peak) > h * 0.13) return null;
  return 'II';
}
