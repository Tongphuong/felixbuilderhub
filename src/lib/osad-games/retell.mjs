// retell.mjs: the example-retell ("Nghe kể mẫu") data rules (R2L-RETELL-LADDER).
// Pure and dependency-free: shared by the prep script, the server tests and the film screen.

const MID = ['Then', 'After that', 'Next'];

/** The starter word(s) for each picture of a story with `np` pictures. */
export function startersFor(np) {
  const n = Math.floor(Number(np));
  if (!Number.isFinite(n) || n < 1) return [];
  if (n === 1) return ['First'];
  const out = ['First'];
  for (let i = 1; i < n - 1; i++) out.push(MID[(i - 1) % MID.length]);
  out.push('In the end');
  return out;
}

/** The chip shown while filming picture `i`, e.g. "Then, …". '' when `i` is out of range. */
export function starterChip(i, np) {
  const s = startersFor(np)[i];
  return s ? `${s}, …` : '';
}

/** File name of the voice clip for line `i` (0-based). */
export const audioName = (i) => `r${i + 1}.mp3`;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WORD = "A-Za-z0-9'’";

// Whole word; a possessive 's after it is allowed (key "Grandma" in "Grandma's house").
function findWhole(say, key, from = 0) {
  const re = new RegExp(`(?<![${WORD}])${escapeRe(key)}(?=['’]s(?![${WORD}])|(?![${WORD}]))`, 'gi');
  re.lastIndex = from;
  const m = re.exec(say);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

/**
 * Check retell.json for a story with `np` pictures. Returns `{ lines: [{say, keys}] }` or null (ignore the file).
 * Rules: v 1; lines.length === np; say 1-160 chars and starts with its starter plus a comma ("Then, ...");
 * keys 1-3 strings of 1-30 chars, each found in `say` as a whole word (case-insensitive).
 */
export function parseRetell(json, np) {
  if (!isPlainObject(json) || json.v !== 1 || !Array.isArray(json.lines)) return null;
  const starters = startersFor(np);
  if (!starters.length || json.lines.length !== starters.length) return null;
  const lines = [];
  for (let i = 0; i < json.lines.length; i++) {
    const row = json.lines[i];
    if (!isPlainObject(row) || typeof row.say !== 'string') return null;
    const say = row.say;
    if (say.trim().length < 1 || say.length > 160) return null;
    if (!say.startsWith(`${starters[i]},`)) return null;
    if (!Array.isArray(row.keys) || row.keys.length < 1 || row.keys.length > 3) return null;
    for (const k of row.keys) {
      if (typeof k !== 'string' || k.length < 1 || k.length > 30 || !k.trim()) return null;
      if (!findWhole(say, k)) return null;
    }
    lines.push({ say, keys: row.keys.slice() });
  }
  return { lines };
}

/**
 * Split `say` into segments `[{t, key}]` (key true = a marked key word). Whole-word, case-insensitive, first
 * match of each key; a key that overlaps an earlier one, or is not found, is skipped. Joining every `t` gives `say`.
 */
export function keyRanges(say, keys) {
  const text = String(say ?? '');
  const hits = [];
  for (const k of Array.isArray(keys) ? keys : []) {
    if (typeof k !== 'string' || !k) continue;
    const h = findWhole(text, k);
    if (h && !hits.some((o) => h.start < o.end && o.start < h.end)) hits.push(h);
  }
  hits.sort((a, b) => a.start - b.start);
  const out = [];
  let pos = 0;
  for (const h of hits) {
    if (h.start > pos) out.push({ t: text.slice(pos, h.start), key: false });
    out.push({ t: text.slice(h.start, h.end), key: true });
    pos = h.end;
  }
  if (pos < text.length) out.push({ t: text.slice(pos), key: false });
  return out;
}
