// R2L-HW-ALERT lane U: pure helpers for the "Chờ chấm" list, the admin-home card and the marking deep link. No DOM here, so node --test imports it.
// Server shape (spec 3.2): GET /api/admin/osad-inbox -> { ok, total, waiting:[{ class_id, class_name, student_name, sub_id, title, mode, submitted_at }] }
// oldest first, at most 200 rows; failure -> { ok:false, error, error_vi }.
import { submittedLabel } from './r2l-homework-v2-view.mjs';

export const INBOX_PATH = '/admin/osad-inbox';
export const INBOX_API = '/api/admin/osad-inbox';
export const T = {
  title: 'Chờ chấm',
  empty: 'Không còn video nào chờ. Giỏi quá!',
  emptyLink: 'Về trang lớp',
  failed: 'Chưa tải được danh sách.',
  retry: 'Thử lại',
  loading: 'Đang tải…',
  mark: 'Chấm →',
  cardTitle: '📥 Chờ chấm',
  cardDesc: 'Mọi video bài tập chưa chấm, của tất cả các lớp.',
  cardZero: 'Đã chấm hết',
  cardOpen: 'Mở trang →',
  backLabel: 'Chờ chấm',
  replaced: 'Bài này đã được nộp lại hoặc không còn.',
  replacedTail: 'Đây là các bài đang chờ.',
  noClass: 'Không tìm thấy lớp này.',
  unsaved: 'Bài này chưa lưu. Thoát luôn?',
};
export const DAY_MS = 24 * 3600 * 1000;
export const TAG_FROM_DAYS = 3;

export const headline = (total) => `${total} video đang chờ, bài nộp lâu nhất ở trên.`;
export const unreadableNote = (n) => (Number.isInteger(n) && n > 0 ? `Không đọc được bài của ${n} em. Thầy nhắn Elon kiểm tra nhé.` : '');
export const moreNote = (total, shown) => (total > shown ? `Còn ${total - shown} video nữa chưa hiện ở đây. Chấm bớt rồi tải lại nhé.` : '');

/** The link that opens exactly one video on the marking screen. */
export const markHref = (row) => `/admin/classes?class=${encodeURIComponent(row.class_id)}&mark=1&sub=${encodeURIComponent(row.sub_id)}&from=inbox`;

/** Whole days since the kid sent it (0 when unreadable or in the future). */
export function ageDays(iso, now = Date.now()) {
  const ms = Date.parse(String(iso || ''));
  const at = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(ms) || !Number.isFinite(at)) return 0;
  return Math.max(0, Math.floor((at - ms) / DAY_MS));
}
/** "3 ngày" from 3 days up, else ''. */
export const ageTag = (iso, now) => { const n = ageDays(iso, now); return n >= TAG_FROM_DAYS ? `${n} ngày` : ''; };

/** One row, ready to draw (everything is plain text: the page sets it with textContent). */
export function rowView(row, now) {
  return {
    name: String(row.student_name || '').trim() || 'Một bạn',
    className: String(row.class_name || '').trim(),
    title: String(row.title || '').trim(),
    when: submittedLabel(row.submitted_at),
    tag: ageTag(row.submitted_at, now),
    href: markHref(row),
    cta: T.mark,
  };
}

/** Reads the server answer; returns { total, waiting } or null when it is not a good answer. */
export function parseInbox(d) {
  if (!d || d.ok !== true || !Array.isArray(d.waiting)) return null;
  const waiting = d.waiting.filter((r) => r && r.class_id && r.sub_id);
  const total = Number.isFinite(Number(d.total)) ? Math.max(Number(d.total), waiting.length) : waiting.length;
  const u = d.unreadable;
  return { total, waiting, unreadable: Number.isInteger(u) && u > 0 ? u : 0 };
}

/**
 * The loader behind the list AND the admin-home card. Latest request wins: an older, slower answer never overwrites a newer one.
 * A reload keeps the list on screen (status stays 'ok'); a failure never turns into a 0.
 * state: { status: 'loading'|'ok'|'error', total, waiting, loadedOnce }
 */
export function createInboxLoader({ fetch: doFetch, onChange = () => {} }) {
  const state = { status: 'loading', total: 0, waiting: [], unreadable: 0, loadedOnce: false };
  let seq = 0;
  async function load() {
    const mine = ++seq;
    if (!state.loadedOnce) { state.status = 'loading'; onChange(state); }
    let next = null;
    try {
      const r = await doFetch(INBOX_API);
      const d = await r.json().catch(() => null);
      next = r && r.ok ? parseInbox(d) : null;
    } catch { next = null; }
    if (mine !== seq) return state;   // a newer load has started: this answer is stale
    if (next) { state.status = 'ok'; state.total = next.total; state.waiting = next.waiting; state.unreadable = next.unreadable; state.loadedOnce = true; }
    else state.status = 'error';   // total/waiting stay as last known; the screen decides what to show
    onChange(state);
    return state;
  }
  return { state, load };
}

/** The admin-home card: { badge, text } — badge is null while loading or after a failure (never a false 0). */
export function cardView(state) {
  if (state.status === 'ok') return state.total > 0 ? { badge: String(state.total), text: '' } : { badge: null, text: T.cardZero };
  if (state.status === 'error' && state.loadedOnce) return state.total > 0 ? { badge: String(state.total), text: '' } : { badge: null, text: T.cardZero };
  return { badge: null, text: '' };
}

/**
 * Deep link on the marking screen (spec 4.3). rows = the class's submissions {id, task_id, mark, submitted_at}; assignments newest first.
 * -> { taskId, selId, tab, notice }.  A live video: its week, the tab it is on. Gone (the kid filmed again, new id): the newest week that
 * still has an unmarked video, oldest unmarked selected, plus the status line. Nothing unmarked at all: the normal first week.
 */
export function resolveMarkTarget({ rows, assignments, sub }) {
  const list = Array.isArray(rows) ? rows : [];
  const weeks = (Array.isArray(assignments) ? assignments : []).map((a) => String(a.task_id));
  for (const r of list) if (!weeks.includes(String(r.task_id))) weeks.push(String(r.task_id));
  const hit = sub ? list.find((r) => r && String(r.id) === String(sub)) : null;
  if (hit) return { taskId: String(hit.task_id), selId: hit.id, tab: hit.mark ? 'marked' : 'unmarked', notice: '' };
  for (const w of weeks) {
    const open = list.filter((r) => String(r.task_id) === w && !r.mark).sort((a, b) => String(a.submitted_at).localeCompare(String(b.submitted_at)));
    if (open.length) return { taskId: w, selId: open[0].id, tab: 'unmarked', notice: `${T.replaced} ${T.replacedTail}` };
  }
  return { taskId: weeks[0] || '', selId: null, tab: 'unmarked', notice: T.replaced };
}

/** Is there a typed note or a picked diamond number that is not saved yet? (row = the selected row, with its saved mark if any) */
export function hasUnsavedMark({ row, d, note }) {
  if (!row) return false;
  const savedNote = row.mark && row.mark.note ? String(row.mark.note) : '';
  const savedD = row.mark ? row.mark.diamonds : null;
  return String(note || '').trim() !== savedNote.trim() || (d !== null && d !== undefined && d !== savedD);
}
