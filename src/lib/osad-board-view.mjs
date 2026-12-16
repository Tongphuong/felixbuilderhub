// Pure view helpers for the admin "Bài về nhà tuần" board and the "Giao bài tuần" modal
// (R2L-OSAD-HOMEWORK-PATH lane UB, spec 5.2 / 4.7). No DOM, no fetch: node --test imports it.
// Shapes follow SPEC_R2L_OSAD_HOMEWORK_PATH 4.2 (station states) and 4.7 (osad-week / osad-board).

const DAY = 86400000;
const WEEKDAY_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export const LOW_LISTENS = 5;          // red under 5 full listens
export const MAX_SLOTS = 2;
export const WEEK_BACK_DAYS = 7;       // POST range: this Monday -7 ...
export const WEEK_FWD_DAYS = 28;       // ... +28 days

// ---------- dates (strings 'YYYY-MM-DD', Vietnam calendar dates) ----------
const parse = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isFinite(t) ? t : null;
};
const fmt = (t) => new Date(t).toISOString().slice(0, 10);

/** '2026-12-14' -> '14/12'; '' when unreadable. */
export function shortDay(ymd) {
  const t = parse(ymd);
  if (t === null) return '';
  const d = new Date(t);
  return d.getUTCDate() + '/' + (d.getUTCMonth() + 1);
}
/** The Sunday of the week starting Monday `weekStart`. */
export const weekEnd = (weekStart) => { const t = parse(weekStart); return t === null ? '' : fmt(t + 6 * DAY); };
/** '14/12 – 20/12' (due_date optional: derived as +6 days). */
export function weekRange(weekStart, dueDate) {
  const a = shortDay(weekStart), b = shortDay(dueDate || weekEnd(weekStart));
  return a && b ? a + ' – ' + b : '';
}
/** Page title: 'Bài về nhà tuần 14/12 – 20/12'. */
export const boardTitle = (weekStart, dueDate) => { const r = weekRange(weekStart, dueDate); return r ? 'Bài về nhà tuần ' + r : 'Bài về nhà tuần'; };
/** 'Thứ Hai 14/12 → Chủ nhật 20/12' for the modal's week field. */
export function weekLongLabel(weekStart) {
  const t = parse(weekStart);
  if (t === null) return '';
  const end = t + 6 * DAY;
  return WEEKDAY_VI[new Date(t).getUTCDay()] + ' ' + shortDay(weekStart) + ' → ' + WEEKDAY_VI[new Date(end).getUTCDay()] + ' ' + shortDay(fmt(end));
}
/** The Vietnam calendar date (UTC+7 all year) of a Date. */
export const vnDate = (now) => fmt(now.getTime() + 7 * 3600 * 1000);
/** The Monday on or before a 'YYYY-MM-DD'. */
export function mondayOf(ymd) {
  const t = parse(ymd);
  if (t === null) return '';
  const back = (new Date(t).getUTCDay() + 6) % 7;
  return fmt(t - back * DAY);
}

/** Week picker of the board: from board.weeks (newest first), the selected week always present. */
export function weekPickerOptions(weeks, selected) {
  const list = Array.isArray(weeks) ? weeks.filter((w) => parse(w) !== null) : [];
  if (selected && !list.includes(selected)) list.unshift(selected);
  return list.map((w) => ({ value: w, label: 'Tuần ' + shortDay(w), selected: w === selected }));
}

/** Weeks the assign modal may POST: this Monday -7 ... +28 days, one per Monday. `today` = VN 'YYYY-MM-DD'. */
export function assignWeekChoices(today, chosen) {
  const base = parse(mondayOf(today));
  if (base === null) return [];
  const out = [];
  for (let d = -WEEK_BACK_DAYS; d <= WEEK_FWD_DAYS; d += 7) {
    const v = fmt(base + d * DAY);
    out.push({ value: v, label: weekLongLabel(v), selected: v === chosen });
  }
  return out;
}
/** True when `weekStart` is a Monday inside the POST range for `today`. */
export function weekInRange(weekStart, today) {
  const t = parse(weekStart), base = parse(mondayOf(today));
  if (t === null || base === null) return false;
  return mondayOf(weekStart) === weekStart && t >= base - WEEK_BACK_DAYS * DAY && t <= base + WEEK_FWD_DAYS * DAY;
}

