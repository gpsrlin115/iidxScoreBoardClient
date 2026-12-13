// Coordinates here refer to the top crop returned by ocrRegion, not the window.
// Locate the coloured component first, then check its inset, lettering and the
// separate Lv. label below it. A stage light of the right hue is insufficient.
const NAMES = ['NORMAL', 'HYPER', 'ANOTHER', 'LEGGENDARIA'];
const sideName = side => ({ '1P': 'P1', '2P': 'P2', P1: 'P1', P2: 'P2' })[side] || null;

const hueClass = (r, g, b) => {
  const value = Math.max(r, g, b);
  const delta = value - Math.min(r, g, b);
  if (value < 44 || value > 228 || delta < value * 0.48) return 0;
  const sector = value === r ? (g - b) / delta : value === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  const hue = (sector * 60 + 360) % 360;
  if (hue >= 342 || hue < 17) return 3;
  if (hue >= 25 && hue <= 65) return 2;
  if (hue >= 190 && hue <= 252) return 1;
  if (hue >= 266 && hue <= 321) return 4;
  return 0;
};

const component = (colors, first, width, queue) => {
  let left = width, right = 0, top = Infinity, bottom = 0;
  queue.length = 0;
  queue.push(first);
  colors[first] = 0;
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    const x = at % width, y = Math.floor(at / width);
    left = Math.min(x, left);
    right = Math.max(x + 1, right);
    top = Math.min(y, top);
    bottom = Math.max(y + 1, bottom);
    for (const next of [at - 1, at + 1, at - width, at + width]) {
      if (!colors[next]) continue;
      colors[next] = 0;
      queue.push(next);
    }
  }
  return { left, top, width: right - left, height: bottom - top };
};

const white = (data, i) => {
  const low = Math.min(data[i], data[i + 1], data[i + 2]);
  return low >= 160 && Math.max(data[i], data[i + 1], data[i + 2]) - low < 72;
};

const insetClass = ({ data, width }, box) => {
  const counts = [0, 0, 0, 0, 0];
  let light = 0, area = 0;
  const left = Math.ceil(box.left + box.width * 0.075);
  const top = Math.ceil(box.top + box.height * 0.16);
  for (let y = top; y < box.top + box.height * 0.84; y++) {
    for (let x = left; x < box.left + box.width * 0.925; x++) {
      const i = 4 * (y * width + x);
      // Yellow backgrounds bleed into white lettering after chroma subsampling.
    if (white(data, i) || (data[i] > 222 && data[i + 1] > 210 && data[i + 2] > 126)) light++;
      counts[hueClass(data[i], data[i + 1], data[i + 2])]++;
      area++;
    }
  }
  const colored = area - counts[0];
  if (light < area * 0.018 || light > area * 0.58 || colored < area * 0.24) return null;
  const index = counts.findIndex((n, i) => i > 0 && n >= colored * 0.83);
  return NAMES[index - 1] || null;
};

export const levelBox = box => ({
  left: Math.round(box.left + box.width * 0.205),
  top: box.top + box.height,
  width: Math.round(box.width * 0.59),
  height: Math.round(box.height * 1.07),
});

const hasLevel = ({ data, width, height }, box) => {
  const level = levelBox(box);
  if (level.top + level.height > height) return false;
  let light = 0, min = width, max = 0;
  for (let y = level.top; y < level.top + level.height; y++) {
    for (let x = level.left; x < level.left + level.width; x++) {
      if (!white(data, 4 * (y * width + x))) continue;
      light++;
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
  }
  const fraction = light / (level.width * level.height);
  return fraction >= 0.018 && fraction < 0.46 && max - min >= level.width * 0.22;
};

// The graph can sit between the movie and the lane grid. In that layout
// a 2P badge is left of the screen centre. Check which adjacent panel actually
// contains the two centred text rows instead of reflecting the 1P coordinates.
const panelInk = ({ data, width, height }, box, center) => {
  const x = Math.round(center * width);
  const radius = Math.round(box.width * 0.47);
  let count = 0;
  for (let y = Math.max(0, Math.round(box.top - height * 0.34)); y < box.top - height * 0.075; y++) {
    for (let column = Math.max(0, x - radius); column < Math.min(width, x + radius); column++) {
      if (white(data, 4 * (y * width + column))) count++;
    }
  }
  return count / (2 * radius * height * 0.265);
};

const playerSlot = (image, box, cx, cy) => {
  if (cx < 0.24 || cx > 0.875) return null;
  const left = panelInk(image, box, cx - 0.192);
  const right = panelInk(image, box, cx + 0.192);
  if (left > 0.022 && left > right * 1.8) return 'P2';
  if (right > 0.022 && right > left * 1.8) return 'P1';
  if (cy < 0.46) return null;
  return cx <= 0.51 ? 'P1' : cx >= 0.57 ? 'P2' : null;
};

export const findDifficultyBadges = image => {
  const { width, height, data } = image;
  const colors = new Uint8Array(width * height);
  const queue = [], found = [];
  const from = Math.floor(height * 0.30), to = Math.ceil(height * 0.74);
  for (let y = from; y < to; y++) {
    for (let x = Math.ceil(width * 0.12); x < width * 0.97; x++) {
      const at = y * width + x;
      colors[at] = hueClass(data[4 * at], data[4 * at + 1], data[4 * at + 2]);
    }
  }
  for (let at = from * width; at < to * width; at++) {
    if (!colors[at]) continue;
    const box = component(colors, at, width, queue);
    const w = box.width / width, h = box.height / height;
    const cx = (box.left + box.width / 2) / width, cy = (box.top + box.height / 2) / height;
    if (w < 0.105 || w > 0.21 || h < 0.065 || h > 0.165 || w / h < 0.83 || w / h > 2.2
        || cy < 0.365 || cy > 0.67 || queue.length < box.width * box.height * 0.24) continue;
    const side = playerSlot(image, box, cx, cy);
    if (!side || !hasLevel(image, box)) continue;
    const difficulty = insetClass(image, box);
    if (difficulty) found.push({ ...box, side, difficulty });
  }
  return found;
};

const sameSlot = (a, b) => a.side === b.side && Math.abs(a.left - b.left) < a.width * 0.15
  && Math.abs(a.top - b.top) < a.height * 0.35 && Math.abs(a.width - b.width) < a.width * 0.22;

// One vote per frame. Do not mix players or select a player on colour alone
// when both slots are occupied and the playfield side is unknown. That holds
// however often each slot was seen: the active player's badge can be hidden or
// compressed away in most frames while the other player's stays readable.
export const locateDifficulty = (frames, side) => {
  const requested = sideName(side);
  const sides = new Set(frames.flat().map(box => box.side));
  if (!requested && sides.size > 1) return { boxes: [], color: null, ambiguous: true };
  const perFrame = frames.map(list => list.filter(box => !requested || box.side === requested));
  const stable = perFrame.flat().map(anchor => perFrame.map(list => list.find(box => sameSlot(anchor, box)) || null))
    .filter(group => group.filter(Boolean).length >= 3);
  const group = stable[0];
  if (!group) {
    const ambiguous = sides.size > 1 || (requested && sides.size === 1 && !sides.has(requested));
    return { boxes: [], color: null, ambiguous: !!ambiguous };
  }
  const first = group.find(Boolean);
  if (stable.some(other => !sameSlot(first, other.find(Boolean)))) return { boxes: [], color: null, ambiguous: true };
  const color = NAMES.find(name => group.filter(box => box?.difficulty === name).length >= 3);
  return { boxes: group, color: color || null, ambiguous: false };
};
