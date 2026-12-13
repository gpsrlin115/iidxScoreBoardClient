import { SUPPORTED_DIFFICULTIES } from './candidates.js';
import { MAX_OCR_TEXT } from './ocrLimits.js';

const tags = { N: 'NORMAL', H: 'HYPER', A: 'ANOTHER', L: 'LEGGENDARIA' };
const clean = (text) => typeof text === 'string'
  ? text.replace(/\s+/gu, ' ').trim().slice(0, MAX_OCR_TEXT).replace(/[\uD800-\uDBFF]$/, '') : '';
const distinct = (values, limit = 5) => Array.isArray(values)
  ? [...new Set(values.map(clean).filter(Boolean))].slice(0, limit) : [];

export const parseVideoTitle = (title) => {
  const text = clean(title).normalize('NFKC');
  const matches = [...text.matchAll(/(?<![\p{L}\p{N}])SP([NHAL])(?![\p{L}\p{N}])/giu)];
  if (!text || matches.length > 1 || /\b(?:playlist|medley|course)\b|メドレー|모음/iu.test(text)) return {};
  const tag = matches[0];
  const separated = tag ? text.slice(0, tag.index) + ' ' + text.slice(tag.index + tag[0].length) : text;
  const song = separated
    .replace(/【(?:beatmania\s*)?IIDX[^】]*】/giu, ' ')
    .replace(/[【([]\s*(?:[12]P\s*[・-]?\s*)?(?:(?:正規|鏡)(?:譜面)?|MIRROR|R-?RANDOM|RANDOM|☆\s*\d{1,2})?\s*[】)\]]/giu, ' ')
    .trim()
    .replace(/^(?:\[?(?:beatmania\s*)?IIDX(?:\s*\d{1,2})?\]?\s+|\[beatmania\s+IIDX[^\]]*\]\s*)/iu, '')
    .replace(/\[\s*\]|\(\s*\)|【\s*】/gu, ' ')
    .replace(/(?:\s+|\s*[-|/]\s*)[[(]?(?:(?:ex[- ]?)?(?:hard|easy|assist[- ]easy)\s+)?(?:clear|full[- ]?combo|failed|클리어|クリア)[)\]]?\s*$/iu, '')
    .replace(/\s+[-|/]\s*$/u, '').trim();
  if (!song) return {};
  const titlePart = tag ? song.replace(/(?:\s+|^)[12]P\s*(?:正規|ミラー|鏡|MIRROR|R-?RANDOM|RANDOM)(?:譜面)?(?:\s*(?:FC|ハード))?\s*$/iu, '')
    .replace(/\s+\/\s+.+$/u, '').trim() : song;
  return { videoTitle: clean(titlePart || song), ...(tag && { videoDifficulty: tags[tag[1].toUpperCase()] }) };
};

// Only the recogniser's bounded banner evidence crosses the network.
export const cleanSongSearch = (input) => {
  const { titles, fragments, artists, bannerLines, difficulties, level, difficultyEvidence } = input.screenOcr || {};
  return {
    ...(/^[\w-]{11}$/.test(input.videoId) && typeof input.videoId === 'string' && { videoId: input.videoId }),
    ...(clean(input.videoTitle) && { videoTitle: clean(input.videoTitle) }),
    ...(SUPPORTED_DIFFICULTIES.includes(input.videoDifficulty) && { videoDifficulty: input.videoDifficulty }),
    query: clean(input.query),
    difficulty: SUPPORTED_DIFFICULTIES.includes(input.difficulty) ? input.difficulty : null,
    difficultyConflict: input.difficultyConflict === true,
    screenOcr: {
      ...(['COLORED_TEXT', 'COLOR', 'TEXT'].includes(difficultyEvidence) && { difficultyEvidence }),
      titles: distinct(titles), fragments: distinct(fragments),
      artists: distinct(artists), bannerLines: distinct(bannerLines, 12),
      difficulties: distinct(difficulties).filter((item) => SUPPORTED_DIFFICULTIES.includes(item)),
      level: Number.isInteger(level) && level >= 1 && level <= 12 ? level : null,
    },
  };
};

export const songSearchRequest = ({ youtube, query, difficulty, ocr }) => cleanSongSearch({
  videoId: youtube?.videoId,
  ...parseVideoTitle(youtube?.title),
  query, difficulty, difficultyConflict: ocr?.difficultyConflict,
  screenOcr: { ...ocr?.evidence, difficultyEvidence: ocr?.difficultyEvidence },
});