// ---------- dots (spec 4.2 station states) ----------
export const DOT_CLASS = { passed: 'g', tried: 'y', open: 'r', locked: 'n' };
export const DOT_LABEL_VI = { passed: 'Qua (2★ trở lên)', tried: 'Đã chơi, chưa qua', open: 'Chưa chơi', locked: 'Chưa mở' };
export const STATIONS = ['pic', 'boss', 'fix_mem', 'say'];
/** passed=green, tried=yellow, open=red, locked=dashed white. An unknown state reads as locked (never as passed). */
export const dotClass = (state) => DOT_CLASS[state] || 'n';
export const dotLabel = (state) => DOT_LABEL_VI[state] || DOT_LABEL_VI.locked;
/** Four dot states of one kid on one story, in station order; a missing station reads as locked. */
export function stationDots(cell) {
  const st = (cell && cell.stations) || {};
  return STATIONS.map((k) => { const state = st[k] && st[k].state; return { station: k, state, cls: dotClass(state), label: dotLabel(state) }; });
}
export const LEGEND = [
  { cls: 'g', text: 'Qua (2★ trở lên)' },
  { cls: 'y', text: 'Đã chơi, chưa qua' },
  { cls: 'r', text: 'Chưa chơi' },
  { cls: 'n', text: 'Chưa mở' },
];
export const LISTEN_LEGEND = '🎧 số lần nghe hết truyện (đỏ: dưới ' + LOW_LISTENS + ')';

/** Video cell: dash (not sent), 'Chờ chấm' (submitted), '+N💎' (marked). */
export function videoCell(video) {
  const v = video || {};
  if (v.status === 'marked') {
    const n = Number(v.mark && v.mark.diamonds);
    return { kind: 'marked', text: Number.isFinite(n) ? '+' + n + '💎' : 'Đã chấm' };
  }
  if (v.status === 'submitted') return { kind: 'submitted', text: 'Chờ chấm' };
  return { kind: 'todo', text: '—' };
}
export const listensClass = (n) => (Number(n) < LOW_LISTENS ? 'low' : '');
/** R2L-SELF-READ: the library self-reading count of a kid row ("Tự đọc: n truyện"). A missing or damaged value reads as 0. */
export function selfReadText(n) {
  const v = Math.trunc(Number(n));
  return 'Tự đọc: ' + (Number.isFinite(v) && v > 0 ? v : 0) + ' truyện';
}

// ---------- level / slots ----------
/** 'L1_Feb_04' -> 1; null when the key has no L1_/L2_ prefix. */
export function levelOf(storyKey) {
  const m = /^L(\d)_/.exec(String(storyKey || ''));
  return m ? Number(m[1]) : null;
}
/** Level 1 -> 2 stories a week, Level 2 -> 1. No story chosen yet (or an unknown prefix): slot 1 only. */
export const slotCount = (firstKey) => (levelOf(firstKey) === 1 ? 2 : 1);
/** The pill in the modal header, from the FIRST chosen story key; '' until one is chosen. */
export function levelPill(firstKey) {
  const l = levelOf(firstKey);
  if (l === 1) return 'Level 1 · 2 truyện mỗi tuần';
  if (l === 2) return 'Level 2 · 1 truyện';
  return '';
}
export const saveLabel = (n) => 'Lưu và giao ' + n + ' truyện';

// ---------- game status per story (from /api/admin/osad-games) ----------
export const GAME_WARNING_VI = 'Chưa duyệt: con vẫn xem và quay video, nhưng chưa thấy game. Thầy duyệt xong là game hiện ngay.';
export function gameStatus(storyKey, games) {
  const row = (games || []).find((g) => g && g.key === storyKey);
  const approved = !!row && row.status === 'approved';
  return {
    approved,
    label: approved ? '✓ Game đã duyệt' : 'Game chưa duyệt',
    link: approved ? '' : '/admin/osad-games?story=' + encodeURIComponent(storyKey),
    warning: approved ? '' : GAME_WARNING_VI,
  };
}

