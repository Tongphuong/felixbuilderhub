// storymap.mjs: the "Story map" game data rules (R2L-LIVE-LADDER, lane M).
// Pure and dependency-free: shared by the prep script, the server tests and the live screen.

/** The four boxes, in order. "Where?" is optional (3 or 4 boxes). */
export const MAP_QUESTIONS = Object.freeze(['Who?', 'Where?', 'What happens?', 'How does it end?']);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Source rows [["Who?", "..."], ...] -> { v: 1, boxes } without validating. Returns null when rows is not an array. */
export function rowsToMap(rows) {
  if (!Array.isArray(rows)) return null;
  return { v: 1, boxes: rows.map((r) => ({ q: Array.isArray(r) ? r[0] : undefined, a: Array.isArray(r) ? r[1] : undefined })) };
}

/**
 * Check map.json. Returns `{ boxes: [{ q, a }] }` or null (ignore the file).
 * Rules: v 1; 3 or 4 boxes in the order Who? / (Where?) / What happens? / How does it end?;
 * each a is a string of 1-90 characters, not blank. Extra keys are ignored.
 */
export function parseMap(json) {
  if (!isPlainObject(json) || json.v !== 1 || !Array.isArray(json.boxes)) return null;
  const n = json.boxes.length;
  if (n !== 3 && n !== 4) return null;
  const want = n === 4 ? MAP_QUESTIONS : MAP_QUESTIONS.filter((q) => q !== 'Where?');
  const boxes = [];
  for (let i = 0; i < n; i++) {
    const b = json.boxes[i];
    if (!isPlainObject(b) || b.q !== want[i]) return null;
    if (typeof b.a !== 'string' || b.a.trim().length < 1 || b.a.length > 90) return null;
    boxes.push({ q: b.q, a: b.a });
  }
  return { boxes };
}
