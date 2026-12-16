// R2L-HW-ALERT lane U: the "Chờ chấm" list, the admin-home card and the marking deep link. Made-up kids, classes and titles only (public repo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as V from '../src/lib/osad-inbox-view.mjs';

const read = (p) => readFileSync(p, 'utf8');
const code = ts.transpileModule(read('src/scripts/osad-inbox.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(code, { exports: mod.exports, module: mod, require: () => V, String, Number, JSON, Promise, Date, Math, Array, Object });
const { drawInbox, drawInboxCard } = mod.exports;

const NOW = Date.parse('2026-12-15T05:00:00Z');
const H = 3600 * 1000;
const row = (n, extra = {}) => ({ class_id: 'cls-' + n, class_name: 'Lớp Sao ' + n, student_name: 'Bé Mai ' + n, sub_id: 'sub-' + n, title: 'The Little Fox ' + n, mode: 'retell', submitted_at: new Date(NOW - 30 * H).toISOString(), ...extra });
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

// ---------- rows, links, age ----------
test('the link opens exactly one video and encodes both ids', () => {
  assert.equal(V.markHref(row(1)), '/admin/classes?class=cls-1&mark=1&sub=sub-1&from=inbox');
  assert.equal(V.markHref({ class_id: 'a b&c', sub_id: 'x/y?z#1' }), '/admin/classes?class=a%20b%26c&mark=1&sub=x%2Fy%3Fz%231&from=inbox');
});

test('age tag: none at 2 days, "3 ngày" at 3, more later; a bad date has no tag', () => {
  const at = (days, extraH = 0) => new Date(NOW - days * 24 * H - extraH * H).toISOString();
  assert.equal(V.ageTag(at(2, 23), NOW), '');
  assert.equal(V.ageTag(at(3), NOW), '3 ngày');
  assert.equal(V.ageTag(at(4, 5), NOW), '4 ngày');
  assert.equal(V.ageTag('nonsense', NOW), '');
  assert.equal(V.ageTag(new Date(NOW + H).toISOString(), NOW), '');
});

test('a row view carries name, class, title, when, tag and the Chấm → text', () => {
  const v = V.rowView(row(1, { submitted_at: new Date(NOW - 4 * 24 * H).toISOString() }), NOW);
  assert.equal(v.name, 'Bé Mai 1'); assert.equal(v.className, 'Lớp Sao 1'); assert.equal(v.title, 'The Little Fox 1');
  assert.match(v.when, /^(Thứ|Chủ nhật)/); assert.equal(v.tag, '4 ngày'); assert.equal(v.cta, 'Chấm →');
  assert.equal(V.rowView(row(2, { student_name: '' }), NOW).name, 'Một bạn');
});

test('texts: none, one, many, over 200', () => {
  assert.equal(V.T.empty, 'Không còn video nào chờ. Giỏi quá!');
  assert.equal(V.headline(1), '1 video đang chờ, bài nộp lâu nhất ở trên.');
  assert.equal(V.headline(37), '37 video đang chờ, bài nộp lâu nhất ở trên.');
  assert.equal(V.moreNote(37, 37), '');
  assert.equal(V.moreNote(250, 200), 'Còn 50 video nữa chưa hiện ở đây. Chấm bớt rồi tải lại nhé.');
  assert.equal(V.T.failed, 'Chưa tải được danh sách.'); assert.equal(V.T.retry, 'Thử lại'); assert.equal(V.T.title, 'Chờ chấm');
});

// ---------- loader: failure, retry, late answer ----------
test('a good answer fills the list; a failure never becomes 0 and keeps what was known', async () => {
  let reply = () => answer({ ok: true, total: 2, waiting: [row(1), row(2)] });
  const L = V.createInboxLoader({ fetch: async () => reply() });
  await L.load();
  assert.deepEqual([L.state.status, L.state.total, L.state.waiting.length], ['ok', 2, 2]);
  reply = () => answer({ ok: false, error: 'server_error', error_vi: 'x' }, 500);
  await L.load();
  assert.equal(L.state.status, 'error'); assert.equal(L.state.total, 2);   // the old list is kept, not 0
  reply = () => { throw new Error('offline'); };
  await L.load(); assert.equal(L.state.status, 'error');
  reply = () => answer({ ok: true, total: 0, waiting: [] });
  await L.load(); assert.deepEqual([L.state.status, L.state.total], ['ok', 0]);
});

test('a first failure shows no number at all; a malformed answer counts as a failure', async () => {
  const L = V.createInboxLoader({ fetch: async () => answer({ ok: true, total: 'x' }) });
  await L.load();
  assert.equal(L.state.status, 'error'); assert.equal(L.state.loadedOnce, false);
  assert.deepEqual(V.cardView(L.state), { badge: null, text: '' });
});

test('a late, older answer never overwrites a newer one; the list stays while it reloads', async () => {
  const gates = []; const seen = [];
  const L = V.createInboxLoader({ fetch: () => new Promise((res) => gates.push(res)), onChange: (s) => seen.push(s.status) });
  const first = L.load();            // older, slow
  const second = L.load();           // newer
  gates[1](answer({ ok: true, total: 1, waiting: [row(9)] })); await second;
  gates[0](answer({ ok: true, total: 5, waiting: [row(1), row(2), row(3), row(4), row(5)] })); await first;
  assert.equal(L.state.total, 1); assert.equal(L.state.waiting[0].sub_id, 'sub-9');
  // reload with a list on screen: the status never goes back to 'loading'
  const third = L.load(); assert.equal(L.state.status, 'ok'); assert.equal(L.state.waiting.length, 1);
  gates[2](answer({ ok: true, total: 0, waiting: [] })); await third;
  assert.equal(L.state.status, 'ok'); assert.equal(L.state.total, 0);
});

// ---------- card states ----------
test('card: loading and failed show no badge; zero says Đã chấm hết; n shows the number', async () => {
  assert.deepEqual(V.cardView({ status: 'loading', total: 0, waiting: [], loadedOnce: false }), { badge: null, text: '' });
  assert.deepEqual(V.cardView({ status: 'error', total: 0, waiting: [], loadedOnce: false }), { badge: null, text: '' });
  assert.deepEqual(V.cardView({ status: 'ok', total: 0, waiting: [], loadedOnce: true }), { badge: null, text: 'Đã chấm hết' });
  assert.deepEqual(V.cardView({ status: 'ok', total: 12, waiting: [], loadedOnce: true }), { badge: '12', text: '' });
});

// ---------- DOM drawing, against a tiny fake document ----------
function fakeDoc(ids) {
  const mk = (tag) => ({ tag, className: '', children: [], attrs: {}, hidden: false, _text: '', lang: '', href: '',
    set textContent(v) { this._text = String(v); this.children = []; }, get textContent() { return this._text + this.children.map((c) => (c.nodeText ?? c.textContent)).join(''); },
    append(...k) { this.children.push(...k); }, replaceChildren(...k) { this.children = k; this._text = ''; },
    setAttribute(k, v) { this.attrs[k] = v; } });
  const nodes = {}; for (const id of ids) nodes[id] = mk('el');
  return { nodes, getElementById: (id) => nodes[id], createElement: mk, createTextNode: (t) => ({ nodeText: t }) };
}
const INBOX_IDS = ['inbox-line', 'inbox-error', 'inbox-empty', 'inbox-list', 'inbox-more', 'inbox-unreadable', 'inbox-empty-text'];
const find = (n, pred, out = []) => { if (pred(n)) out.push(n); (n.children || []).forEach((c) => find(c, pred, out)); return out; };

test('the list draws one link per video with textContent only, the title as English, and a tag at 3+ days', () => {
  const doc = fakeDoc(INBOX_IDS);
  const evil = '<img src=x onerror=alert(1)>';
  const rows = [row(1, { student_name: evil, submitted_at: new Date(NOW - 4 * 24 * H).toISOString() }), row(2)];
  drawInbox(doc, { status: 'ok', total: 2, waiting: rows, loadedOnce: true }, NOW);
  const li = doc.nodes['inbox-list'].children; assert.equal(li.length, 2);
  const a = li[0].children[0]; assert.equal(a.className, 'inbox__row'); assert.equal(a.href, '/admin/classes?class=cls-1&mark=1&sub=sub-1&from=inbox');
  const name = find(a, (n) => n.className === 'inbox__name')[0]; assert.equal(name.textContent, evil);   // text, never markup
  assert.equal(find(a, (n) => n.className === 'inbox__story')[0].lang, 'en');
  assert.equal(find(a, (n) => n.className === 'inbox__tag')[0].textContent, '4 ngày');
  assert.equal(find(li[1], (n) => n.className === 'inbox__tag').length, 0);
  assert.equal(find(a, (n) => n.className === 'inbox__go')[0].textContent, 'Chấm →');
  assert.equal(doc.nodes['inbox-line'].textContent, '2 video đang chờ, bài nộp lâu nhất ở trên.');
  assert.ok(doc.nodes['inbox-error'].hidden && doc.nodes['inbox-empty'].hidden && doc.nodes['inbox-more'].hidden);
});

test('empty, failed (first time and with a list on screen) and over-200 screens', () => {
  const doc = fakeDoc(INBOX_IDS);
  drawInbox(doc, { status: 'ok', total: 0, waiting: [], loadedOnce: true }, NOW);
  assert.equal(doc.nodes['inbox-empty'].hidden, false); assert.equal(doc.nodes['inbox-error'].hidden, true); assert.equal(doc.nodes['inbox-line'].textContent, '');
  drawInbox(doc, { status: 'error', total: 0, waiting: [], loadedOnce: false }, NOW);
  assert.equal(doc.nodes['inbox-error'].hidden, false); assert.equal(doc.nodes['inbox-empty'].hidden, true);   // never "0 video" and never the empty state
  assert.ok(!/0 video/.test(doc.nodes['inbox-line'].textContent));
  drawInbox(doc, { status: 'error', total: 2, waiting: [row(1), row(2)], loadedOnce: true }, NOW);
  assert.equal(doc.nodes['inbox-error'].hidden, false); assert.equal(doc.nodes['inbox-list'].children.length, 2);   // retry stays, list stays
  const many = Array.from({ length: 200 }, (_, i) => row(i));
  drawInbox(doc, { status: 'ok', total: 230, waiting: many, loadedOnce: true }, NOW);
  assert.equal(doc.nodes['inbox-more'].hidden, false); assert.match(doc.nodes['inbox-more'].textContent, /Còn 30 video/);
  drawInbox(doc, { status: 'loading', total: 0, waiting: [], loadedOnce: false }, NOW);
  assert.equal(doc.nodes['inbox-line'].textContent, 'Đang tải…');
});

test('the home card badge: hidden while loading/failed, number when n, "Đã chấm hết" at zero', () => {
  const doc = fakeDoc(['inbox-card-badge', 'inbox-card-zero', 'inbox-card']);
  drawInboxCard(doc, { status: 'loading', total: 0, waiting: [], loadedOnce: false });
  assert.equal(doc.nodes['inbox-card-badge'].hidden, true); assert.equal(doc.nodes['inbox-card-zero'].hidden, true);
  drawInboxCard(doc, { status: 'ok', total: 7, waiting: [], loadedOnce: true });
  assert.equal(doc.nodes['inbox-card-badge'].hidden, false); assert.equal(doc.nodes['inbox-card-badge'].textContent, '7');
  drawInboxCard(doc, { status: 'ok', total: 0, waiting: [], loadedOnce: true });
  assert.equal(doc.nodes['inbox-card-badge'].hidden, true); assert.equal(doc.nodes['inbox-card-zero'].textContent, 'Đã chấm hết');
  drawInboxCard(doc, { status: 'error', total: 0, waiting: [], loadedOnce: false });
  assert.equal(doc.nodes['inbox-card-badge'].hidden, true); assert.equal(doc.nodes['inbox-card-zero'].hidden, true);
});

// ---------- deep link ----------
const sub = (id, task, extra = {}) => ({ id, task_id: task, code: 'C' + id, submitted_at: '2026-12-10T01:00:00Z', mark: null, ...extra });
const ASSIGN = [{ task_id: 'w2' }, { task_id: 'w1' }];   // newest first

test('deep link: a live video opens in its own week, selected, on the unmarked tab', () => {
  const rows = [sub('a', 'w1'), sub('b', 'w1', { submitted_at: '2026-12-11T01:00:00Z' }), sub('c', 'w2')];
  assert.deepEqual(V.resolveMarkTarget({ rows, assignments: ASSIGN, sub: 'b' }), { taskId: 'w1', selId: 'b', tab: 'unmarked', notice: '' });
});
test('deep link: a marked video opens on the marked tab', () => {
  const rows = [sub('a', 'w1', { mark: { diamonds: 10, note: '' } }), sub('c', 'w2')];
  assert.deepEqual(V.resolveMarkTarget({ rows, assignments: ASSIGN, sub: 'a' }), { taskId: 'w1', selId: 'a', tab: 'marked', notice: '' });
});
test('deep link: a replaced video falls back to the newest week with an unmarked one, with the status line', () => {
  const rows = [sub('a', 'w1'), sub('z', 'w2', { mark: { diamonds: 5, note: '' } }), sub('y', 'w1', { submitted_at: '2026-12-09T01:00:00Z' })];
  const t = V.resolveMarkTarget({ rows, assignments: ASSIGN, sub: 'gone' });
  assert.deepEqual([t.taskId, t.selId, t.tab], ['w1', 'y', 'unmarked']);   // w2 is all marked: the newest week WITH a waiting video is w1; its oldest is selected
  assert.equal(t.notice, 'Bài này đã được nộp lại hoặc không còn. Đây là các bài đang chờ.');
});
test('deep link: a replaced video with waiting videos in two weeks falls back to the NEWEST week', () => {
  const rows = [sub('a', 'w1'), sub('c', 'w2', { submitted_at: '2026-12-14T01:00:00Z' }), sub('d', 'w2', { submitted_at: '2026-12-13T01:00:00Z' })];
  const t = V.resolveMarkTarget({ rows, assignments: ASSIGN, sub: 'gone' });
  assert.deepEqual([t.taskId, t.selId], ['w2', 'd']);   // newest week, its oldest waiting video
});
test('deep link: replaced and nothing unmarked at all -> the normal first week, the line without the second sentence', () => {
  const rows = [sub('z', 'w2', { mark: { diamonds: 5, note: '' } })];
  assert.deepEqual(V.resolveMarkTarget({ rows, assignments: ASSIGN, sub: 'gone' }), { taskId: 'w2', selId: null, tab: 'unmarked', notice: 'Bài này đã được nộp lại hoặc không còn.' });
  assert.equal(V.resolveMarkTarget({ rows: [], assignments: [], sub: 'gone' }).taskId, '');
});

test('classes.astro: the deep link, the back button and the unknown class are wired, and the old paths are kept', () => {
  const cls = read('src/pages/admin/classes.astro');
  assert.match(cls, /resolveMarkTarget/);
  assert.match(cls, /deepLink\.get\('sub'\)/);
  assert.match(cls, /get\('from'\) === 'inbox'/);
  assert.match(cls, /hwmFromInbox \? INBOX_T\.backLabel/);
  assert.match(cls, /location\.assign\(INBOX_PATH\); return;/);   // Escape runs closeHwm too
  assert.match(cls, /document\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape' && !\$hwm\('hwm'\)\.hidden\) closeHwm\(\); \}\)/);
  assert.match(cls, /INBOX_T\.noClass/);
  assert.match(cls, /deepLink\.get\('mark'\) === '1'/);
  assert.match(cls, /window\.addEventListener\('resize', \(\) => \{ if \(!\$hwm\('hwm'\)\.hidden\) renderHwm\(\); \}\)/);   // resize handler kept
  assert.match(cls, /chooseWeek\(String\(target \? target\.taskId : assignments\[0\]\?\.task_id \?\? ''\)\)/);   // no sub = today's chooseWeek(first week)
  assert.match(cls, /hwm\.taskId = target\.taskId; hwm\.tab = target\.tab/);   // week and tab are set BEFORE selecting
  assert.match(cls, /if \(next\) selectRow\(next\.id, true\)/);   // save-then-next untouched
  assert.equal(V.T.backLabel, 'Chờ chấm'); assert.equal(V.T.noClass, 'Không tìm thấy lớp này.'); assert.equal(V.INBOX_PATH, '/admin/osad-inbox');
});

test('pages: the list page, its reload hooks and the home card', () => {
  const page = read('src/pages/admin/osad-inbox.astro'), script = read('src/scripts/osad-inbox.ts'), home = read('src/pages/admin/index.astro');
  assert.match(page, /AdminLayout/); assert.match(page, /osad-inbox\.ts/); assert.match(page, /id="inbox-retry"/); assert.match(page, /href="\/admin\/classes"[^>]*>Về trang lớp</);
  assert.match(script, /pageshow/); assert.match(script, /persisted/); assert.match(script, /visibilitychange/);
  assert.ok(!/innerHTML|escapeHtml/.test(script), 'rows are built with DOM nodes');
  assert.match(home, /id="inbox-card"[\s\S]*href|href="\/admin\/osad-inbox"/); assert.match(home, /Mọi video bài tập chưa chấm, của tất cả các lớp\./);
  assert.ok(home.indexOf('id="inbox-card"') < home.indexOf('navCards.map'), 'the inbox card is the first card');
  const css = page;
  assert.match(css, /min-height: 64px/); assert.match(css, /\.inbox__row:focus-visible/); assert.match(css, /min-height: 44px/);
});

// ---------- round 2 ----------
test('F1: "Không tìm thấy lớp này." only when the class list loaded AND the link carries sub or from; it never replaces a load error', () => {
  const cls = read('src/pages/admin/classes.astro');
  const at = cls.indexOf("deepLink.get('mark') === '1'");
  const tail = cls.slice(at);
  assert.match(tail, /else if \(classState\.classes\.length > 0 && \(deepLink\.has\('sub'\) \|\| deepLink\.has\('from'\)\)\)/);
  assert.ok(!/class-status/.test(tail), 'the class-list status (where a load error shows) is never overwritten');
});

test('F2: leaving to the inbox asks first only when something is unsaved', () => {
  const row = { id: 'a', mark: null }, marked = { id: 'b', mark: { diamonds: 10, note: 'Giỏi' } };
  assert.equal(V.hasUnsavedMark({ row, d: null, note: '' }), false);
  assert.equal(V.hasUnsavedMark({ row, d: null, note: '  ' }), false);
  assert.equal(V.hasUnsavedMark({ row, d: null, note: 'Hay' }), true);   // typed comment
  assert.equal(V.hasUnsavedMark({ row, d: 5, note: '' }), true);          // picked number
  assert.equal(V.hasUnsavedMark({ row: marked, d: 10, note: 'Giỏi' }), false);   // shows the saved mark: nothing to lose
  assert.equal(V.hasUnsavedMark({ row: marked, d: 20, note: 'Giỏi' }), true);
  assert.equal(V.hasUnsavedMark({ row: marked, d: 10, note: 'Khác' }), true);
  assert.equal(V.hasUnsavedMark({ row: null, d: 5, note: 'x' }), false);
  assert.equal(V.T.unsaved, 'Bài này chưa lưu. Thoát luôn?');
  const cls = read('src/pages/admin/classes.astro');
  assert.match(cls, /if \(hwmFromInbox\) \{[^]*?hasUnsavedMark\([^]*?!window\.confirm\(INBOX_T\.unsaved\)\) return;[^]*?location\.assign\(INBOX_PATH\)/);
  assert.ok(cls.indexOf('hwmFromInbox) {   // leaving') < cls.indexOf("$hwm('hwm').hidden = true; document.body.style.overflow = ''; }"), 'the question sits inside the from=inbox branch only');
});

test('F3: a row without class name or title draws no dangling " · " and no empty date line', () => {
  const doc = fakeDoc(INBOX_IDS);
  const rows = [row(1, { class_name: '' }), row(2, { title: '' }), row(3, { class_name: '', title: '', submitted_at: 'bad' })];
  drawInbox(doc, { status: 'ok', total: 3, waiting: rows, loadedOnce: true }, NOW);
  const [a, b, c] = doc.nodes['inbox-list'].children.map((li) => li.children[0].children[0]);
  const sub = (x) => find(x, (n) => n.className === 'inbox__sub')[0];
  assert.equal(sub(a).textContent, 'The Little Fox 1');
  assert.equal(sub(b).textContent, 'Lớp Sao 2');
  assert.ok(!sub(c), 'no empty sub line');
  assert.equal(find(c, (n) => n.className === 'inbox__meta').length, 0, 'no empty date line');
  for (const x of [a, b, c]) assert.ok(!/(^| )· ?$|^ ?·/.test(x.textContent));
});

// ---------- round 3: unreadable kids ----------
test('unreadable: the line shows for a whole number above 0 only, also with an empty list (which then drops the "all marked" sentence)', async () => {
  const run = async (extra, waiting = [row(1)]) => {
    const L = V.createInboxLoader({ fetch: async () => answer({ ok: true, total: waiting.length, waiting, ...extra }) });
    await L.load();
    const doc = fakeDoc(INBOX_IDS); drawInbox(doc, L.state, NOW);
    return doc.nodes;
  };
  const LINE = 'Không đọc được bài của 2 em. Thầy nhắn Elon kiểm tra nhé.';
  let n = await run({ unreadable: 0 }); assert.equal(n['inbox-unreadable'].hidden, true); assert.equal(n['inbox-unreadable'].textContent, '');
  n = await run({}); assert.equal(n['inbox-unreadable'].hidden, true);                       // missing
  n = await run({ unreadable: 2 }); assert.equal(n['inbox-unreadable'].hidden, false); assert.equal(n['inbox-unreadable'].textContent, LINE);
  n = await run({ unreadable: 'x' }); assert.equal(n['inbox-unreadable'].hidden, true);
  n = await run({ unreadable: 1.5 }); assert.equal(n['inbox-unreadable'].hidden, true);
  n = await run({ unreadable: 1 }, []);
  assert.equal(n['inbox-unreadable'].textContent, 'Không đọc được bài của 1 em. Thầy nhắn Elon kiểm tra nhé.');
  assert.equal(n['inbox-empty-text'].hidden, true);   // no "Giỏi quá" while a kid could not be read
  n = await run({ unreadable: 0 }, []); assert.equal(n['inbox-empty-text'].hidden, false);
  assert.deepEqual(V.cardView({ status: 'ok', total: 0, waiting: [], unreadable: 3, loadedOnce: true }), { badge: null, text: 'Đã chấm hết' });   // home card unchanged
});
