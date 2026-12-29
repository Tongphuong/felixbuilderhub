// /admin/speaking (SPK-HW spec 6). Vietnamese. Left: classes and children with status. Middle: the recording and the
// marking form (or the roster / plan import / reminders). Right: this week for the class and the child's history.
// All server text goes in through textContent (./speaking/dom.ts), never innerHTML.
import { h, mount } from './speaking/dom';
import { copyDeck } from './speaking/deck-copy';
import { bestTry, checkRows, clock, highlight, loopStatus, tryByN, whenVi } from '../lib/speaking/format.mjs';
import { parsePlanText, planDiff } from '../lib/speaking/plan-import.mjs';
import { openLoopLine, reminderAll, reminderMessage, statusKey, statusLabel, waiting } from '../lib/speaking/reminder.mjs';

const root = document.getElementById('adm') as HTMLElement;
type View = 'mark' | 'roster' | 'plan' | 'remind';
const WEAK = [['flow', 'Flow'], ['grammar', 'Grammar'], ['words', 'Words'], ['sound', 'Sound']] as const;
const LEVEL = [['not_yet', 'Chưa'], ['with_help', 'Có giúp'], ['alone', 'Tự làm']] as const;

let A: any = null;                       // GET state
let sel = { classId: '', studentId: '', weekId: '' };
let view: View = 'mark';
let records: any[] | null = null;        // GET student?id=
let recordsFor = '';
let flash: { kind: 'ok' | 'err'; text: string } | null = null;
let job: { text: string } | null = null;
let copying = false;                     // true for a whole slide copy / week start, INCLUDING while the "choose the PDF" box is open
let privatePrompt: { deck: any; weekId: string; message: string; resolve: (f: File | null) => void } | null = null;
let form: any = null;                    // the marking form values for the selected record
const drafts = new Map<string, any>();   // half-written marks, one per record id, kept for the session and dropped after a save
const taskDrafts = new Map<string, any>(); // half-edited questions, one per week id
const typed: Record<string, string> = {};  // text typed in the roster boxes, kept when a save fails
const mediaCache = new Map<string, HTMLElement>();   // the players of the child on screen, reused so a redraw never stops them
const openTexts = new Set<string>();   // transcripts Coach Felix has unfolded
let editTask = '';                       // id of the week whose question editor is open (one at a time)
let planDraft = { text: '', classId: '' };
let remindClass = '';

