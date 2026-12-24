import { pairedLevelStrokes } from './ocrLevelDigits.js';
import { levelBox } from './ocrBadge.js';
import { extractLevelTokens } from './ocrLevel.js';
import { DIFFICULTY_PATTERN } from './ocrTitle.js';
import { readRegion, wordsInside } from './ocrReadRegion.js';

const one = values => {
  const distinct = new Set(values.filter(value => value != null));
  return distinct.size === 1 ? [...distinct][0] : null;
};

const difficultyOf = text => one([...String(text).matchAll(DIFFICULTY_PATTERN)]
  .map(match => match[1].toUpperCase()).filter(name => name !== 'BEGINNER'));

const textConsensus = votes => one(votes.filter(value => value && votes.filter(v => v === value).length >= 2));

// The narrow "11" often splits into "I I". Only join those strokes when
// reading the isolated level box. Do not rewrite titles or arbitrary numbers.
export const levelTokens = text => {
  const value = String(text || '').normalize('NFKC')
    .replace(/((?:lv|level|レベル)\s*[.:]?\s*[0-9IlS|])\s+([0-9IlS|])\b/gi, '$1$2');
  return extractLevelTokens(value);
};

export const voteLevels = perFrame => {
  const values = perFrame.map(tokens => one(tokens.map(t => t.corrected))).filter(value => value != null);
  const level = textConsensus(values);
  return {
    perFrame, raw: perFrame.flat().map(token => token.raw), values,
    best: level ? { level, frames: values.filter(v => v === level).length } : null,
  };
};

const badgeText = async (worker, canvas, badge, gray) => {
  const insetX = Math.round(badge.width * 0.018), insetY = Math.round(badge.height * 0.11);
  const box = {
    left: badge.left + insetX, top: badge.top + insetY,
    width: badge.width - 2 * insetX, height: badge.height - 2 * insetY,
  };
  const result = await readRegion(worker, canvas, box, { gray, whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' });
  return difficultyOf(result.text);
};

const readLevel = async (worker, canvas, badge) => {
  const box = levelBox(badge);
  const margin = Math.round(box.width * 0.08);
  const tight = { ...box, left: box.left + margin, width: box.width - margin * 2, height: Math.round(box.height * 0.83) };
  const area = canvas.getContext?.('2d')?.getImageData(box.left, box.top, box.width, box.height);
  const strokes = area && pairedLevelStrokes(area);
  for (const gray of [true, false]) {
    const { text } = await readRegion(worker, canvas, tight, { gray, whitelist: 'LlVv.Ii|0123456789' });
    const tokens = levelTokens(text.replace(/^v\.([iIl1|][iIl1|02])$/i, 'Lv.$1'));
    const reading = one(tokens.map(t => t.corrected));
    // A partial 'LVL' or 'Lv.I' loses a digit when two strokes are visible.
    if (reading && !(reading === 1 && strokes)) return tokens;
  }
  return strokes ? levelTokens('Lv.' + strokes) : [];
};

const readBadgeVotes = async (worker, frames, retry) => {
  const votes = [];
  for (const { canvas, lines, badge } of frames) {
    const original = !retry && wordsInside(lines, badge);
    const name = original?.confidence >= 55 && difficultyOf(original.text);
    votes.push(name || await badgeText(worker, canvas, badge, !retry));
  }
  return votes;
};

// Re-reading substitutes a vote, never a new frame. A disputed badge cannot
// become a hard filter or a silent guess from the other player's slot.
export const readLabels = async (worker, frames, location) => {
  const { ambiguous, color } = location;
  const active = frames.filter(frame => frame.badge).slice(0, 3);
  let conflict = !!ambiguous;
  const colorDifficulty = active.length && !ambiguous ? color ?? null : null;
  let textDifficulty = null;
  const tokens = [];
  if (active.length) {
    let votes = await readBadgeVotes(worker, active, false);
    if (new Set([color, ...votes].filter(Boolean)).size > 1) {
      votes = await readBadgeVotes(worker, active, true);
      conflict = !textConsensus(votes) || new Set([color, ...votes].filter(Boolean)).size > 1;
    }
    textDifficulty = textConsensus(votes);
    for (const { canvas, badge } of active) tokens.push(await readLevel(worker, canvas, badge));
  } else if (!ambiguous) {
    // An unknown skin may have no coloured plate. The old text-only rule
    // remains available when there is no conflicting player slot.
    const votes = frames.map(frame => difficultyOf(frame.text));
    textDifficulty = textConsensus(votes);
    conflict = new Set(votes.filter(Boolean)).size > 1;
    for (const frame of frames) tokens.push(extractLevelTokens(frame.text));
  }
  // Keep both final votes for comparison even when they disagree. Only an
  // accepted difficulty carries a source suitable for ranking.
  const difficulty = conflict ? null : colorDifficulty || textDifficulty;
  const difficultyEvidence = !difficulty ? null
    : colorDifficulty && textDifficulty ? 'COLORED_TEXT' : colorDifficulty ? 'COLOR' : 'TEXT';
  return {
    difficulties: difficulty ? [difficulty] : [], difficultyConflict: conflict,
    colorDifficulty, textDifficulty, difficultyEvidence, levels: voteLevels(tokens),
  };
};