// ---------- "Bài nợ đang có" box ----------
/** Group every row's owed entries by task: [{ task_id, story_key, title, week_start, names[] }], newest week first. */
export function owedGroups(rows) {
  const by = new Map();
  for (const r of rows || []) {
    for (const o of r.owed || []) {
      const key = String(o.task_id || o.story_key);
      if (!by.has(key)) by.set(key, { task_id: o.task_id, story_key: o.story_key, title: o.title || o.story_key, week_start: o.week_start || '', names: [] });
      const g = by.get(key);
      if (!g.names.includes(r.student_name)) g.names.push(r.student_name);
    }
  }
  return [...by.values()].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
}
/** Plain-text lines of the box (the page escapes + bolds the names): [{ names, title, week }]. Empty list = no box. */
export function owedBoxLines(rows) {
  return owedGroups(rows).map((g) => ({ names: g.names.join(', '), title: g.title, week: shortDay(g.week_start) }));
}
export const OWED_BOX_TAIL = 'Các con thấy bài này ở đầu trang bài về nhà.';

// ---------- class-wide missed items + summary tiles ----------
/** [{ text, answer, ratio:'5/8 sai', title }] in the server's order (top 6 by kids). */
export function missedRows(missed, stories) {
  const title = (m) => ((stories || []).find((s) => s.task_id === m.task_id) || {}).title || m.story_key || '';
  return (Array.isArray(missed) ? missed : []).map((m) => ({
    text: String(m.text ?? ''), answer: String(m.answer ?? ''), ratio: m.kids + '/' + m.of + ' sai', title: title(m),
  }));
}
/** Sub-title of the panel: the distinct story titles the rows come from. */
export const missedStories = (rows) => [...new Set(rows.map((r) => r.title).filter(Boolean))];
export function summaryTiles(summary) {
  const s = summary || {};
  const n = Number(s.students) || 0;
  return [
    { cls: 'ok', big: (Number(s.passed_all) || 0) + '/' + n, label: 'qua 3 trạm game' },
    { cls: 'sky', big: (Number(s.submitted) || 0) + '/' + n, label: 'đã nộp video' },
  ];
}
/** "🎬 Chấm video (n)". */
export const markLabel = (unmarked) => '🎬 Chấm video (' + (Number(unmarked) || 0) + ')';

// ---------- board states ----------
/** 'ok' | 'empty' (no stories this week: show "Tuần này chưa giao truyện") | 'norows' (stories, no students). */
export function boardState(board) {
  if (!board || !Array.isArray(board.stories) || !board.stories.length) return 'empty';
  return Array.isArray(board.rows) && board.rows.length ? 'ok' : 'norows';
}
export const EMPTY_WEEK_VI = 'Tuần này chưa giao truyện';

// ---------- assign result ----------
const ERR_VI = {
  class_not_found: 'Không tìm thấy lớp này.',
  validation_failed: 'Thông tin chưa hợp lệ, thầy kiểm tra lại nhé.',
  unauthorized: 'Cần đăng nhập admin lại.',
};
/** Vietnamese error line for a failed osad-week / osad-board reply; never an English string. */
export function errorVi(body, status) {
  const b = body || {};
  if (typeof b.error_vi === 'string' && b.error_vi.trim()) return b.error_vi;
  if (ERR_VI[b.error]) return ERR_VI[b.error];
  if (status === 401 || status === 403) return ERR_VI.unauthorized;
  return 'Chưa làm được, thầy bấm lại giúp em nhé.';
}
/**
 * `kept` = stories that could not be removed because a kid already submitted. Entries may be story keys or
 * { story_key, title }. -> one Vietnamese line, '' when none.
 */
export function keptMessage(kept, catalogue) {
  const titleOf = (k) => ((catalogue || []).find((s) => s.key === k) || {}).title || k;
  const names = (Array.isArray(kept) ? kept : []).map((k) => (typeof k === 'string' ? titleOf(k) : (k && (k.title || titleOf(k.story_key))) || '')).filter(Boolean);
  if (!names.length) return '';
  return 'Đã lưu. Truyện ' + names.join(', ') + ' vẫn còn trong tuần vì đã có bạn nộp video, nên chưa gỡ được.';
}
