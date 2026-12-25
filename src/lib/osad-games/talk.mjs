// talk.mjs: the data rules for step 7 "Tự nói" (R2L-LIVE-MAKE, lane M).
// Pure and dependency-free: shared by the prep script, the server tests and the live screen.

/** [min, max] character lengths (after trimming) and item counts. */
export const TALK_LIMITS = Object.freeze({
  frame: Object.freeze([8, 60]),
  gaps: Object.freeze([1, 2]),
  gapWords: Object.freeze([1, 3]),
  example: Object.freeze([4, 60]),
  whatif: Object.freeze([10, 70]),
  who: Object.freeze([1, 30]),
  vi: Object.freeze([0, 40]),
  q: Object.freeze([6, 60]),
  metooCount: 2,
  whatifCount: 2,
  qsCount: 3,
});

const GAP = '___';
const WORD = "[\\p{L}\\p{N}'-]+";

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The trimmed string when it is a string within [min, max] characters, otherwise null. */
function text(v, [min, max]) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length >= min && s.length <= max ? s : null;
}

/** An array of exactly n items that all pass `check`, otherwise null. */
function list(v, n, check) {
  if (!Array.isArray(v) || v.length !== n) return null;
  const out = Array.from(v, check);
  return out.includes(null) ? null : out;
}

/**
 * True when `example` is `frame` with every "___" filled by 1-3 words
 * (letters, digits, ' or -). The text outside the gaps must match exactly.
 */
export function exampleFits(frame, example) {
  if (typeof frame !== 'string' || typeof example !== 'string') return false;
  const parts = frame.trim().split(GAP);
  if (parts.length < 2) return false;
  const [min, max] = TALK_LIMITS.gapWords;
  const gap = `${WORD}(?: ${WORD}){${min - 1},${max - 1}}`;
  return new RegExp(`^${parts.map(escapeRegExp).join(gap)}$`, 'u').test(example.trim());
}

/** Source entry { metoo, whatif, seat } -> { v: 1, ...entry } without validating. Returns null when entry is not an object. */
export function rowsToTalk(entry) {
  return isPlainObject(entry) ? { v: 1, ...entry } : null;
}

function starter(item) {
  if (!isPlainObject(item)) return null;
  const frame = text(item.frame, TALK_LIMITS.frame);
  const example = text(item.example, TALK_LIMITS.example);
  if (frame === null || example === null || !/[.!?]$/.test(frame)) return null;
  const runs = frame.match(/_+/g) || [];
  const [min, max] = TALK_LIMITS.gaps;
  if (runs.length < min || runs.length > max || runs.some((r) => r !== GAP)) return null;
  return exampleFits(frame, example) ? { frame, example } : null;
}

function whatIf(value) {
  const s = text(value, TALK_LIMITS.whatif);
  return s !== null && s.startsWith('What if ') && s.endsWith('?') ? s : null;
}

function question(value) {
  const s = text(value, TALK_LIMITS.q);
  return s !== null && s.endsWith('?') ? s : null;
}

function hotSeat(seat) {
  if (!isPlainObject(seat)) return null;
  const who = text(seat.who, TALK_LIMITS.who);
  const vi = seat.vi === undefined ? '' : text(seat.vi, TALK_LIMITS.vi);
  const qs = list(seat.qs, TALK_LIMITS.qsCount, question);
  return who === null || vi === null || qs === null ? null : { who, vi, qs };
}

/**
 * Check talk.json. Returns `{ metoo, whatif, seat }` with trimmed strings, or
 * null (ignore the file). Extra keys are ignored; a missing seat.vi comes back as ''.
 */
export function parseTalk(json) {
  if (!isPlainObject(json) || json.v !== 1) return null;
  const metoo = list(json.metoo, TALK_LIMITS.metooCount, starter);
  const whatif = list(json.whatif, TALK_LIMITS.whatifCount, whatIf);
  const seat = hotSeat(json.seat);
  return metoo && whatif && seat ? { metoo, whatif, seat } : null;
}
