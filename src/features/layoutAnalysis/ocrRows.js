// How much darker the panel must be than what is just above its top edge.
// The teal and silver screens measured so far pass at 40. The pink-gray screen
// draws only a faint separator, 6.75-27.5 across sampled points, and had no
// edge at 40. A frame tries 10 only when 40 finds no rows, so a screen with a
// strong edge never trades it for a longer faint one.
const EDGE_DROPS = [40, 10];

// Locate the dark title panel below a long horizontal brightness transition.
// All coordinates are relative to the sampled video, including translated 1P/2P layouts.
function panelEdges(data, width, height, drop) {
  const luma = (x, y) => {
    const i = 4 * (y * width + x);
    return (data[i] + 2 * data[i + 1] + data[i + 2]) / 4;
  };
  const step = Math.max(2, Math.round(width / 200));
  const dy = Math.max(1, Math.round(height / 100));
  const edges = [];
  for (let y = dy; y < height * 0.45; y += dy) {
    let left = null;
    for (let x = 0; x <= width + step; x += step) {
      const edge = x < width && luma(x, y + dy) < 80 && luma(x, y - dy) - luma(x, y + dy) > drop;
      if (edge && left === null) left = x;
      if (!edge && left !== null) {
        if (x - left >= width * 0.18) edges.push({ left, right: Math.min(x, width), y });
        left = null;
      }
    }
  }
  return edges.sort((a, b) => (b.right - b.left) - (a.right - a.left));
}

function textBands(data, width, height, edge) {
  const inset = Math.round((edge.right - edge.left) * 0.09);
  const start = edge.left + inset;
  const end = edge.right - inset;
  const bands = [];
  let band;
  for (let y = edge.y + 1; y < Math.min(height, edge.y + height * 0.35); y++) {
    let left = end, right = start, bright = 0, dark = 0;
    for (let x = start; x < end; x++) {
      const i = 4 * (y * width + x);
      const lo = Math.min(data[i], data[i + 1], data[i + 2]);
      const hi = Math.max(data[i], data[i + 1], data[i + 2]);
      if (hi < 90) dark++;
      if (lo >= 125 && hi - lo <= 65) {
        left = Math.min(left, x);
        right = x + 1;
        bright++;
      }
    }
    if (dark < (end - start) * 0.55 || bright < 2) { band = null; continue; }
    if (!band) {
      band = { top: y, bottom: y + 1, left, right };
      bands.push(band);
    }
    band.bottom = y + 1;
    band.left = Math.min(band.left, left);
    band.right = Math.max(band.right, right);
  }
  return bands.filter(b => b.bottom - b.top >= Math.max(3, height * 0.025)
    && b.bottom - b.top <= height * 0.2 && b.right - b.left < (end - start) * 0.97);
}

export function findBannerRows(image) {
  for (const drop of EDGE_DROPS) {
    const rows = rowsBelowEdges(image, drop);
    if (rows) return rows;
  }
  return null;
}

function rowsBelowEdges({ data, width, height }, drop) {
  for (const edge of panelEdges(data, width, height, drop)) {
    const [title, artist] = textBands(data, width, height, edge);
    if (!artist) continue;
    const span = edge.right - edge.left;
    const centered = b => Math.abs((b.left + b.right - edge.left - edge.right) / 2) < span * 0.13;
    const gap = artist.top - title.bottom;
    if (!centered(title) || !centered(artist) || gap < 1 || gap > height * 0.11) continue;
    const pad = Math.max(2, Math.round((title.bottom - title.top) * 0.75));
    const left = Math.max(edge.left, Math.min(title.left, artist.left) - pad);
    const right = Math.min(edge.right, Math.max(title.right, artist.right) + pad);
    const margin = Math.max(1, Math.min(Math.floor(gap / 2), Math.round(height * 0.025)));
    const box = b => ({ left, top: Math.max(0, b.top - margin), width: right - left,
      height: Math.min(height, b.bottom + margin) - Math.max(0, b.top - margin) });
    return [box(title), box(artist)];
  }
  return null;
}
