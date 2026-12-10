// R2L-HOMEWORK-V2-R1 lane U: pure view helpers, library defaults, and the "no +20" grep. Hand-rolled DOM mocks (AGENTS.md section 7), no jsdom.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  LOG_RETRY_VI, MARK_SEEN_KEY, celebrationDue, celebrationSeen, logRows, logSummary, markingQueue, nextUnmarked,
  noteProblem, openCelebration, parseDiamonds, shortDate, submittedLabel, weekCardState, weekOptions,
} from '../src/lib/r2l-homework-v2-view.mjs';

const memoryStore = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }; };
const throwingStore = () => ({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
const marked = (diamonds, note, at = '2026-12-06T10:00:00Z') => ({ status: 'marked', sub_id: 's1', mark: { diamonds, note, marked_at: at } });

test('AC8: the celebration shows once per sub_id + marked_at, and again after a changed mark', () => {
  const store = memoryStore(), session = new Set();
  const hw = marked(15, 'Giỏi lắm!');
  assert.equal(celebrationDue(hw, store, session), true);
  celebrationSeen(hw, store, session);
  assert.equal(celebrationDue(hw, store, new Set()), false, 'a new page load still remembers via localStorage');
  assert.ok(store.raw.has(MARK_SEEN_KEY));
  assert.equal(celebrationDue(marked(20, 'Giỏi lắm!', '2026-12-07T08:00:00Z'), store, new Set()), true, 'a changed mark (new marked_at) shows again');
  assert.equal(celebrationDue({ status: 'submitted', sub_id: 's1' }, store, new Set()), false, 'not marked: no celebration');
  assert.equal(celebrationDue({ status: 'marked', mark: { diamonds: 5 } }, store, new Set()), false, 'no sub_id: nothing to key on');
});

test('AC8: when localStorage throws, the celebration shows at most once per page load and never throws', () => {
  const store = throwingStore(), session = new Set(), hw = marked(10, '');
  assert.equal(celebrationDue(hw, store, session), true);
  assert.doesNotThrow(() => celebrationSeen(hw, store, session));
  assert.equal(celebrationDue(hw, store, session), false);
  assert.equal(celebrationDue(hw, null, new Set()), true, 'no storage object at all still shows');
  const corrupt = memoryStore(); corrupt.setItem(MARK_SEEN_KEY, '{not json');
  assert.equal(celebrationDue(hw, corrupt, new Set()), true, 'corrupt value is treated as storage failure');
});

test('AC8: the close button always works, including when localStorage throws (hand-rolled DOM)', () => {
  const listeners = {};
  const doc = { addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: t => { delete listeners[t]; } };
  for (const store of [memoryStore(), throwingStore(), null]) {
    const box = { hidden: true }, closeBtn = {}, session = new Set(), hw = marked(15, 'ok');
    openCelebration({ box, closeBtn, doc, hw, store, session });
    assert.equal(box.hidden, false);
    assert.equal(typeof closeBtn.onclick, 'function');
    closeBtn.onclick();
    assert.equal(box.hidden, true, 'closed');
    assert.equal(session.has('s1|2026-12-06T10:00:00Z'), true);
    assert.equal(listeners.keydown, undefined, 'Escape listener removed');
  }
  const box = { hidden: true }; openCelebration({ box, closeBtn: {}, doc, hw: marked(5, ''), store: throwingStore(), session: new Set() });
  listeners.keydown({ key: 'Escape' });
  assert.equal(box.hidden, true, 'Escape closes too');
});

test('log rows: newest first order is kept, missed is a circle with no shaming copy, current week is not repeated', () => {
  const weeks = [
    { task_id: 't4', title: 'The Sky Is Blue!', status: 'submitted', assigned_at: '2026-11-30T20:00:00Z', mode: 'retell' },
    { task_id: 't3', title: 'Brave Little Fish', status: 'marked', mode: 'dub', assigned_at: '2026-11-23T01:00:00Z', mark: { diamonds: 20, note: ' Giỏi lắm! ' }, sub_id: 'x' },
    { task_id: 't2', title: 'Lost Puppy', status: 'missed', assigned_at: '2026-11-16T01:00:00Z' },
  ];
  const rows = logRows(weeks, 't4');
  assert.deepEqual(rows.map(r => r.taskId), ['t3', 't2']);
  assert.equal(rows[0].diamonds, 20); assert.equal(rows[0].note, 'Giỏi lắm!'); assert.equal(rows[0].pill, '✓ Đã nộp · Lồng tiếng'); assert.equal(rows[0].date, '23/11');
  assert.equal(rows[1].status, 'missed'); assert.match(rows[1].pill, /^⭕ /); assert.equal(rows[1].diamonds, null);
  assert.doesNotMatch(JSON.stringify(rows[1]), /lười|quên|trễ|muộn|tệ|kém/i);
  assert.equal(logRows(weeks, '').length, 3, 'with no current task all weeks are rows');
  assert.equal(logRows(undefined, 't').length, 0);
  const sum = logSummary(weeks, { weeks: 3, submitted: 2, marked: 1, diamonds: 20 });
  assert.deepEqual(sum, { weeks: 3, submitted: 2, diamonds: 20 });
  assert.equal(logSummary(weeks, undefined).diamonds, 20, 'without server totals the weeks are summed');
});

test('log failure: the retry line is Vietnamese; the page wires it (source)', () => {
  assert.match(LOG_RETRY_VI, /Thử lại/);
  assert.doesNotMatch(LOG_RETRY_VI, /error|failed|try again/i);
  const astro = fs.readFileSync('src/pages/read2lead/homework.astro', 'utf8');
  assert.match(astro, /id="hw-log-error"[^>]*role="alert"[^>]*hidden/);
  assert.match(astro, /Chưa mở được các tuần trước\. Con bấm "Thử lại" nhé\./);
  const ts = fs.readFileSync('src/scripts/read2lead-homework.ts', 'utf8');
  assert.match(ts, /\/api\/read2lead-homework-log\?code=/);
  assert.match(ts, /if \(!data\) \{[^}]*box\.hidden = false/, 'a failed or malformed answer shows the retry box');
  assert.match(ts, /homeworkUploadUrl\(\{ code, taskId: task\.task_id, replace: replacing \}\)/); // VID-1: replace rides in the query (replace=1)
  assert.match(ts, /already_marked/);
});

test('marking: next unmarked order (oldest unmarked first, then wraps, null when done)', () => {
  const students = [{ code: 'A', student_name: 'An' }, { code: 'B', student_name: 'Bảo' }, { code: 'C', student_name: 'Chi' }, { code: 'D', student_name: 'Dũng' }, { code: 'E', student_name: 'Lan' }];
  const rows = [
    { id: 's3', code: 'C', task_id: 't1', submitted_at: '2026-12-07T01:00:00Z', mark: { diamonds: 20, note: '' } },
    { id: 's2', code: 'B', task_id: 't1', submitted_at: '2026-12-07T09:00:00Z', mark: null },
    { id: 's1', code: 'A', task_id: 't1', submitted_at: '2026-12-06T12:00:00Z' },
    { id: 's9', code: 'E', task_id: 'other', submitted_at: '2026-12-01T12:00:00Z' },
  ];
  const q = markingQueue({ submissions: rows, students, taskId: 't1' });
  assert.deepEqual(q.unmarked.map(r => r.id), ['s1', 's2'], 'oldest first');
  assert.deepEqual(q.marked.map(r => r.id), ['s3']);
  assert.deepEqual(q.notSubmitted.map(s => s.code), ['D', 'E'], 'chưa nộp for this week only (E submitted another week)');
  const given = markingQueue({ submissions: rows, students, taskId: 't1', codes: ['a', 'B', 'D'] });
  assert.deepEqual(given.notSubmitted.map(s => s.code), ['D'], 'chưa nộp lists only codes given THIS week (a kid who joined later is not shamed)');
  assert.deepEqual(markingQueue({ submissions: [], students, taskId: 't1', codes: [] }).notSubmitted, []);
  assert.equal(nextUnmarked(q.unmarked, 's1').id, 's2');
  assert.equal(nextUnmarked(q.unmarked, 's2').id, 's1', 'last one wraps to the first still-unmarked');
  assert.equal(nextUnmarked([{ id: 's1' }], 's1'), null, 'nothing left');
  assert.equal(nextUnmarked([], 'x'), null);
  assert.equal(nextUnmarked([{ id: 'a', mark: { diamonds: 1 } }, { id: 'b' }], 'zzz').id, 'b', 'marked rows are skipped');
});

test('marking: diamonds are a whole number 0..100, the note at most 200', () => {
  for (const ok of ['0', '5', '30', '100', ' 15 ']) assert.notEqual(parseDiamonds(ok), null, ok);
  for (const bad of ['', '-1', '101', '2.5', '1e1', 'abc', '1000', '٣']) assert.equal(parseDiamonds(bad), null, bad);
  assert.equal(noteProblem('x'.repeat(200)), ''); assert.match(noteProblem('x'.repeat(201)), /200/);
});

test('dates and week options use Vietnam time', () => {
  assert.equal(shortDate('2026-11-30T20:00:00Z'), '1/12');
  assert.equal(shortDate('nope'), '');
  assert.equal(submittedLabel('2026-12-06T12:42:00Z'), 'Chủ nhật 6/12, 19:42');
  const opts = weekOptions([{ task_id: 't1', story_key: 'k', mode: 'retell', assigned_at: '2026-11-30T20:00:00Z', due_date: '2026-12-07' }], () => 'The Sky Is Blue!');
  assert.deepEqual(opts[0], { taskId: 't1', date: '1/12', title: 'The Sky Is Blue!', mode: 'Kể lại', due: 'Thứ Hai' });
  assert.equal(weekCardState(null), 'none'); assert.equal(weekCardState({ status: 'marked' }), 'marked'); assert.equal(weekCardState({ status: 'submitted' }), 'submitted'); assert.equal(weekCardState({ status: 'todo' }), 'todo');
});

// ---- AC9: library defaults. The standalone Worker asset cannot be imported, so the pure block between the markers is evaluated. ----
const libSrc = fs.readFileSync('src/scripts/read2lead-book-library.mjs', 'utf8');
const pure = libSrc.slice(libSrc.indexOf('/*pure:start*/'), libSrc.indexOf('/*pure:end*/'));
const { pickStartBook, bookChips } = new Function(pure + '\nreturn {pickStartBook,bookChips};')();
const books = [
  { id: 'c2-b01', collection: 2, month: 1 }, { id: 'c1-b02', collection: 1, month: 2 }, { id: 'c1-b01', collection: 1, month: 1 }, { id: 'c1-b03', collection: 1, month: 3 },
];

test('AC9: first visit opens Bộ 1 · Quyển 1; a returning visit opens the last book; a stale id falls back', () => {
  assert.equal(pickStartBook(books, '').id, 'c1-b01');
  assert.equal(pickStartBook(books, null).id, 'c1-b01');
  assert.equal(pickStartBook(books, 'c2-b01').id, 'c2-b01');
  assert.equal(pickStartBook(books, 'gone').id, 'c1-b01', 'a stored id that no longer exists is ignored');
  assert.equal(pickStartBook([{ id: 'x', collection: 3, month: 4 }], '').id, 'x', 'no Bộ 1 · Quyển 1: first book');
  assert.equal(pickStartBook([], ''), null);
});

test('AC9: chips: the Bộ row, then that Bộ\'s Quyển row; switching book switches the pressed chip', () => {
  let c = bookChips(books, 'c1-b01', false);
  assert.deepEqual(c.sets.map(x => [x.text, x.on]), [['Bộ 1', true], ['Bộ 2', false]]);
  assert.deepEqual(c.books.map(x => [x.text, x.on]), [['Quyển 1', true], ['Quyển 2', false], ['Quyển 3', false]]);
  c = bookChips(books, 'c1-b03', false);
  assert.deepEqual(c.books.map(x => x.on), [false, false, true]);
  c = bookChips(books, 'c2-b01', false);
  assert.deepEqual(c.sets.map(x => x.on), [false, true]); assert.deepEqual(c.books.map(x => x.text), ['Quyển 1']);
  c = bookChips(books, 'c1-b01', true);
  assert.equal([...c.sets, ...c.books].some(x => x.on), false, 'while searching no book chip is pressed');
});

test('AC9: the library page reads and writes localStorage only inside try/catch and keeps the finish rules', () => {
  assert.match(libSrc, /function rememberBook\(id\)\{try\{localStorage\.setItem/);
  assert.match(libSrc, /function storedBook\(\)\{try\{return localStorage\.getItem/);
  assert.match(libSrc, /Con nghe xong rồi!/);
  assert.match(libSrc, /\/api\/read2lead-library-complete/);
});

test('AC1 (UI half): no "+20 kim cương" anywhere in src/', () => {
  const hits = [];
  const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, entry.name); if (entry.isDirectory()) walk(p); else if (/\.(astro|ts|mjs|js|html|css)$/.test(entry.name) && /\+\s?20\s*(kim|💎)/i.test(fs.readFileSync(p, 'utf8'))) hits.push(p); } };
  walk('src');
  assert.deepEqual(hits, []);
  assert.equal(/diamonds_awarded|hw-reward/.test(fs.readFileSync('src/scripts/read2lead-homework.ts', 'utf8')), false, 'the kid page no longer paints a reward');
  assert.match(fs.readFileSync('src/components/Read2LeadChildHome.astro', 'utf8'), /Bài về nhà tuần này/, 'the Homework mode card replaced the R1 card (R2L-OSAD-HOMEWORK-PATH)');
});

test('the celebration uses the homepage photo and one close button; the home reads homework_week.latest_mark', () => {
  const home = fs.readFileSync('src/components/Read2LeadChildHome.astro', 'utf8');
  assert.match(home, /src="\/images\/felix\.jpg"/);
  assert.match(home, /Thầy Felix đã chấm bài!/);
  assert.equal((home.match(/id="hwc-close"/g) || []).length, 1);
  const ts = fs.readFileSync('src/scripts/read2lead-child-home.ts', 'utf8');
  assert.match(ts, /homeworkWeek\?\.latest_mark/);
  assert.doesNotMatch(ts, /homework_today/, 'homework_today is gone: the card reads progress.homework_week');
});

test('Addendum R1-a UI duties: notes/titles as text only, Save locked while a grade is in flight', () => {
  const parent = fs.readFileSync('src/pages/ho-so/ho-so-parent-view.ts', 'utf8');
  const block = parent.slice(parent.indexOf('function paintHomework'), parent.indexOf('function attachPortfolioInteractions'));
  assert.ok(block.length > 500);
  assert.equal(/innerHTML\s*=\s*(?!['"<])\S/.test(block), false, 'no dynamic innerHTML in the parent homework card');
  const kid = fs.readFileSync('src/scripts/read2lead-homework.ts', 'utf8');
  assert.equal(/\.innerHTML\s*=\s*(?!['"<]|GEM;)\S/.test(kid.slice(kid.indexOf('async function loadLog'))), false, 'kid log rows: textContent only');
  const admin = fs.readFileSync('src/pages/admin/classes.astro', 'utf8');
  assert.match(admin, /if \(!row \|\| !klass \|\| hwm\.d === null \|\| hwm\.saving\) return;/);
  assert.match(admin, /save\.disabled = hwm\.d === null \|\| hwm\.saving/);
});

test('wallet chip: shows the balance, and hides (no "0", no gap) when the value is missing', async () => {
  const { walletText } = await import('../src/lib/r2l-homework-v2-view.mjs');
  assert.equal(walletText(355), '355'); assert.equal(walletText('42'), '42'); assert.equal(walletText(0), '0', 'a real zero balance is shown');
  for (const missing of [undefined, null, '', 'abc', -3, NaN, true]) assert.equal(walletText(missing), '', String(missing));
  const astro = fs.readFileSync('src/pages/read2lead/homework.astro', 'utf8');
  assert.match(astro, /id="hw-wallet"[^>]*\bhidden\b/, 'hidden until a number arrives');
  const ts = fs.readFileSync('src/scripts/read2lead-homework.ts', 'utf8');
  assert.match(ts, /el\('hw-wallet'\)\.hidden = !balance/);
  assert.match(ts, /read2lead_state\?\.diamonds/);
});

// ---- Real path: the parent view's renderParentView -> renderAll must still wire the weekly-task checkboxes (a trailing
// comment once swallowed the attachTaskInteractions call and nothing noticed). Transpiled + run in a vm with a hand-rolled DOM. ----
import vm from 'node:vm';
import ts from 'typescript';
import * as xmasHome from '../src/lib/r2l-xmas-home.mjs';
import * as v2 from '../src/lib/r2l-homework-v2-view.mjs';

async function runParentView(logPayload) {
  const js = ts.transpileModule(fs.readFileSync('src/pages/ho-so/ho-so-parent-view.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  class FakeHTMLElement {}
  const mk = () => { const n = Object.assign(new FakeHTMLElement(), { innerHTML: '', hidden: false, children: [], events: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener(k, f) { this.events[k] = f; }, querySelectorAll() { return []; }, replaceChildren(...c) { this.children = c; }, insertAdjacentElement(_w, el) { this.after = el; return el; }, setAttribute() {}, append() {} }); return n; };
  const hosts = Object.fromEntries(['session', 'header', 'stats', 'charts', 'stories', 'tasks', 'portfolio', 'minny'].map(k => [k, mk()]));
  const checkbox = mk(); const label = { dataset: { taskId: 'current_pack' }, querySelector: () => mk() }; checkbox.closest = () => label; checkbox.checked = true;
  hosts.tasks.querySelectorAll = sel => (sel === '.ho-so-task input' ? [checkbox] : []);
  const idMap = { '#ho-so-parent-session': hosts.session, '#ho-so-parent-header': hosts.header, '#ho-so-parent-stats': hosts.stats, '#ho-so-parent-charts': hosts.charts, '#ho-so-parent-stories': hosts.stories, '#ho-so-parent-tasks': hosts.tasks, '#ho-so-parent-portfolio': hosts.portfolio, '#ho-so-parent-minny': hosts.minny };
  const calls = [];
  const fetchStub = async (url, init) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.includes('/api/read2lead-homework-log')) return Response.json(logPayload, { status: logPayload.ok ? 200 : 502 });
    if (u.includes('/api/parent/portfolio')) return Response.json({ ok: true, items: [] });
    if (u.includes('/api/parent/weekly-tasks')) return Response.json(init && init.method === 'POST' ? { ok: true } : { completed_task_ids: [] });
    return Response.json({ ok: false }, { status: 404 });
  };
  const doc = { getElementById: () => null, createElement: () => mk(), querySelector: () => null };
  const hoSo = { escapeHtml: v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), firstName: s => String(s || '').trim().split(/\s+/)[0] || 'bé', qs: sel => idMap[sel] || null };
  const mod = { exports: {} };
  const context = { HTMLElement: FakeHTMLElement, Element: FakeHTMLElement, module: mod, exports: mod.exports, document: doc, window: { location: { hash: '' } }, fetch: fetchStub, URLSearchParams, encodeURIComponent, Intl, Promise, Set, Math, Number, String, Object, Array, JSON, Date, console, requestAnimationFrame() {},
    require: p => { if (p.includes('r2l-xmas-home')) return xmasHome; if (p.includes('r2l-homework-v2-view')) return v2; if (p.endsWith('/ho-so')) return hoSo; if (p.includes('gift-goal-card')) return { renderGiftGoalCard: () => '' }; throw Error('unexpected require ' + p); } };
  vm.runInNewContext(js, context);
  const data = { ok: true, progress: { student_name: 'Minh An', current_pack: null }, read2lead_state: { student_name: 'Minh An', access_code: 'R2L-TEST' }, weekly_growth: {} };
  await mod.exports.renderParentView({}, data, 'R2L-TEST');
  return { hosts, checkbox, calls };
}

test('real path: renderParentView wires the weekly-task checkboxes (change -> POST /api/parent/weekly-tasks)', async () => {
  const { checkbox, calls, hosts } = await runParentView({ ok: true, weeks: [], totals: {} });
  assert.equal(typeof checkbox.events.change, 'function', 'attachTaskInteractions ran: the checkbox has a change handler');
  const before = calls.length;
  checkbox.events.change();
  await new Promise(r => setImmediate(r));
  const post = calls.slice(before).find(c => c.url.includes('/api/parent/weekly-tasks'));
  assert.ok(post && post.init.method === 'POST', 'a change posts the weekly task');
  assert.deepEqual(JSON.parse(post.init.body), { code: 'R2L-TEST', task_id: 'current_pack', completed: true });
  assert.equal(hosts.portfolio.events.click, undefined);
});

test('real path: the homework card is painted into its own host and hidden when no homework was ever assigned', async () => {
  const empty = await runParentView({ ok: true, weeks: [], totals: {} });
  assert.equal(empty.hosts.portfolio.after.hidden, true);
  const some = await runParentView({ ok: true, weeks: [{ task_id: 't1', title: 'The Sky', mode: 'retell', assigned_at: '2026-11-30T20:00:00Z', status: 'submitted' }], totals: { weeks: 1, diamonds: 0 } });
  assert.equal(some.hosts.portfolio.after.hidden, false);
  assert.ok(some.hosts.portfolio.after.children.length >= 3, 'head, this week and the summary were appended as nodes');
  const failed = await runParentView({ ok: false, error: 'log_unavailable' });
  assert.equal(failed.hosts.portfolio.after.hidden, false, 'a failed log shows the Vietnamese retry line, not nothing');
});

test('admin: Save validates the note BEFORE locking, and an unusable "Số khác" shows a Vietnamese hint', () => {
  const admin = fs.readFileSync('src/pages/admin/classes.astro', 'utf8');
  const body = admin.slice(admin.indexOf('async function saveMark'));
  assert.ok(body.indexOf('noteProblem(note)') < body.indexOf('hwm.saving = true'), 'validation first, lock second');
  assert.match(admin, /id="hwm-other-hint"[^>]*role="alert"[^>]*hidden>Từ 0 đến 100 kim cương</);
  assert.match(admin, /'hwm-other-hint'\)\.hidden = hwm\.d !== null \|\| text\.trim\(\) === ''/);
  for (const bad of ['101', 'abc', '-1', '2.5']) assert.equal(v2.parseDiamonds(bad), null, bad);
});
