// "Nhập kế hoạch" (SPK-HW spec 6): the teacher pastes or picks a JSON file. Two shapes are accepted:
//   {"weeks":[...]}  and  {"v":1,"classes":{"<class id>":{"weeks":[...]}}}
// Only {weeks} ever goes to the server. The server does the full validation; here we catch what a teacher can fix by eye.
const WEEK_ID = /^w\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function weeksProblem(weeks) {
  if (!Array.isArray(weeks) || !weeks.length) return 'Kế hoạch chưa có tuần nào.';
  const seen = new Set();
  for (const w of weeks) {
    if (!w || typeof w !== 'object') return 'Có một tuần không đúng dạng.';
    if (!WEEK_ID.test(String(w.id || ''))) return 'Mã tuần phải dạng w01, w02… (đang là "' + String(w.id ?? '') + '").';
    if (seen.has(w.id)) return 'Mã tuần ' + w.id + ' bị trùng.';
    seen.add(w.id);
    if (!DAY.test(String(w.starts || ''))) return 'Tuần ' + w.id + ' thiếu ngày bắt đầu dạng 2026-01-04.';
    if (!String(w.title || '').trim()) return 'Tuần ' + w.id + ' thiếu tên.';
    if (w.kind !== 'lesson' && w.kind !== 'mock') return 'Tuần ' + w.id + ': kind phải là lesson hoặc mock.';
  }
  return '';
}

/**
 * -> {ok:true, weeks}
 *  | {ok:false, reason:'json'|'shape'|'weeks', message}
 *  | {ok:false, reason:'choose', classIds:[...], message}   (second shape, selected class missing)
 */
export function parsePlanText(text, selectedClassId) {
  let data;
  try { data = JSON.parse(String(text || '')); } catch {
    return { ok: false, reason: 'json', message: 'Chưa đọc được. Thầy kiểm tra lại file kế hoạch nhé (có thể thiếu dấu phẩy hoặc ngoặc).' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, reason: 'shape', message: 'File này không phải kế hoạch. Cần có "weeks" hoặc "classes".' };
  }
  let weeks;
  if (Array.isArray(data.weeks)) {
    weeks = data.weeks;
  } else if (data.classes && typeof data.classes === 'object' && !Array.isArray(data.classes)) {
    const ids = Object.keys(data.classes).filter(id => data.classes[id] && Array.isArray(data.classes[id].weeks));
    if (!ids.length) return { ok: false, reason: 'shape', message: 'Không thấy lớp nào có "weeks" trong file này.' };
    if (selectedClassId && ids.includes(selectedClassId)) weeks = data.classes[selectedClassId].weeks;
    else return { ok: false, reason: 'choose', classIds: ids, message: 'File có nhiều lớp. Thầy chọn lớp muốn nhập kế hoạch nhé.' };
  } else {
    return { ok: false, reason: 'shape', message: 'File này không phải kế hoạch. Cần có "weeks" hoặc "classes".' };
  }
  const problem = weeksProblem(weeks);
  if (problem) return { ok: false, reason: 'weeks', message: problem };
  return { ok: true, weeks };
}

/** Same as parsePlanText but with the class picked from the list (after reason:'choose'). */
export function weeksOfClass(text, classId) {
  return parsePlanText(text, classId);
}

/** What saving would change, in plain words. `current` = the class's weeks as the server has them. */
export function planDiff(current, incoming) {
  const cur = new Map((current || []).map(w => [w.id, w]));
  const inc = new Map(incoming.map(w => [w.id, w]));
  const added = [], changed = [], same = [], dropped = [], blocked = [];
  for (const w of incoming) {
    const old = cur.get(w.id);
    if (!old) { added.push(w.id); continue; }
    const deck = d => ({ title: d.title, doc: d.doc, from: d.from ?? null, to: d.to ?? null });
    const strip = x => JSON.stringify({ starts: x.starts, title: x.title, kind: x.kind, decks: (x.decks || []).map(deck), task: x.task || null });
    (strip(old) === strip(w) ? same : changed).push(w.id);
  }
  for (const [id, w] of cur) {
    if (inc.has(id)) continue;
    (w.opened_at ? blocked : dropped).push(id);
  }
  return { added, changed, same, dropped, blocked };
}