/* ---------- api ---------- */
async function call(method: string, path: string, body?: any): Promise<{ status: number; body: any }> {
  try {
    const res = await fetch('/api/admin/speaking/' + path, {
      method, cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data: any = null; try { data = await res.json(); } catch { data = null; }
    return { status: res.status, body: data };
  } catch { return { status: 0, body: null }; }
}
const say = (kind: 'ok' | 'err', text: string) => { flash = { kind, text }; render(); };
const errText = (r: { status: number; body: any }) => r.body?.message ? String(r.body.message) : r.status === 0 ? 'Mạng đang chậm hoặc mất kết nối. Thầy thử lại nhé.' : 'Chưa làm được (mã ' + r.status + ').';

async function loadState(keepSel = true) {
  const r = await call('GET', 'state');
  if (r.status === 503 || (r.body && r.body.storage === false) || r.body?.error === 'storage_unavailable') {
    root.setAttribute('aria-busy', 'false');
    return mount(root, h('section', { class: 'col-m', style: 'grid-column:1/-1' }, h('h1', {}, 'Bài nói'),
      h('p', { class: 'msg msg--err', role: 'alert' }, 'Kho lưu bài nói chưa nối được. Thầy chờ một lát rồi bấm Thử lại nhé. Nếu vẫn vậy, thầy báo cho người hỗ trợ kỹ thuật.'),
      h('button', { type: 'button', class: 'btn', onclick: () => void loadState() }, 'Thử lại')));
  }
  if (!r.body?.ok) {
    root.setAttribute('aria-busy', 'false');
    return mount(root, h('section', { style: 'grid-column:1/-1' }, h('p', { class: 'msg msg--err', role: 'alert' }, errText(r)),
      h('button', { type: 'button', class: 'btn', onclick: () => void loadState() }, 'Thử lại')));
  }
  A = r.body; root.setAttribute('aria-busy', 'false');
  const classes: any[] = A.classes || [];
  if (!keepSel || !classes.find(c => c.id === sel.classId)) {
    const q = new URLSearchParams(location.search);
    const stu = (A.students || []).find((s: any) => s.id === q.get('student'));
    sel.classId = stu ? stu.class_id : classes[0]?.id || '';
    sel.studentId = stu ? stu.id : '';
    sel.weekId = stu ? q.get('week') || '' : '';
  }
  if (!sel.studentId) { const first = (A.students || []).find((s: any) => s.class_id === sel.classId); sel.studentId = first?.id || ''; }
  await loadRecords();
  render();
}

async function loadRecords(force = false) {
  if (!sel.studentId) { records = null; recordsFor = ''; return; }
  if (!force && recordsFor === sel.studentId && records) return;
  const r = await call('GET', 'student?id=' + encodeURIComponent(sel.studentId));
  records = r.body?.ok ? r.body.records : [];
  recordsFor = sel.studentId;
}

const cls = () => (A?.classes || []).find((c: any) => c.id === sel.classId);
const stu = () => (A?.students || []).find((s: any) => s.id === sel.studentId);
const weekOf = (c: any, id: string) => (c?.weeks || []).find((w: any) => w.id === id);

/* ---------- left ---------- */
function left() {
  const col = h('section', { class: 'col-l', 'aria-label': 'Lớp và học sinh' }, h('h1', {}, 'Bài nói tuần này'));
  if (!(A.classes || []).length) col.append(h('p', { class: 'empty' }, 'Chưa có lớp nào. Thầy bấm "Học sinh và link" để thêm lớp và học sinh đầu tiên.'));
  for (const c of A.classes || []) {
    col.append(h('h3', {}, c.name));
    const kids = (A.students || []).filter((s: any) => s.class_id === c.id);
    if (!kids.length) col.append(h('p', { class: 'mut sm' }, 'Chưa có học sinh.'));
    for (const s of kids) {
      const st = s.paused ? 'paused' : statusKey(s, A.classes);
      const loop = s.paused ? null : loopStatus({ ...s.current, status: st });
      const label = s.paused ? 'Tạm nghỉ' : loop ? loop.label : statusLabel(st);
      const tone = loop ? loop.tone : st === 'sent' ? 'new' : st === 'marked' ? 'ok' : '';
      col.append(h('button', { type: 'button', class: 'k' + (sel.studentId === s.id && view === 'mark' ? ' on' : ''), 'data-student': s.id,
        onclick: async () => { sel = { classId: c.id, studentId: s.id, weekId: '' }; view = 'mark'; flash = null; editTask = ''; await loadRecords(true); render(); } },
        h('b', {}, s.name), h('span', { class: tone }, label)));
    }
  }
  col.append(h('div', { class: 'nav-links' },
    navLink('Nhắc nộp bài', 'remind'), navLink('Học sinh và link', 'roster'), navLink('Nhập kế hoạch', 'plan')));
  return col;
}
function navLink(label: string, v: View) {
  return h('button', { type: 'button', class: 'lk', 'aria-pressed': view === v ? 'true' : 'false', 'data-view': v, onclick: () => { view = v; flash = null; render(); } }, label);
}

/* ---------- middle ---------- */
function middle() {
  const col = h('section', { class: 'col-m', 'aria-label': 'Chấm bài' });
  if (flash) col.append(h('p', { class: 'msg msg--' + flash.kind, role: flash.kind === 'err' ? 'alert' : 'status' }, flash.text));
  if (view === 'roster') col.append(...rosterView());
  else if (view === 'plan') col.append(...planView());
  else if (view === 'remind') col.append(...remindView());
  else col.append(...markView().filter(Boolean));
  return col;
}

function currentRecord() {
  const s = stu(); const c = cls(); if (!s || !c) return null;
  const wid = sel.weekId || s.current?.week_id || c.current;
  const rec = (records || []).find((r: any) => r.week_id === wid) || null;
  return { wid, rec, week: weekOf(c, wid) };
}

function markView(): Node[] {
  const s = stu(), c = cls();
  if (!s || !c) return [h('h2', {}, 'Chưa chọn học sinh'), h('p', { class: 'empty' }, 'Thầy chọn một bạn ở cột bên trái nhé.')];
  const cur = currentRecord()!;
  const openWid = s.current?.week_id || c.current;
  const week = cur.week || (cur.rec ? { id: cur.wid, title: cur.rec.title || cur.wid, kind: 'lesson', task: null } : null);
  const title = week?.title || '';
  const out: (Node | null)[] = [];
  if (sel.weekId && cur.wid !== openWid) {
    out.push(h('button', { type: 'button', class: 'lk', 'data-act': 'back-current', onclick: () => { sel.weekId = ''; render(); } }, '← Về bài tuần đang mở'));
  }
  out.push(h('h2', {}, s.name + (title ? ', ' + title : '')));
  const rec = cur.rec;
  if (!week) return [...out, h('p', { class: 'empty' }, 'Lớp này chưa mở tuần nào.')];
  if (!rec) return [...out, h('p', { class: 'empty' }, s.paused ? 'Bạn này đang tạm nghỉ.' : s.name + ' chưa nộp bài tuần này.')];
  if (rec.unreadable) return [...out, h('p', { class: 'msg msg--err', role: 'alert' }, 'Không đọc được bài này'), rec.message ? h('p', { class: 'mut' }, String(rec.message)) : null];
  const prev = (records || []).filter((r: any) => r.week_id !== cur.wid && r.mark?.fix)[0];
  out.push(h('p', { class: 'mut' }, 'Nộp ' + whenVi(rec.sent_at) + ', dài ' + clock(rec.duration_s) + (rec.tries > 1 ? ' (lần ' + rec.tries + ')' : '') + '.' + (prev ? ' Lần trước dặn: ' + prev.mark.fix : '')));
  const audio = week.task?.media === 'audio';
  if (rec.loop) {
    out.splice(out.length - 1, 1, loopLine(rec), h('p', { class: 'mut' }, 'Nộp ' + whenVi(rec.sent_at) + '.' + (prev ? ' Lần trước dặn: ' + prev.mark.fix : '')));
    out.push(takes(s, week, rec, cur.wid), markForm(s, c, week, rec));
    return out as Node[];
  }
  out.push(h('div', { class: 'two' },
    h('div', {}, player(rec.id, rec.media_url, audio, s.name), h('a', { class: 'lk', href: rec.media_url, download: 'bai-noi-' + (cur.wid || '') }, audio ? 'Tải bài nói về máy' : 'Tải video về máy')),
    markForm(s, c, week, rec)));
  return out as Node[];
}

/** One player per recording: a redraw (saving, a message, a button press) puts the same element back, so playback is not cut. */
function player(key0: string, url: string, audio: boolean, name: string): HTMLElement {
  const key = key0 + '|' + (audio ? 'a' : 'v');
  let el = mediaCache.get(key);
  if (!el) {
    el = audio ? h('audio', { class: 'aud', controls: true, preload: 'metadata', src: url, 'aria-label': 'Bài nói của ' + name })
      : h('video', { class: 'vid', controls: true, playsinline: true, preload: 'metadata', src: url, 'aria-label': 'Video của ' + name });
    if (mediaCache.size > 6) mediaCache.clear();
    mediaCache.set(key, el);
  }
  return el;
}

/* ---------- a redo loop (SPK-LOOP spec 5): the first try beside the best one ---------- */
function loopLine(rec: any) {
  const loop = rec.loop, n = loop.tries.length;
  const [tag, tone, text] = loop.state === 'done' ? ['Xong ✓', 'good', 'Đạt hết ở lượt ' + (bestTry(loop)?.n || n) + '.']
    : loop.state === 'help' ? ['Cần giúp', 'warn', n >= 3 ? 'Hết ' + n + ' lượt, còn điều chưa đạt.' : 'Thầy chấm khi con mới làm ' + n + ' lượt.']
    : loop.state === 'heard_wrong' ? ['Máy nghe sai', 'plain', 'Con báo máy nghe sai ở lượt ' + n + '. Thầy tự nghe nhé.']
    : loop.state === 'no_check' ? ['Máy chưa chấm', 'plain', 'Thầy tự nghe bài này nhé.']
    : ['Đang làm', 'plain', 'Con mới xong ' + n + ' lượt, chưa hết bài.'];
  return h('p', { class: 'mut sm' }, h('span', { class: 'tag tag--' + tone }, tag), ' ', text);
}
function takes(s: any, week: any, rec: any, wid: string) {
  const loop = rec.loop, audio = week.task?.media === 'audio';
  const first = tryByN(loop, loop.first || 1) || loop.tries[0];
  const best = bestTry(loop);
  const rubric = week.task?.rubric || [];
  // The try being marked is the record itself: it plays from the record's own link, whichever try it is.
  const marked = loop.tries.find((t: any) => t.id ? t.id === rec.id : t.sent_at === rec.sent_at) || null;
  const panel = (t: any, title: string) => {
    const url = t === marked ? rec.media_url : t.media_url;
    const rows = t.status === 'checked'
      ? h('ul', { class: 'tk' }, checkRows(rubric, t).map((r: any) => h('li', { class: r.met ? 'y' : 'n' }, (r.met ? '✓ ' : '✗ ') + r.label)))
      : h('p', { class: 'mut sm' }, t.status === 'pending' ? 'Máy chưa chấm lượt này.' : 'Máy không chấm được lượt này.');
    const tk = s.id + '|' + rec.week_id + '|' + t.n + '|' + t.sent_at;   // one key per child, week and try
    let words: HTMLElement | null = null;
    if (t.transcript) {
      words = h('details', { open: openTexts.has(tk) || null, ontoggle: (e: Event) => { if ((e.target as HTMLDetailsElement).open) openTexts.add(tk); else openTexts.delete(tk); } },
        h('summary', {}, 'Máy nghe được'), h('p', { class: 'txt', lang: 'en' }, highlight(t.transcript, t.checks).map((x: any) => x.mark ? h('b', {}, x.text) : x.text)));
    }
    return h('div', { class: 'take' }, h('h3', {}, title),
      url ? player(tk, url, audio, s.name) : h('p', { class: 'mut sm' }, 'Không còn file của lượt này.'),
      h('p', { class: 'mut sm' }, clock(t.duration_s)), rows, words,
      url ? h('a', { class: 'lk', href: url, download: 'bai-noi-' + (wid || '') + '-luot-' + t.n }, audio ? 'Tải bài nói về máy' : 'Tải video về máy') : null);
  };
  if (!first) return h('p', { class: 'empty' }, 'Chưa có lượt nào.');
  const two = !!best && best.n !== first.n;
  const shown = two ? [first, best] : [first];
  // heard_wrong, no_check or a chosen video: the marked try may be neither the first nor the best one.
  const extra = marked && !shown.includes(marked) ? marked : null;
  const grid = h('div', { class: 'takes' + (two || extra ? '' : ' takes--one') },
    panel(first, two || extra ? 'Lượt đầu' : 'Lượt ' + first.n),
    two ? panel(best, (loop.state === 'open' ? 'Lượt mới nhất (' : 'Lượt tốt nhất (') + best.n + ')') : null,
    extra ? panel(extra, 'Bài thầy chấm (lượt ' + extra.n + ')') : null);
  if (marked) return grid;
  return h('div', {}, player(s.id + '|' + wid + '|' + rec.sent_at, rec.media_url, audio, s.name), grid);
}

function markForm(s: any, c: any, week: any, rec: any) {
  if (!drafts.has(rec.id)) {
    const m = rec.mark || {};
    drafts.set(rec.id, { recId: rec.id, good: m.good || '', fix: m.fix || '', level: m.level || null, correct10: m.correct10 ?? '', weakest: m.weakest || null, band: m.band || '', saving: false });
  }
  form = drafts.get(rec.id);
  const f = form, ielts = c.kind === 'ielts';
  const box = h('div', { class: 'field' });
  const ta = (label: string, key: string, id: string) => {
    const t = h('textarea', { id, maxlength: '600', oninput: (e: Event) => { f[key] = (e.target as HTMLTextAreaElement).value; } }) as HTMLTextAreaElement; t.value = f[key];
    return [h('label', { for: id }, label), t];
  };
  box.append(...ta('Một điểm tốt', 'good', 'f-good'), ...ta('Một điều cần sửa', 'fix', 'f-fix'));
  const seg = (label: string, key: string, opts: readonly (readonly [string, string])[]) => {
    const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    for (const [v, text] of opts) wrap.append(h('button', { type: 'button', 'aria-pressed': f[key] === v ? 'true' : 'false', 'data-v': v,
      onclick: () => { f[key] = f[key] === v ? null : v; wrap.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', f[key] === b.getAttribute('data-v') ? 'true' : 'false')); } }, text));
    return [h('label', {}, label), wrap];
  };
  if (!ielts) box.append(...seg('Con kể được câu chuyện có bước ngoặt', 'level', LEVEL));
  else {
    const sel10 = h('select', { id: 'f-c10', onchange: (e: Event) => { f.correct10 = (e.target as HTMLSelectElement).value; } },
      h('option', { value: '' }, '—'), ...Array.from({ length: 11 }, (_, i) => h('option', { value: String(i) }, String(i)))) as HTMLSelectElement;
    sel10.value = String(f.correct10);
    box.append(h('label', { for: 'f-c10' }, 'Câu đúng (n/10)'), sel10, ...seg('Phần yếu nhất', 'weakest', WEAK));
    if (week.kind === 'mock') {
      const b = h('input', { type: 'text', id: 'f-band', maxlength: '12', oninput: (e: Event) => { f.band = (e.target as HTMLInputElement).value; } }) as HTMLInputElement; b.value = f.band;
      box.append(h('label', { for: 'f-band' }, 'Band (có thể để trống)'), b);
    }
  }
  const open = rec.loop?.state === 'open';
  if (open) box.append(h('p', { class: 'msg', role: 'status' }, 'Con chưa làm xong (lượt ' + rec.loop.tries.length + '/3). Thầy chấm bây giờ thì tuần này của con sẽ kết thúc.'));
  const row = h('div', { class: 'inline', style: 'margin-top:20px' },
    h('button', { type: 'button', class: 'btn', 'data-act': 'save', disabled: f.saving || null, onclick: () => void saveMark(s, week, rec, c) }, rec.mark ? 'Lưu lại và gửi cho con' : 'Lưu và gửi cho con'));
  if (rec.mark) row.append(h('button', { type: 'button', class: 'btn btn--o', 'data-act': 'unmark', onclick: () => void unmark(s, week, rec) }, rec.loop ? 'Bỏ chấm' : 'Mở khóa cho con quay lại'));
  box.append(row);
  if (rec.mark && rec.loop) box.append(h('p', { class: 'mut sm' }, 'Con vẫn xem được bài, tuần này không mở lại.'));
  if (rec.mark) box.append(h('p', { class: 'mut sm' }, 'Đã chấm ' + whenVi(rec.mark.marked_at) + '. Con đang thấy lời nhận xét này.'));
  return box;
}

/** After a save or unlock: fetch the fresh state and records first, and only then drop the draft, so the form is rebuilt from what the server now holds. */
async function refresh(recId: string) {
  await loadState(); await loadRecords(true); drafts.delete(recId); render();
}
async function saveMark(s: any, week: any, rec: any, c: any) {
  const f = form;
  if (!f.fix.trim()) return say('err', 'Thầy viết một điều cần sửa nhé. Chỗ này bắt buộc.');
  const body: any = { student_id: s.id, week_id: week.id, record_id: rec.id, good: f.good.trim(), fix: f.fix.trim(),
    level: c.kind === 'talk' ? f.level || null : null, correct10: c.kind === 'ielts' && f.correct10 !== '' ? Number(f.correct10) : null,
    weakest: c.kind === 'ielts' ? f.weakest || null : null, band: c.kind === 'ielts' && week.kind === 'mock' && f.band.trim() ? f.band.trim() : null };
  f.saving = true; render();
  const r = await call('POST', 'mark', body);
  f.saving = false;
  if (r.body?.ok) { await refresh(rec.id); return say('ok', 'Đã lưu. Con sẽ thấy nhận xét ngay khi mở link.'); }
  if (r.status === 409 && r.body?.error === 'record_changed') { await loadRecords(true); drafts.delete(rec.id); return say('err', 'Bài này vừa thay đổi. Thầy mở lại bài mới nhất rồi chấm nhé.'); }
  say('err', errText(r));
}
async function unmark(s: any, week: any, rec: any) {
  if (!confirm(rec.loop ? 'Bỏ chấm bài của ' + s.name + '? Nhận xét hiện tại sẽ bị gỡ khỏi trang của con. Con vẫn xem được bài, tuần này không mở lại.'
    : 'Mở khóa để ' + s.name + ' quay lại bài này? Nhận xét hiện tại sẽ bị gỡ khỏi trang của con.')) return;
  const r = await call('POST', 'unmark', { student_id: s.id, week_id: week.id, record_id: rec.id });
  if (r.body?.ok) { await refresh(rec.id); return say('ok', rec.loop ? 'Đã bỏ chấm bài của ' + s.name + '.' : 'Đã mở khóa. ' + s.name + ' có thể quay lại.'); }
  say('err', errText(r));
}

/* ---------- roster ---------- */
function rosterView(): Node[] {
  const out: Node[] = [h('h2', {}, 'Học sinh và link'), h('p', { class: 'mut' }, 'Mỗi bạn một link riêng. Gửi link qua Zalo một lần là đủ.')];
  for (const c of A.classes || []) {
    out.push(h('h3', {}, c.name + (c.kind === 'ielts' ? ' (IELTS)' : ' (Talk Lab)')));
    const list = h('ul', { class: 'rows' });
    for (const s of (A.students || []).filter((x: any) => x.class_id === c.id)) {
      const url = location.origin + s.link_path;
      list.append(h('li', { 'data-student-row': s.id },
        h('span', { class: 'nm' }, s.name, s.paused ? h('span', { class: 'tag', style: 'margin-left:8px' }, 'Tạm nghỉ') : null),
        h('span', { class: 'act' },
          h('button', { type: 'button', class: 'btn btn--o', 'data-act': 'copy-link', onclick: async () => { await copy(url); say('ok', 'Đã chép link của ' + s.name + '.'); } }, 'Chép link'),
          h('button', { type: 'button', class: 'btn btn--o', 'data-act': 'new-link', onclick: async () => {
            if (!confirm('Làm link mới cho ' + s.name + '? Link cũ sẽ không mở được nữa.')) return;
            const r = await call('POST', 'roster', { action: 'new_link', student_id: s.id });
            if (r.body?.ok) { await loadState(); const n = (A.students || []).find((x: any) => x.id === s.id); if (n) await copy(location.origin + n.link_path); say('ok', 'Đã làm link mới và chép sẵn. Link cũ không còn mở được.'); } else say('err', errText(r));
          } }, 'Link mới'),
          h('button', { type: 'button', class: 'btn btn--o', 'data-act': s.paused ? 'resume' : 'pause', onclick: async () => {
            const r = await call('POST', 'roster', { action: s.paused ? 'resume' : 'pause', student_id: s.id });
            if (r.body?.ok) { await loadState(); say('ok', s.paused ? s.name + ' đã được mở lại.' : s.name + ' đã tạm nghỉ.'); } else say('err', errText(r));
          } }, s.paused ? 'Mở lại' : 'Tạm nghỉ'),
          h('button', { type: 'button', class: 'btn btn--o', 'data-act': 'rename', onclick: async () => {
            const name = prompt('Tên mới cho ' + s.name + ':', s.name); if (name === null) return;
            const r = await call('POST', 'roster', { action: 'rename', student_id: s.id, name });
            if (r.body?.ok) { await loadState(); say('ok', 'Đã đổi tên.'); } else say('err', errText(r));
          } }, 'Đổi tên'))));
    }
    out.push(list);
    const tk = 's:' + c.id;
    const input = h('input', { type: 'text', maxlength: '40', placeholder: 'Tên học sinh mới', 'aria-label': 'Tên học sinh mới trong ' + c.name, oninput: (e: Event) => { typed[tk] = (e.target as HTMLInputElement).value; } }) as HTMLInputElement;
    input.value = typed[tk] || '';
    out.push(h('div', { class: 'inline' }, input, h('button', { type: 'button', class: 'btn btn--g', 'data-act': 'add-student', onclick: async () => {
      if (!input.value.trim()) return say('err', 'Thầy gõ tên học sinh trước nhé.');
      const r = await call('POST', 'roster', { action: 'add_student', class_id: c.id, name: input.value });
      if (r.body?.ok) { delete typed[tk]; await loadState(); say('ok', 'Đã thêm ' + (r.body.student?.name || input.value.trim()) + '.'); } else say('err', errText(r));
    } }, 'Thêm học sinh')));
  }
  const cn = h('input', { type: 'text', maxlength: '40', placeholder: 'Tên lớp mới', 'aria-label': 'Tên lớp mới', oninput: (e: Event) => { typed.cn = (e.target as HTMLInputElement).value; } }) as HTMLInputElement;
  cn.value = typed.cn || '';
  const ck = h('select', { 'aria-label': 'Loại lớp', style: 'max-width:200px', onchange: (e: Event) => { typed.ck = (e.target as HTMLSelectElement).value; } }, h('option', { value: 'talk' }, 'Talk Lab'), h('option', { value: 'ielts' }, 'IELTS')) as HTMLSelectElement;
  ck.value = typed.ck || 'talk';
  out.push(h('h3', {}, 'Thêm lớp'), h('div', { class: 'inline' }, cn, ck, h('button', { type: 'button', class: 'btn btn--g', 'data-act': 'add-class', onclick: async () => {
    if (!cn.value.trim()) return say('err', 'Thầy gõ tên lớp trước nhé.');
    const r = await call('POST', 'roster', { action: 'add_class', name: cn.value, kind: ck.value });
    if (r.body?.ok) { delete typed.cn; delete typed.ck; await loadState(); say('ok', 'Đã thêm lớp.'); } else say('err', errText(r));
  } }, 'Thêm lớp')));
  return out;
}

async function copy(text: string) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; } } catch { /* fall through */ }
  const ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true' }) as HTMLTextAreaElement; ta.value = text; document.body.append(ta); ta.select();
  try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
}

/* ---------- plan import ---------- */
function planView(): Node[] {
  const out: Node[] = [h('h2', {}, 'Nhập kế hoạch'), h('p', { class: 'mut' }, 'Dán nội dung file kế hoạch hoặc chọn file. Thầy sẽ thấy sẽ đổi gì trước khi lưu.')];
  const classId = planDraft.classId || sel.classId;
  const csel = h('select', { id: 'p-class', 'aria-label': 'Lớp', onchange: (e: Event) => { planDraft.classId = (e.target as HTMLSelectElement).value; render(); } },
    ...(A.classes || []).map((c: any) => h('option', { value: c.id }, c.name))) as HTMLSelectElement;
  csel.value = classId;
  const ta = h('textarea', { id: 'p-text', rows: '8', 'aria-label': 'Nội dung kế hoạch', placeholder: '{"weeks":[…]}', style: 'min-height:160px;font-family:ui-monospace,monospace;font-size:14px', oninput: (e: Event) => { planDraft.text = (e.target as HTMLTextAreaElement).value; render(); } }) as HTMLTextAreaElement;
  ta.value = planDraft.text;
  const file = h('input', { type: 'file', id: 'p-file', accept: '.json,application/json', 'aria-label': 'Chọn file kế hoạch' }) as HTMLInputElement;
  file.addEventListener('change', async () => { const f = file.files?.[0]; if (f) { planDraft.text = await f.text(); render(); } });
  out.push(h('div', { class: 'field' }, h('label', { for: 'p-class' }, 'Lớp nhận kế hoạch'), csel, h('label', { for: 'p-text' }, 'Kế hoạch (JSON)'), ta, h('div', { class: 'inline' }, h('label', { class: 'btn btn--o filebtn' }, 'Chọn file kế hoạch', file))));
  if (!planDraft.text.trim()) return out;
  const parsed: any = parsePlanText(planDraft.text, classId);
  if (!parsed.ok) {
    out.push(h('p', { class: 'msg msg--err', role: 'alert' }, parsed.message));
    if (parsed.reason === 'choose') {
      const pick = h('select', { id: 'p-pick', 'aria-label': 'Chọn lớp trong file' }, ...parsed.classIds.map((id: string) => h('option', { value: id }, id))) as HTMLSelectElement;
      out.push(h('div', { class: 'inline' }, pick, h('button', { type: 'button', class: 'btn', 'data-act': 'pick-class', onclick: () => {
        const r: any = parsePlanText(planDraft.text, pick.value);
        if (r.ok) { planDraft.text = JSON.stringify({ weeks: r.weeks }, null, 2); render(); } else say('err', r.message);
      } }, 'Dùng lớp này')));
    }
    return out;
  }
  const c = (A.classes || []).find((x: any) => x.id === classId);
  const d = planDiff(c?.weeks || [], parsed.weeks);
  const line = (label: string, ids: string[]) => ids.length ? h('li', {}, h('b', {}, label + ' ' + ids.length + ': '), ids.join(', ')) : null;
  out.push(h('div', { class: 'box', id: 'p-diff', role: 'status' }, h('b', {}, 'Nếu lưu, lớp ' + (c?.name || classId) + ' sẽ có ' + parsed.weeks.length + ' tuần.'),
    h('ul', {}, line('Tuần mới', d.added), line('Tuần đổi nội dung', d.changed), line('Giữ nguyên', d.same), line('Bỏ đi', d.dropped)),
    d.blocked.length ? h('p', { class: 'msg msg--err' }, 'Không thể bỏ tuần đã mở: ' + d.blocked.join(', ') + '. Thầy thêm lại các tuần này vào file nhé.') : null));
  out.push(h('button', { type: 'button', class: 'btn', 'data-act': 'save-plan', disabled: d.blocked.length ? true : null, onclick: async () => {
    const r = await call('POST', 'plan', { action: 'import', class_id: classId, weeks: parsed.weeks });
    if (r.body?.ok) { planDraft.text = ''; await loadState(); say('ok', 'Đã lưu kế hoạch cho ' + (c?.name || classId) + '.'); } else say('err', errText(r));
  } }, 'Lưu kế hoạch'));
  return out;
}

/* ---------- reminders ---------- */
function remindView(): Node[] {
  const classId = remindClass || '';
  const list = waiting(A.students, classId, A.classes);
  const out: Node[] = [h('h2', {}, 'Nhắc nộp bài')];
  const csel = h('select', { id: 'r-class', 'aria-label': 'Lớp', style: 'max-width:280px', onchange: (e: Event) => { remindClass = (e.target as HTMLSelectElement).value; render(); } },
    h('option', { value: '' }, 'Tất cả các lớp'), ...(A.classes || []).map((c: any) => h('option', { value: c.id }, c.name))) as HTMLSelectElement;
  csel.value = classId; out.push(csel);
  if (!list.length) return [...out, h('p', { class: 'empty', role: 'status' }, 'Ai cũng nộp bài rồi. Giỏi quá!')];
  out.push(h('p', { class: 'mut' }, list.length + ' bạn chưa nộp xong: ' + list.map((s: any) => s.name).join(', ') + '.'),
    h('button', { type: 'button', class: 'btn', 'data-act': 'copy-all', onclick: async () => { await copy(reminderAll(list, location.origin)); say('ok', 'Đã chép tin nhắn cho ' + list.length + ' bạn. Thầy dán vào Zalo nhé.'); } }, 'Chép tin nhắn cho tất cả'));
  const ul = h('ul', { class: 'rows' });
  for (const s of list) ul.append(h('li', {}, h('span', { class: 'nm' }, s.name, openLoopLine(s) ? h('span', { class: 'mut sm', style: 'display:block' }, openLoopLine(s)) : null), h('button', { type: 'button', class: 'btn btn--o', onclick: async () => { await copy(reminderMessage(s, location.origin)); say('ok', 'Đã chép tin nhắn cho ' + s.name + '.'); } }, 'Chép tin nhắn')));
  out.push(ul);
  return out;
}

/* ---------- right: this week + history ---------- */
function nextWeek(c: any) { return (c?.weeks || []).filter((w: any) => !w.opened_at).sort((a: any, b: any) => a.starts.localeCompare(b.starts))[0] || null; }
function curWeek(c: any) { return weekOf(c, c?.current) || null; }

function right() {
  const col = h('section', { class: 'col-r', 'aria-label': 'Tuần này của lớp' });
  const c = cls();
  if (!c) return col;
  if (job) col.append(h('p', { class: 'job', role: 'status', 'aria-live': 'polite', id: 'job' }, job.text));
  if (privatePrompt) col.append(privateBox());
  const nw = nextWeek(c);
  if (nw) col.append(weekCard('Giao bài tuần tới', nw, true, c));
  const cw = curWeek(c);
  if (cw) col.append(weekCard('Tuần đang mở: ' + cw.title, cw, false, c));
  if (!nw && !cw) col.append(h('p', { class: 'mut' }, 'Lớp này chưa có kế hoạch. Thầy bấm "Nhập kế hoạch" ở cột bên trái.'));
  const s = stu();
  const shownWeek = s && view === 'mark' ? currentRecord()?.week : null;
  const rubric = (shownWeek || cw)?.task?.rubric || [];
  if (rubric.length) col.prepend(h('div', { class: 'hwk', id: 'rubric' }, h('h3', { style: 'margin-top:0' }, rubric.length + ' điều cần đạt tuần này'),
    h('ul', { class: 'decks' }, ...rubric.map((r: any) => h('li', {}, r.label)))));
  if (s) {
    col.append(h('h3', {}, 'Các bài trước của ' + s.name));
    const past = records || [];
    const shown = view === 'mark' ? currentRecord()?.wid : '';
    if (!past.length) col.append(h('p', { class: 'mut sm' }, 'Chưa có bài nào.'));
    for (const r of past) {
      const on = shown === r.week_id;
      col.append(h('button', { type: 'button', class: 'hist' + (on ? ' on' : ''), 'data-hist': r.week_id, 'aria-pressed': on ? 'true' : 'false',
        onclick: () => { sel.weekId = r.week_id; view = 'mark'; flash = null; render(); } },
        h('b', {}, r.title || r.week_id),
        h('small', { class: !r.unreadable && !r.mark ? 'new' : '' }, r.unreadable ? 'Không đọc được bài này' : r.mark ? 'Sửa: ' + r.mark.fix : 'Chưa chấm')));
    }
  }
  return col;
}

function deckLine(week: any, d: any, i: number, c: any) {
  const copied = d.slides ? 'Đã chép ' + d.slides.count + ' slide' : 'Chưa chép slide';
  return h('li', {}, h('b', {}, d.title || 'Slide ' + (i + 1)), ' · ', copied, ' ',
    h('button', { type: 'button', class: 'lk', 'data-act': 'update-slides', disabled: job || copying ? true : null, onclick: () => { if (!copying) void runCopy(c, week, [d], false); } }, d.slides ? 'Cập nhật slide' : 'Chép slide'));
}

function weekCard(heading: string, w: any, upcoming: boolean, c: any) {
  const t = w.task;
  const box = h('div', { class: 'hwk', 'data-week': w.id }, h('h3', { style: 'margin-top:0' }, heading));
  box.append(h('p', {}, (c.kind === 'ielts' ? 'IELTS' : 'Talk Lab') + ', ' + w.id.replace('w0', 'tuần ').replace('w', 'tuần ') + ': ', h('b', {}, w.title),
    w.kind === 'mock' ? ' (bài thi thử)' : '', t ? '. ' + (t.media === 'audio' ? 'Thu âm' : 'Video') + ' tối đa ' + clock(t.max_s) + '.' : '. Chưa có bài nói.'));
  if (t?.question) box.append(h('p', { class: 'mut sm' }, '“' + t.question + '”'));
  if ((w.decks || []).length) box.append(h('ul', { class: 'decks' }, ...w.decks.map((d: any, i: number) => deckLine(w, d, i, c))));
  if (upcoming) {
    box.append(h('button', { type: 'button', class: 'btn', 'data-act': 'start-week', disabled: job || copying ? true : null, onclick: () => { if (!copying) void startWeek(c, w); } }, 'Bắt đầu tuần này'),
      h('p', { class: 'mut sm' }, 'Thầy chép slide trước, rồi mở bài cho các bạn.'));
  } else {
    if (w.kind === 'mock' && !w.slides_opened_at) box.append(h('button', { type: 'button', class: 'btn', 'data-act': 'open-slides', onclick: () => void openSlides(c, w) }, 'Mở slide bài thi'),
      h('p', { class: 'mut sm' }, 'Slide bài thi đang đóng, các bạn chưa thấy.'));
    else if (w.slides_opened_at) box.append(h('p', { class: 'mut sm' }, 'Các bạn đang thấy slide của tuần này.'));
  }
  if (t) {   // the question may be changed for any week that has a speaking task, open or not
    box.append(h('button', { type: 'button', class: 'lk', 'data-act': 'edit-task', onclick: () => { editTask = editTask === w.id ? '' : w.id; render(); } }, 'Tự viết câu hỏi khác'));
    if (editTask === w.id) box.append(taskEditor(c, w));
  }
  return box;
}

function taskEditor(c: any, w: any) {
  const t = w.task;
  const d = taskDrafts.get(w.id) || { question: t.question || '', hint: t.hint || '', due: t.due || '', max: String(t.max_s || 60) };
  taskDrafts.set(w.id, d);
  const field = (id: string, key: string, label: string, ph = '') => {
    const i = h('input', { type: 'text', id: id + '-' + w.id, 'aria-label': label, placeholder: ph, oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value; } }) as HTMLInputElement;
    i.value = d[key]; return i;
  };
  const q = field('t-q', 'question', 'Câu hỏi'), hint = field('t-h', 'hint', 'Gợi ý'), due = field('t-d', 'due', 'Hạn nộp (2026-01-10)', '2026-01-10'), max = field('t-m', 'max', 'Số giây tối đa');
  return h('div', { class: 'box field' }, h('label', { for: q.id }, 'Câu hỏi'), q, h('label', { for: hint.id }, 'Gợi ý'), hint, h('label', { for: due.id }, 'Hạn nộp (năm-tháng-ngày)'), due, h('label', { for: max.id }, 'Số giây tối đa'), max,
    h('button', { type: 'button', class: 'btn', 'data-act': 'save-task', style: 'margin-top:12px', onclick: async () => {
      const r = await call('POST', 'plan', { action: 'edit_task', class_id: c.id, week_id: w.id, task: { ...t, question: d.question.trim(), hint: d.hint.trim(), due: d.due.trim(), max_s: Number(d.max) || t.max_s } });
      if (r.body?.ok) { taskDrafts.delete(w.id); editTask = ''; await loadState(); say('ok', 'Đã đổi câu hỏi.'); } else say('err', errText(r));
    } }, 'Lưu câu hỏi'));
}

function privateBox() {
  const p = privatePrompt!;
  const input = h('input', { type: 'file', accept: 'application/pdf,.pdf', id: 'pdf-pick', 'aria-label': 'Chọn file PDF của slide' }) as HTMLInputElement;
  input.addEventListener('change', () => { const f = input.files?.[0]; if (f) { const res = p.resolve; privatePrompt = null; res(f); } });
  return h('div', { class: 'box', role: 'alert', id: 'private-box' }, h('b', {}, p.deck.title || 'Slide'),
    h('p', {}, p.message || 'File này đang để riêng tư. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé.'), h('label', { class: 'btn btn--g filebtn' }, 'Chọn file PDF', input),
    h('div', { class: 'inline' }, h('button', { type: 'button', class: 'btn btn--o', 'data-act': 'skip-deck', onclick: () => { const res = p.resolve; privatePrompt = null; res(null); } }, 'Bỏ qua slide này')));
}

/* ---------- copy slides + open ---------- */
/** One copy or week start at a time. A nested call (startWeek -> runCopy) shares the flag of the outer one. */
async function withCopying<T>(fn: () => Promise<T>): Promise<T> {
  if (copying) return fn();
  copying = true; render();
  try { return await fn(); } finally { copying = false; render(); }
}
window.addEventListener('beforeunload', e => { if (copying) { e.preventDefault(); e.returnValue = 'Đang chép slide. Nếu thầy đóng trang, bản chép dở sẽ mất.'; } });
const runCopy = (c: any, week: any, decks: any[], thenOpen: boolean) => withCopying(() => runCopyInner(c, week, decks, thenOpen));
const startWeek = (c: any, w: any) => withCopying(() => startWeekInner(c, w));

async function runCopyInner(c: any, week: any, decks: any[], thenOpen: boolean): Promise<string[]> {
  const problems: string[] = [];
  for (const d of decks) {
    let file: File | null = null;
    for (;;) {
      job = { text: 'Đang chép slide: ' + (d.title || d.doc) + '…' }; render();
      const r = await copyDeck(d.doc, (n, of) => { job = { text: 'Đang chép slide ' + n + '/' + of + ' (' + (d.title || 'slide') + ')' }; const el = document.getElementById('job'); if (el) el.textContent = job.text; }, file);
      if (r.ok) break;
      if (r.reason === 'private' || r.reason === 'pick') {
        file = await new Promise<File | null>(resolve => { privatePrompt = { deck: d, weekId: week.id, message: r.reason === 'private' ? '' : r.message, resolve }; job = null; render(); });
        if (!file) { problems.push((d.title || 'Slide') + (r.reason === 'private' ? ': file riêng tư, chưa chép.' : ': chưa tải được từ Google, chưa chép.')); break; }
        continue;
      }
      problems.push((d.title || 'Slide') + ': ' + r.message + (r.at ? ' (dừng ở slide ' + r.at + '/' + r.of + '; bản cũ vẫn dùng được, bạn nhỏ chưa thấy bản chép dở)' : ''));
      break;
    }
  }
  job = null;
  if (!thenOpen) {
    await loadState();
    say(problems.length ? 'err' : 'ok', problems.length ? 'Chưa chép xong. ' + problems.join(' ') : 'Đã chép xong slide.');
  }
  return problems;
}

async function startWeekInner(c: any, w: any) {
  const need = (w.decks || []).filter((d: any) => !d.slides);
  const problems = need.length ? await runCopy(c, w, need, true) : [];
  job = { text: 'Đang mở bài cho các bạn…' }; render();
  const r = await call('POST', 'plan', { action: 'open', class_id: c.id, week_id: w.id });
  job = null;
  if (!r.body?.ok) { await loadState(); return say('err', 'Chưa mở được tuần. ' + errText(r)); }
  await loadState();
  say(problems.length ? 'err' : 'ok', 'Đã mở tuần "' + w.title + '" cho các bạn.' + (problems.length ? ' Bài nói đã mở, nhưng slide chưa chép được: ' + problems.join(' ') + ' Thầy bấm "Chép slide" để thử lại.' : ''));
}
async function openSlides(c: any, w: any) {
  const r = await call('POST', 'plan', { action: 'open_slides', class_id: c.id, week_id: w.id });
  if (r.body?.ok) { await loadState(); say('ok', 'Đã mở slide bài thi cho các bạn.'); } else say('err', errText(r));
}

/* ---------- paint ---------- */
function render() {
  if (!A) return;
  const active = document.activeElement as HTMLElement | null;
  const key = active?.id || active?.getAttribute?.('data-act') || '';
  const keepScroll = window.scrollY;
  mount(root, left(), middle(), right());
  const again = key ? (document.getElementById(key) || document.querySelector<HTMLElement>('[data-act="' + key + '"]')) : null;
  if (again && (active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA' || active?.tagName === 'SELECT')) { again.focus(); try { (again as HTMLInputElement).setSelectionRange((active as HTMLInputElement).selectionStart!, (active as HTMLInputElement).selectionEnd!); } catch { /* not text */ } }
  window.scrollTo(0, keepScroll);
}

void loadState(false);
