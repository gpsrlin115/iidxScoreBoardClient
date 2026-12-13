import { normalizedTitle } from './ocrAgreement.js';
import { hasClock, lookalikeTitles, isShortCapitalTitle, SCREEN_WORDS } from './ocrTitle.js';
import { MAX_OCR_TEXT } from './ocrLimits.js';

const clean = value => String(value ?? '').replace(/[\s\p{C}]+/gu, ' ').trim();
const unique = (values, cap = 5) => [...new Set(values.map(clean).filter(Boolean)
  .map(text => text.slice(0, MAX_OCR_TEXT).replace(/[\uD800-\uDBFF]$/, '')))].slice(0, cap);

const LINK = /https?:|www\.|\S+@\S+\./iu;
// A whole reading that is a screen label rather than a name. Real names such
// as "FAKE TIME", "Level 5", "SCORE" or "2 Player" contain the same words.
const SCREEN_LABEL = /^(?:(?:BEGINNER|NORMAL|HYPER|ANOTHER|LEGGENDARIA)(?:\s*[.:]?\s*\d{1,2})?|LV\s*[.:]\s*\d{1,2}|(?:EXTRA|FINAL)\s*STAGE|TIME\s*(?:LIMIT|LMT)\b.*|(?:EX\s*)?SCORE\s*\d+|DJ\s*LEVEL\b.*|COMBO\s*\d+|PLAYER\s*\d+|CREDIT\b.*|PACEMAKER\b.*|BPM\s*\d.*|AAA|EX|FC)$/iu;
// Marks the recogniser makes out of borders and separators.
const NOISE = /^[\s|_~.,:;'"`ー一丨ノ口ロ\-–—]*$/u;

// `anchored`: read from rows that a difficulty badge registered as the song
// panel. There, screen words, digits and marks are part of the name, and only
// a whole screen label, a timer, a link or noise is discarded. Rows found
// without a badge keep the word filter, because a timer row can pass for one.
export const usableBannerText = (value, role, anchored = false) => {
  const text = clean(value).normalize('NFKC');
  if (!text || hasClock(text) || LINK.test(text) || NOISE.test(text)) return false;
  if (role === 'title' && /^(?:[a-z]{0,2}\s+)?bemani\s+sound\s+team/i.test(text)) return false;
  if (anchored) return !SCREEN_LABEL.test(text) && !/^[一ー口ロノ丨]+$/u.test(text);
  if (/\b(?:TIME|LIMIT|LMT|PLAYER|CREDIT|PACEMAKER|BPM)\b/iu.test(text)) return false;
  if (/\b(?:BEGINNER|NORMAL|HYPER|ANOTHER|LEGGENDARIA|LV|LEVEL)\s*[.:]?\s*\d*\b/iu.test(text)
    || /\b(?:EXTRA|FINAL)\s*STAGE\b|\b(?:DJ\s+LEVEL|(?:EX\s*)?SCORE|COMBO)\s*\d+/iu.test(text)) return false;
  const core = normalizedTitle(text);
  if (/^[\d.]+$/.test(text)) return role === 'title' && /^\d(?:\.\d){2,}\.$/.test(text);
  if (!core || /^\d+$|^(?:aaa|ex|fc|extrastage|finalstage|time[lu]imit)$/.test(core) || SCREEN_WORDS.has(core)) return false;
  return !/^[一ー口ロノ丨]+$/u.test(text);
};

const validTitle = (text, anchored) => {
  if (!usableBannerText(text, 'title', anchored)) return false;
  if (/^(?:feat[.\s]|[^\p{L}]*\d+\s+feat\b)|[|<>£¥]/iu.test(text)) return false;
  const size = normalizedTitle(text).length;
  if (size >= 5) return true;
  // In the song panel a short reading is the name as printed: "If", "S!ck",
  // "1116". It still needs two isolated, confident readings that agree.
  if (anchored) return true;
  // A and AA are distinct, and numeral punctuation in 5.1.1. is meaningful.
  // Never manufacture these candidates by trimming a longer, noisy string.
  return /^(?:\[[\p{Lu}\d]{1,3}\]|[\p{Lu}\d]{1,4}|[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]{1,4}|\d(?:\.\d){2,}\.)$/u.test(text.normalize('NFKC'));
};

const readings = (frames, role) => {
  const groups = new Map();
  frames.forEach((frame, index) => {
    const anchored = frame.anchored === true;
    for (const read of frame[role] || []) {
      const text = clean(read.text);
      if (role === 'title' ? !validTitle(text, anchored) : !usableBannerText(text, role, anchored)) continue;
      // A name of marks only, such as ∀, keeps its own text as the key.
      const key = normalizedTitle(text) || text.normalize('NFKC');
      const short = key.length < 5;
      if (read.partial || read.confidence < (short ? 70 : 50) || (short && !read.isolated)) continue;
      const group = groups.get(key) || { text, confidence: -1, votes: new Set() };
      group.votes.add(index);
      if (read.confidence > group.confidence) Object.assign(group, { text, confidence: read.confidence });
      groups.set(key, group);
    }
  });
  return [...groups.values()].filter(group => group.votes.size >= 2)
    .sort((a, b) => b.votes.size - a.votes.size || b.confidence - a.confidence)
    .map(group => group.text);
};

const usefulPieces = (text, anchored) => {
  const pieces = text.match(/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]+|[\p{Script=Latin}\d][\p{Script=Latin}\d\s.'~-]*/gu) || [];
  const credit = text.match(/\bfeat[.\s]+[\p{L}\p{N} .'-]+/iu);
  if (credit) pieces.unshift(credit[0]);
  return pieces.map(piece => piece.trim()).filter(piece => normalizedTitle(piece).length >= 4
    && usableBannerText(piece, 'title', anchored));
};

// Partial banner text is not voted on like a title, so it needs a confirmed
// panel position and a reading the recogniser itself trusts somewhat.
const MIN_LINE_CONFIDENCE = 40;

export const buildOcrEvidence = (frames, labels) => {
  const accepted = readings(frames, 'title');
  const alternatives = accepted.filter(isShortCapitalTitle).flatMap(lookalikeTitles);
  const titles = unique([...accepted, ...alternatives]);
  const artists = unique(readings(frames, 'artist'));
  const lines = role => frames.filter(frame => frame.confirmed === true)
    .flatMap(frame => (frame[role] || []).map(read => ({ ...read, anchored: frame.anchored === true })))
    .filter(read => read.confidence >= MIN_LINE_CONFIDENCE).map(read => ({ ...read, text: clean(read.text) }))
    .filter(read => usableBannerText(read.text, role, read.anchored) && normalizedTitle(read.text).length >= 4);
  const titleLines = lines('title');
  const rawTitles = titleLines.map(read => read.text);
  const pieces = titleLines.flatMap(read => usefulPieces(read.text, read.anchored))
    .sort((a, b) => normalizedTitle(b).length - normalizedTitle(a).length);
  const fragments = unique([...pieces, ...rawTitles]
    .filter(text => !titles.some(title => normalizedTitle(title) === normalizedTitle(text))));
  const bannerLines = unique([...rawTitles, ...lines('artist').map(read => read.text)], 12);
  return {
    titles, fragments, artists, bannerLines, difficulties: labels.difficulties,
    level: labels.levels.best?.level ?? null,
  };
};
