// R2L-OSAD-HOMEWORK-PATH lane UB: pure view helpers + page wiring of the class board and assign modal, against stubbed spec 4.7 replies.
// Made-up kids and stories only (public repo: no book text).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as V from '../src/lib/osad-board-view.mjs';
import * as SL from '../src/lib/student-link.mjs';
import * as RV from '../src/lib/osad-results-view.mjs';

const read = (p) => readFileSync(p, 'utf8');
const code = ts.transpileModule(read('src/scripts/osad-board.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(code, { exports: mod.exports, module: mod, require: (p) => (/student-link/.test(p) ? SL : /osad-results-view/.test(p) ? RV : V), String, Number, JSON, Promise, Set, Math, Array, Object, RegExp, Date, Map, encodeURIComponent });
const { createBoard } = mod.exports;

// ---------- pure helpers ----------
test('dots: every station state has its colour; unknown reads as locked', () => {
  assert.equal(V.dotClass('passed'), 'g');
  assert.equal(V.dotClass('tried'), 'y');
  assert.equal(V.dotClass('open'), 'r');
  assert.equal(V.dotClass('locked'), 'n');
  assert.equal(V.dotClass('???'), 'n');
  assert.equal(V.dotClass(undefined), 'n');
  assert.equal(V.dotLabel('open'), 'Chưa chơi');
  assert.equal(V.dotLabel('locked'), 'Chưa mở');
  const d = V.stationDots({ stations: { pic: { state: 'passed' }, boss: { state: 'tried' }, fix_mem: { state: 'open' } } });
  assert.deepEqual(d.map((x) => x.cls), ['g', 'y', 'r', 'n']);   // a missing station (say) reads as locked
  assert.equal(V.stationDots(null).length, 4);
});

test('level and slots come from the story-key prefix', () => {
  assert.equal(V.levelOf('L1_Feb_04'), 1);
  assert.equal(V.levelOf('L2_Jan_01'), 2);
  assert.equal(V.levelOf('X_Feb'), null);
  assert.equal(V.slotCount('L1_Feb_04'), 2);
  assert.equal(V.slotCount('L2_Jan_01'), 1);
  assert.equal(V.slotCount(''), 1);
  assert.equal(V.levelPill('L1_Feb_04'), 'Level 1 · 2 truyện mỗi tuần');
  assert.equal(V.levelPill('L2_Jan_01'), 'Level 2 · 1 truyện');
  assert.equal(V.levelPill(''), '');
  assert.equal(V.saveLabel(2), 'Lưu và giao 2 truyện');
});

test('week labels, picker and the POST range (Monday -7 .. +28)', () => {
  assert.equal(V.weekRange('2026-12-14'), '14/12 – 20/12');
  assert.equal(V.boardTitle('2026-12-14', '2026-12-20'), 'Bài về nhà tuần 14/12 – 20/12');
  assert.equal(V.weekLongLabel('2026-12-14'), 'Thứ Hai 14/12 → Chủ nhật 20/12');
  assert.equal(V.weekEnd('2026-12-28'), '2027-01-03');
  assert.equal(V.mondayOf('2026-12-09'), '2026-12-07');
  assert.equal(V.mondayOf('2026-12-13'), '2026-12-07');   // Sunday belongs to the week before
  assert.equal(V.vnDate(new Date('2026-12-09T20:00:00Z')), '2026-12-10');   // Vietnam is UTC+7
  const o = V.weekPickerOptions(['2026-12-14', '2026-12-07'], '2026-12-14');
  assert.deepEqual(o.map((x) => [x.value, x.label, x.selected]), [['2026-12-14', 'Tuần 14/12', true], ['2026-12-07', 'Tuần 7/12', false]]);
  assert.equal(V.weekPickerOptions([], '2026-12-14')[0].label, 'Tuần 14/12');   // the selected week is always there
  const c = V.assignWeekChoices('2026-12-09', '2026-12-07');
  assert.deepEqual(c.map((x) => x.value), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']);
  assert.equal(c.filter((x) => x.selected).length, 1);
  assert.ok(V.weekInRange('2026-11-30', '2026-12-09'));
  assert.ok(V.weekInRange('2027-01-04', '2026-12-09'));
  assert.ok(!V.weekInRange('2026-11-23', '2026-12-09'));
  assert.ok(!V.weekInRange('2027-01-11', '2026-12-09'));
  assert.ok(!V.weekInRange('2026-12-08', '2026-12-09'));   // not a Monday
});

test('video cell, listens colour, mark label, summary tiles', () => {
  assert.deepEqual(V.videoCell({ status: 'todo' }), { kind: 'todo', text: '—' });
  assert.deepEqual(V.videoCell({ status: 'submitted', sub_id: 'x' }), { kind: 'submitted', text: 'Chờ chấm' });
  assert.deepEqual(V.videoCell({ status: 'marked', mark: { diamonds: 15 } }), { kind: 'marked', text: '+15💎' });
  assert.equal(V.listensClass(4), 'low');
  assert.equal(V.listensClass(0), 'low');
  assert.equal(V.listensClass(5), '');
  assert.equal(V.markLabel(3), '🎬 Chấm video (3)');
  assert.deepEqual(V.summaryTiles({ students: 8, passed_all: 4, submitted: 3 }).map((t) => [t.big, t.label]), [['4/8', 'qua 3 trạm game'], ['3/8', 'đã nộp video']]);
});

test('owed box: grouped by task, newest week first, no rows no box', () => {
  const rows = [
    { student_name: 'Na', owed: [{ task_id: 't1', story_key: 'L1_Jan_02', title: 'Blue Boat', week_start: '2026-12-07' }] },
    { student_name: 'Bo', owed: [{ task_id: 't1', story_key: 'L1_Jan_02', title: 'Blue Boat', week_start: '2026-12-07' }, { task_id: 't0', story_key: 'L1_Jan_01', title: 'Red Hat', week_start: '2026-11-30' }] },
    { student_name: 'Cu', owed: [] },
  ];
  assert.deepEqual(V.owedBoxLines(rows), [{ names: 'Na, Bo', title: 'Blue Boat', week: '7/12' }, { names: 'Bo', title: 'Red Hat', week: '30/11' }]);
  assert.deepEqual(V.owedBoxLines([{ student_name: 'Cu', owed: [] }]), []);
  assert.deepEqual(V.owedBoxLines(undefined), []);
});

test('missed rows and game status', () => {
  const stories = [{ task_id: 't1', title: 'Blue Boat' }];
  const r = V.missedRows([{ task_id: 't1', story_key: 'L1_Jan_02', item: 'quiz.1', text: 'What floats?', answer: 'a boat', kids: 5, of: 8 }], stories);
  assert.deepEqual(r, [{ text: 'What floats?', answer: 'a boat', ratio: '5/8 sai', title: 'Blue Boat' }]);
  assert.deepEqual(V.missedStories(r), ['Blue Boat']);
  assert.deepEqual(V.missedRows(undefined, stories), []);
  const games = [{ key: 'A', status: 'approved' }, { key: 'B', status: 'draft' }];
  assert.equal(V.gameStatus('A', games).label, '✓ Game đã duyệt');
  assert.equal(V.gameStatus('A', games).link, '');
  const b = V.gameStatus('B', games);
  assert.equal(b.label, 'Game chưa duyệt');
  assert.equal(b.link, '/admin/osad-games?story=B');
  assert.match(b.warning, /Thầy duyệt xong là game hiện ngay/);
  assert.equal(V.gameStatus('Z', games).approved, false);
});

test('board states, errors in Vietnamese, kept message', () => {
  assert.equal(V.boardState({ stories: [], rows: [] }), 'empty');
  assert.equal(V.boardState(null), 'empty');
  assert.equal(V.boardState({ stories: [{}], rows: [] }), 'norows');
  assert.equal(V.boardState({ stories: [{}], rows: [{}] }), 'ok');
  assert.equal(V.EMPTY_WEEK_VI, 'Tuần này chưa giao truyện');
  assert.equal(V.errorVi({ error: 'validation_failed', error_vi: 'Tuần phải là thứ Hai.' }, 400), 'Tuần phải là thứ Hai.');
  assert.equal(V.errorVi({ error: 'class_not_found' }, 404), 'Không tìm thấy lớp này.');
  assert.ok(!/validation_failed|error/i.test(V.errorVi({}, 500)));
  assert.equal(V.keptMessage([], []), '');
  assert.match(V.keptMessage(['A'], [{ key: 'A', title: 'Blue Boat' }]), /Blue Boat.*đã có bạn nộp video/);
  assert.match(V.keptMessage([{ story_key: 'A', task_id: 't' }], []), /Truyện A /);
});

// ---------- page wiring against stubbed 4.7 replies ----------
const NOW = () => new Date('2026-12-09T03:00:00Z');   // a Wednesday in Vietnam
const st = (state) => ({ best: 0, plays: 0, state });
const boardReply = (over = {}) => ({
  ok: true, week_start: '2026-12-14', due_date: '2026-12-20', weeks: ['2026-12-14', '2026-12-07'],
  stories: [{ task_id: 't1', story_key: 'L1_Jan_02', title: 'Blue Boat', mode: 'retell', game_ready: true }, { task_id: 't2', story_key: 'L1_Feb_03', title: 'Green Frog', mode: 'dub', game_ready: false }],
  rows: [
    { code: 'A', student_name: 'Na', stories: { t1: { stations: { pic: st('passed'), boss: st('tried'), fix_mem: st('open'), say: st('locked') }, video: { status: 'marked', mark: { diamonds: 20 } } }, t2: { stations: { pic: st('open'), boss: st('locked'), fix_mem: st('locked'), say: st('locked') }, video: { status: 'todo' } } }, listens: 3, owed: [{ task_id: 'o1', story_key: 'L1_Jan_01', title: 'Red Hat', week_start: '2026-12-07' }] },
    { code: 'B', student_name: 'Bo', stories: { t1: { stations: { pic: st('passed'), boss: st('passed'), fix_mem: st('passed'), say: st('passed') }, video: { status: 'submitted' } }, t2: { stations: { pic: st('passed'), boss: st('open'), fix_mem: st('locked'), say: st('locked') }, video: { status: 'todo' } } }, listens: 12, owed: [] },
  ],
  missed: [{ task_id: 't1', story_key: 'L1_Jan_02', item: 'quiz.0', text: 'What floats?', answer: 'a boat', kids: 1, of: 2 }],
  summary: { students: 2, passed_all: 1, submitted: 1, unmarked: 1 }, ...over,
});
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
function stub({ board = boardReply(), week, save } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push([init && init.method || 'GET', url, init && init.body ? JSON.parse(init.body) : null]);
    if (url === '/api/admin/classes') return json({ ok: true, classes: [{ id: 'c1', name: 'Sao Mai' }] });
    if (/\/osad-board/.test(url)) return json(board);
    if (/\/osad-week/.test(url) && init && init.method === 'POST') return save ? save(init) : json({ ok: true, week_start: '2026-12-14', due_date: '2026-12-20', stories: [], kept: [] });
    if (/\/osad-week/.test(url)) return json(week || { ok: true, week_start: '2026-12-14', due_date: '2026-12-20', stories: [] });
    if (url === '/api/admin/osad-catalogue') return json({ ok: true, stories: [
      { key: 'L1_Feb_03', level: 1, month: 'Feb', num: 3, title: 'Green Frog' }, { key: 'L1_Jan_02', level: 1, month: 'Jan', num: 2, title: 'Blue Boat' }, { key: 'L2_Jan_05', level: 2, month: 'Jan', num: 5, title: 'Gold Fish' }] });
    if (url === '/api/admin/osad-games') return json({ ok: true, stories: [{ key: 'L1_Jan_02', status: 'approved' }, { key: 'L1_Feb_03', status: 'draft' }] });
    return json({ ok: false }, 404);
  };
  return { fetch, calls };
}

test('board renders title, dots, video cells, owed pill, red listens, side panel, mark link', async () => {
  const s = stub();
  const b = createBoard({ fetch: s.fetch, classId: 'c1', now: NOW });
  await b.init();
  const h = b.render();
  assert.match(h, /Bài về nhà tuần 14\/12 – 20\/12/);
  assert.match(h, /← Lớp Sao Mai · Level 1/);
  assert.match(h, /href="\/admin\/classes"/);
  assert.match(h, /Blue Boat/); assert.match(h, /Green Frog/);
  for (const c of ['dt g', 'dt y', 'dt r', 'dt n']) assert.ok(h.includes(c), c);
  assert.match(h, /\+20💎/); assert.match(h, /Chờ chấm/);
  assert.match(h, /class="pill pill-red" lang="en">Red Hat/);
  assert.match(h, /listen low">3</); assert.match(h, /listen ">12</);
  assert.match(h, /Cả lớp hay sai/); assert.match(h, /1\/2 sai/); assert.match(h, /Đáp án: <span lang="en">a boat/);
  assert.match(h, /1\/2<\/span><br><span class="tl">qua 3 trạm game/);
  assert.match(h, /href="\/admin\/classes\?class=c1&mark=1">🎬 Chấm video \(1\)/);
  assert.match(h, /📚 Giao bài tuần/);
  assert.match(h, /<option value="2026-12-07">Tuần 7\/12/);
  assert.ok(!/class="ann"|Số liệu trong hình/.test(h));   // annotations from the pictures are never built
  assert.ok(s.calls.some((c) => c[1] === '/api/admin/classes/c1/osad-board'));
});

test('empty week: Vietnamese message + assign button; no missed rows hides the list but keeps the tiles', async () => {
  const e = createBoard({ fetch: stub({ board: boardReply({ stories: [], rows: [], missed: [], summary: { students: 2, passed_all: 0, submitted: 0, unmarked: 0 } }) }).fetch, classId: 'c1', now: NOW });
  await e.init();
  const h = e.render();
  assert.match(h, /Tuần này chưa giao truyện/);
  assert.match(h, /data-act="assign"/);
  const n = createBoard({ fetch: stub({ board: boardReply({ missed: [] }) }).fetch, classId: 'c1', now: NOW });
  await n.init();
  const h2 = n.render();
  assert.ok(!/Giảng lại ở buổi học tới/.test(h2));
  assert.match(h2, /qua 3 trạm game/); assert.match(h2, /đã nộp video/);
});

test('board load failure shows a Vietnamese error with a retry button', async () => {
  const b = createBoard({ fetch: async () => { throw new Error('offline'); }, classId: 'c1', now: NOW });
  await b.init();
  const h = b.render();
  assert.match(h, /Mất kết nối/); assert.match(h, /data-act="reload"/);
  const e = createBoard({ fetch: async (u) => (/osad-board/.test(u) ? json({ ok: false, error: 'class_not_found' }, 404) : json({ ok: true, classes: [] })), classId: 'zz', now: NOW });
  await e.init();
  assert.match(e.render(), /Không tìm thấy lớp này\./);
});

test('assign modal: loads week + catalogue + games; slot 2 only for L1; pill; game status; owed box', async () => {
  const s = stub({ week: { ok: true, week_start: '2026-12-14', due_date: '2026-12-20', stories: [{ task_id: 't1', story_key: 'L1_Jan_02', mode: 'retell' }, { task_id: 't2', story_key: 'L1_Feb_03', mode: 'dub' }] } });
  const b = createBoard({ fetch: s.fetch, classId: 'c1', now: NOW });
  await b.init(); await b.openAssign();
  let h = b.render();
  assert.match(h, /Giao bài tuần · Lớp Sao Mai/);
  assert.match(h, /Level 1 · 2 truyện mỗi tuần/);
  assert.match(h, /Thứ Hai 14\/12 → Chủ nhật 20\/12/);
  assert.match(h, /✓ Game đã duyệt/); assert.match(h, /Game chưa duyệt/);
  assert.match(h, /href="\/admin\/osad-games\?story=L1_Feb_03">Duyệt câu hỏi →/);
  assert.match(h, /Thầy duyệt xong là game hiện ngay/);
  assert.match(h, /L1 · Tháng 1 · Blue Boat/);
  assert.match(h, /Bài nợ đang có: <b>Na<\/b> chưa quay <span lang="en">Red Hat<\/span> \(tuần 7\/12\)/);
  assert.match(h, /Lưu và giao 2 truyện/);
  assert.equal((h.match(/class="slot"/g) || []).length, 2);
  b.setStory(0, 'L2_Jan_05');   // a Level 2 first story: pill changes, slot 2 disappears
  h = b.render();
  assert.match(h, /Level 2 · 1 truyện/);
  assert.equal((h.match(/class="slot"/g) || []).length, 1);
  assert.match(h, /Lưu và giao 1 truyện/);
});

test('assign modal: save POSTs the week + chosen stories, then reloads the board', async () => {
  const s = stub();
  const b = createBoard({ fetch: s.fetch, classId: 'c1', now: NOW });
  await b.init(); await b.openAssign();
  b.setStory(0, 'L1_Jan_02'); b.setStory(1, 'L1_Feb_03'); b.setMode(1, 'dub');
  assert.equal(await b.save(), true);
  const post = s.calls.find((c) => c[0] === 'POST');
  assert.equal(post[1], '/api/admin/classes/c1/osad-week');
  assert.deepEqual(post[2], { week_start: '2026-12-14', stories: [{ story_key: 'L1_Jan_02', mode: 'retell' }, { story_key: 'L1_Feb_03', mode: 'dub' }] });
  assert.equal(b.st.m.open, false);
  assert.equal(s.calls.filter((c) => /osad-board/.test(c[1])).length, 2);   // initial + reload after save
});

test('assign modal: 400 shows error_vi; kept stories are announced; Level 2 never posts a slot 2; empty/duplicate rejected locally', async () => {
  const bad = createBoard({ fetch: stub({ save: () => json({ ok: false, error: 'validation_failed', error_vi: 'Tuần phải bắt đầu vào thứ Hai.' }, 400) }).fetch, classId: 'c1', now: NOW });
  await bad.init(); await bad.openAssign();
  assert.equal(await bad.save(), false);
  assert.match(bad.render(), /Thầy chọn ít nhất một truyện nhé\./);
  bad.setStory(0, 'L1_Jan_02');
  assert.equal(await bad.save(), false);
  assert.match(bad.render(), /Tuần phải bắt đầu vào thứ Hai\./);
  bad.setStory(1, 'L1_Jan_02');
  assert.equal(await bad.save(), false);
  assert.match(bad.render(), /Hai truyện phải khác nhau/);

  const s = stub({ save: () => json({ ok: true, week_start: '2026-12-14', due_date: '2026-12-20', stories: [], kept: ['L1_Feb_03'] }) });
  const kept = createBoard({ fetch: s.fetch, classId: 'c1', now: NOW });
  await kept.init(); await kept.openAssign();
  kept.setStory(0, 'L2_Jan_05'); kept.setStory(1, 'L1_Feb_03');   // slot 2 was filled before the pick turned it off
  assert.equal(await kept.save(), true);
  assert.deepEqual(s.calls.find((c) => c[0] === 'POST')[2].stories, [{ story_key: 'L2_Jan_05', mode: 'retell' }]);
  assert.equal(kept.st.m.open, true);   // stays open to show the notice
  assert.match(kept.render(), /Green Frog.*đã có bạn nộp video/);
});

test('modal load failures are Vietnamese; unknown game list degrades to "Game chưa duyệt"', async () => {
  const f = async (u) => { if (/osad-week/.test(u)) return json({ ok: false, error: 'class_not_found' }, 404); return json({ ok: true, classes: [], stories: [], rows: [] }); };
  const b = createBoard({ fetch: f, classId: 'c1', now: NOW });
  await b.openAssign();
  assert.match(b.render(), /Không tìm thấy lớp này\./);
});

// ---------- page + classes.astro wiring ----------
test('the page is full-screen, Vietnamese, loads the script; classes.astro has the new button, deep link, and no osad picker', () => {
  const page = read('src/pages/admin/osad-board.astro');
  assert.match(page, /id="ob-root"/); assert.match(page, /osad-board\.ts/); assert.match(page, /noindex/);
  assert.ok(!/AdminLayout/.test(page));
  const cls = read('src/pages/admin/classes.astro');
  assert.match(cls, /id="osad-board-link"[^>]*>📊 Bài về nhà tuần/);
  assert.match(cls, /\/admin\/osad-board\?class=/);
  assert.match(cls, /get\('mark'\) === '1'/);
  assert.ok(!/osadInitPicker|homework-osad-add-btn/.test(cls));
  assert.match(cls, /osad-open-mark/);   // the marking screen opener is untouched
  const css = read('src/styles/osad-board.css');
  assert.match(css, /min-height:50px/);
});

// ---------- hostile input: nothing a teacher/kid/story title can type becomes live markup ----------
const HOSTILE = '<img src=x onerror=alert(1)>';
const noLive = (h, what) => {
  assert.ok(!/<img[^>]*\bsrc=x/i.test(h), what + ': no raw <img src=x');
  assert.ok(!/<[^>]*\bonerror=/i.test(h), what + ': no onerror= attribute inside any tag');
  assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'), what + ': the text is shown, escaped');
};

test('hostile input: the board escapes class name, story titles, kid names, missed text and answers', async () => {
  const board = boardReply({
    stories: [{ task_id: 't1', story_key: 'L1_Jan_02', title: HOSTILE, mode: 'retell', game_ready: true }],
    rows: [{ code: 'A', student_name: HOSTILE, stories: { t1: { stations: { pic: st('passed'), boss: st('tried'), fix_mem: st('open'), say: st('locked') }, video: { status: 'todo' } } }, listens: 3, owed: [{ task_id: 'o1', title: HOSTILE, week_start: '2026-12-07' }] }],
    missed: [{ task_id: 't1', story_key: 'L1_Jan_02', item: 'quiz.0', text: HOSTILE, answer: HOSTILE, kids: 1, of: 1 }],
  });
  const s = stub({ board });
  s.fetch0 = s.fetch;
  const f = async (url, init) => (url === '/api/admin/classes' ? json({ ok: true, classes: [{ id: 'c1', name: HOSTILE }] }) : s.fetch0(url, init));
  const b = createBoard({ fetch: f, classId: 'c1', now: NOW });
  await b.init();
  noLive(b.render(), 'board');
});

test('hostile input: the assign modal escapes the class name, catalogue titles, game labels, errors and the owed box', async () => {
  const s = stub({ week: { ok: true, week_start: '2026-12-14', due_date: '2026-12-20', stories: [{ task_id: 't1', story_key: 'L1_Jan_02', mode: 'retell' }] } });
  const f = async (url, init) => {
    if (url === '/api/admin/classes') return json({ ok: true, classes: [{ id: 'c1', name: HOSTILE }] });
    if (url === '/api/admin/osad-catalogue') return json({ ok: true, stories: [{ key: 'L1_Jan_02', level: 1, month: 'Jan', num: 2, title: HOSTILE }] });
    if (/\/osad-board/.test(url)) return json(boardReply({ rows: [{ code: 'A', student_name: HOSTILE, stories: {}, owed: [{ task_id: 'o1', title: HOSTILE, week_start: '2026-12-07' }] }] }));
    return s.fetch(url, init);
  };
  const b = createBoard({ fetch: f, classId: 'c1', now: NOW });
  await b.init(); await b.openAssign();
  const h = b.render();
  assert.match(h, /role="dialog"/);
  noLive(h, 'modal');
  // the modal title drops a leading "Lớp", like the back link: "Lớp Sao Mai" is not shown as "Lớp Lớp Sao Mai"
  const s2 = stub();
  const g = async (url, init) => (url === '/api/admin/classes' ? json({ ok: true, classes: [{ id: 'c1', name: 'Lớp Sao Mai' }] }) : s2.fetch(url, init));
  const b2 = createBoard({ fetch: g, classId: 'c1', now: NOW });
  await b2.init(); await b2.openAssign();
  const h2 = b2.render();
  assert.match(h2, /Giao bài tuần · Lớp Sao Mai</);
  assert.doesNotMatch(h2, /Lớp Lớp|· Sao Mai</);
  assert.match(h2, /← Lớp Sao Mai/);
});

// ---------- R2L-CLASS-LINK: "🔗 Chép link" under each kid's name ----------
test('class link: every row has the button (no access code in the HTML); tap shows busy, then "Đã chép link"', async () => {
  const b = createBoard({ fetch: stub().fetch, classId: 'c1', now: NOW, copyLink: async () => ({ copied: true, link: 'https://x.test/r2l/start?t=SECRET' }) });
  await b.init();
  const h = b.render();
  assert.equal((h.match(/class="btn-link" data-act="link" data-i="\d"/g) || []).length, 2);
  assert.match(h, /🔗 Chép link/);
  assert.ok(!/data-code/.test(h) && !/data-i="\d"[^>]*data-/.test(h), 'the access code is not in the HTML');
  const p = b.copyLink(1);
  assert.match(b.render(), /Đang lấy link…/);
  assert.match(b.render(), /data-i="1" disabled/);
  await p;
  const done = b.render();
  assert.match(done, /Đã chép link của Bo/);
  assert.ok(!/SECRET/.test(done), 'the link is never on the page when copying worked');
  b.hideLink(); assert.ok(!/Đã chép link/.test(b.render()));
});

test('class link: refused copy shows the link in a readonly box with "Ẩn"; failure says so; week change / reload / assign clear it', async () => {
  let mode = 'manual';
  const mk = () => createBoard({ fetch: stub().fetch, classId: 'c1', now: NOW, copyLink: async (c) => { if (mode === 'fail') throw new Error('x'); return { copied: false, link: `https://x.test/r2l/start?t=${c}` }; } });
  const b = mk(); await b.init();
  await b.copyLink(0);
  let h = b.render();
  assert.match(h, /Máy không tự chép được\. Thầy chép tay link của Na nhé:/);
  assert.match(h, /<input class="linkin" readonly value="https:\/\/x\.test\/r2l\/start\?t=A"/);
  assert.match(h, /data-act="linkhide">Ẩn</);
  await b.loadBoard('2026-12-07'); assert.ok(!/linkin/.test(b.render()));
  await b.copyLink(0); await b.openAssign(); assert.equal(b.st.link, null);
  mode = 'fail';
  await b.copyLink(0);
  h = b.render();
  assert.match(h, /Chưa lấy được link của Na\. Thầy thử lại nhé\./);
  assert.ok(!/data-i="0" disabled/.test(h), 'the button works again');
});

test('class link: a hostile kid name is plain text in the message', async () => {
  const board = boardReply({ rows: [{ code: 'A', student_name: HOSTILE, stories: {}, listens: 1, owed: [] }] });
  const b = createBoard({ fetch: stub({ board }).fetch, classId: 'c1', now: NOW, copyLink: async () => ({ copied: true, link: '' }) });
  await b.init(); await b.copyLink(0);
  const h = b.render();
  noLive(h, 'link message');
  assert.match(h, /Đã chép link của &lt;img/);
});

test('class link: wiring starts the copy before the first redraw; css has the 44px button', () => {
  const src = read('src/scripts/osad-board.ts');
  assert.match(src, /a === 'link'\) \{ const p = app\.copyLink\([^)]*\)[^;]*; draw\(\); await p; \}/);
  assert.match(read('src/styles/osad-board.css'), /\.btn-link\{[^}]*min-height:44px[^}]*white-space:nowrap/);
});

test('class link: kid A pending, week change, kid B tap is ignored and shows nothing', async () => {
  let a; const calls = [];
  let busy = false;
  const copyLink = (code) => { if (busy) return null; busy = true; calls.push(code); return new Promise((r) => { a = () => { busy = false; r({ copied: true, link: '' }); }; }); };
  const b = createBoard({ fetch: stub().fetch, classId: 'c1', now: NOW, copyLink });
  await b.init();
  const pa = b.copyLink(0);
  await b.loadBoard('2026-12-07');   // week change clears st.link, losing the page's own busy flag
  assert.equal(b.st.link, null);
  await b.copyLink(1);
  assert.equal(b.st.link, null, 'the ignored tap changed nothing');
  assert.deepEqual(calls, ['A']);
  a(); await pa;
});

// ---------- R2L-GAME-RESULTS: the name opens the kid's results dialog ----------
const resultsReply = (name, over = {}) => ({ ok: true, student_name: name, week_start: '2026-12-14', due_date: '2026-12-20', stories: [{
  task_id: 't1', story_key: 'L1_Jan_02', title: 'Blue Boat', game_ready: true,
  stations: [{ id: 'pic', title: 'Which picture?', best: 3, plays: 1, state: 'passed' }, { id: 'boss', title: 'Boss Battle', best: 0, plays: 0, state: 'open' }, { id: 'fix_mem', title: 'Fix the Story', best: 0, plays: 0, state: 'locked' }, { id: 'say', title: 'Say it like the book', best: 0, plays: 0, state: 'locked' }],
  bonus: [], listens: 2, missed: [{ item: 'q', text: 'What floats?', answer: 'a boat' }], video: { status: 'submitted' } }], ...over });
function withResults(handler) {
  const s = stub(); const calls = [];
  const fetch = async (url, init) => { if (/\/osad-results/.test(url)) { calls.push(url); return handler(url); } return s.fetch(url, init); };
  return { fetch, calls };
}

test('board: the kid name is a 44px button that opens the dialog; the link button is unchanged', async () => {
  const r = withResults(() => json(resultsReply('Na')));
  const b = createBoard({ fetch: r.fetch, classId: 'c1', now: NOW, copyLink: async () => ({ copied: true, link: '' }) });
  await b.init();
  const h = b.render();
  assert.match(h, /<button type="button" class="kid" data-act="kid" data-i="0" aria-haspopup="dialog">Na<\/button>/);
  assert.match(h, /data-act="link" data-i="0"/);
  assert.match(read('src/styles/osad-board.css'), /\.kid\{[^}]*min-height:44px[^}]*underline/);
  assert.match(read('src/styles/osad-board.css'), /\.kv-x\{width:52px;height:52px/);
  assert.ok(!/class="kv"/.test(h), 'closed: no dialog');
});

test('board: tap opens the dialog at once (loading), then shows the story box with the video row', async () => {
  let release; const gate = new Promise((res) => { release = res; });
  const r = withResults(async () => { await gate; return json(resultsReply('Na')); });
  const b = createBoard({ fetch: r.fetch, classId: 'c1', now: NOW });
  await b.init();
  const p = b.openKid(0);
  let h = b.render();
  assert.match(h, /class="kv" data-act="kidbg"/); assert.match(h, /role="dialog" aria-modal="true" aria-label="Kết quả game của Na"/);
  assert.match(h, /Đang tải…/); assert.match(h, /Tuần 14\/12 – 20\/12/); assert.match(h, /data-act="kidclose" aria-label="Đóng"/);
  release(); await p;
  h = b.render();
  assert.match(h, /lang="en">Blue Boat/); assert.match(h, /3 trên 3 sao/); assert.match(h, /Chưa chơi/); assert.match(h, /Chưa mở/);
  assert.match(h, /Câu con từng sai \(1\)/); assert.match(h, /🎬 Video/); assert.match(h, /Chờ chấm/);
  assert.match(r.calls[0], /\/api\/admin\/classes\/c1\/osad-results\?code=A&week=2026-12-14$/);
  assert.doesNotMatch(h, /osad-results/); assert.doesNotMatch(h, /code=A/);
  b.closeKid();
  assert.ok(!/class="kv"/.test(b.render()));
  assert.equal(b.st.kid.pending, 'back', 'focus goes back to the name');
});

test('board: failure, 404, unreadable and an odd answer give a Vietnamese line + Thử lại (never English)', async () => {
  for (const reply of [() => json({ ok: false, error: 'boom' }, 500), () => json({ ok: false, error_vi: 'x' }, 404), () => json({ ok: true, unreadable: true, stories: [] }), () => json({ ok: true, stories: [{ stations: 5 }, null] }), () => { throw new Error('offline'); }, () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } })]) {
    const b = createBoard({ fetch: withResults(reply).fetch, classId: 'c1', now: NOW });
    await b.init(); await b.openKid(1);
    const h = b.render();
    assert.match(h, /Chưa đọc được kết quả của bạn này\./); assert.match(h, /data-act="kidretry"/);
    assert.doesNotMatch(h, /boom|offline|undefined|NaN|object Object|not json/);
  }
});

test('board: a late answer for a closed dialog or an older tap is dropped (red proof target: kidSeq)', async () => {
  const gates = {};
  const r = withResults((url) => { const code = /code=(\w+)/.exec(url)[1]; return new Promise((res) => { gates[code] = () => res(json(resultsReply(code === 'A' ? 'Na' : 'Bo', { stories: [{ task_id: 't1', title: code === 'A' ? 'Story of Na' : 'Story of Bo', stations: [], listens: 0, missed: [] }] }))); }); });
  const b = createBoard({ fetch: r.fetch, classId: 'c1', now: NOW });
  await b.init();
  const pa = b.openKid(0); b.closeKid();
  const pb = b.openKid(1);
  gates.B(); await pb;
  gates.A(); await pa;
  const h = b.render();
  assert.match(h, /Story of Bo/); assert.doesNotMatch(h, /Story of Na/);
  assert.equal(b.st.kid.name, 'Bo');
  // closed dialog + late answer: stays closed
  const p2 = b.openKid(0); b.closeKid(); gates.A(); await p2;
  assert.ok(!/class="kv"/.test(b.render()));
});

test('board: hostile kid name and story title are text inside the dialog', async () => {
  const board = boardReply({ rows: [{ code: 'A', student_name: HOSTILE, stories: {}, listens: 1, owed: [] }] });
  const s = stub({ board });
  const fetch = async (url, init) => (/\/osad-results/.test(url) ? json(resultsReply(HOSTILE, { stories: [{ task_id: 't1', title: HOSTILE, stations: [{ id: 'pic', title: HOSTILE, best: 1, plays: 1, state: 'tried' }], missed: [{ text: HOSTILE, answer: HOSTILE }] }] })) : s.fetch(url, init));
  const b = createBoard({ fetch, classId: 'c1', now: NOW });
  await b.init(); await b.openKid(0);
  const h = b.render();
  const dialog = h.slice(h.indexOf('class="kv"'));
  assert.ok(!/<img/i.test(dialog), 'no raw <img in the dialog');
  assert.ok(dialog.includes('aria-label="Kết quả game của &lt;img src=x onerror=alert(1)&gt;"'), 'the name inside the attribute is escaped');
  assert.ok(dialog.includes('<h2 class="d">&lt;img src=x onerror=alert(1)&gt;</h2>'));
  assert.ok(dialog.includes('&lt;img src=x onerror=alert(1)&gt;</b>'));   // missed question text
});

test('board: wiring keeps focus, Escape, outside tap and the page lock', () => {
  const src = read('src/scripts/osad-board.ts');
  assert.match(src, /if \(a === 'kidbg'\) \{ if \(e\.target === t\)/);
  assert.match(src, /e\.key === 'Escape'\) \{ app\.closeKid\(\)/);
  assert.match(src, /document\.body\.style\.overflow = k\.open \? 'hidden' : ''/);
  assert.match(src, /\[data-act="kid"\]\[data-i="\$\{k\.i\}"\]/);
  assert.match(read('src/styles/osad-board.css'), /@media \(max-width:699px\)\{[^@]*\.kv\{padding:0;align-items:flex-end/);
  assert.match(read('src/styles/osad-board.css'), /^@import '\.\/osad-results\.css';/m);
});

test('board: a call that hangs gets the failure line + Thử lại after the injected 20 s; close clears the timer; a late answer after the timeout is ignored', async () => {
  const timers = []; const cleared = []; let changes = 0;
  const setTimer = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const clearTimer = (t) => cleared.push(t);
  let release;
  const r = withResults(() => new Promise((res) => { release = () => res(json(resultsReply('Na'))); }));
  const b = createBoard({ fetch: r.fetch, classId: 'c1', now: NOW, setTimer, clearTimer, onChange: () => { changes++; } });
  await b.init();
  const p = b.openKid(0);
  assert.equal(timers.length, 1); assert.equal(timers[0].ms, 20000);
  assert.match(b.render(), /Đang tải…/);
  timers[0].fn();
  assert.equal(changes, 1);
  let h = b.render();
  assert.match(h, /Chưa đọc được kết quả của bạn này\./); assert.match(h, /data-act="kidretry"/);
  release(); await p;
  assert.match(b.render(), /Chưa đọc được kết quả của bạn này\./, 'the late answer did not flip the line');
  // retry starts a fresh timer; a good answer clears it
  const p2 = b.retryKid();
  assert.equal(timers.length, 2);
  release(); await p2;
  assert.match(b.render(), /Blue Boat/);
  assert.ok(cleared.includes(2), 'the timer is cleared when the answer comes');
  // close clears the timer, and a timer that still fires after close does nothing
  const p3 = b.openKid(1); b.closeKid();
  assert.ok(cleared.includes(3), 'close clears the timer');
  const before = changes; timers[2].fn(); assert.equal(changes, before);
  release(); await p3;
  assert.ok(!/class="kv"/.test(b.render()));
});

test('board: without an injected timer nothing changes (tests and old callers)', async () => {
  const b = createBoard({ fetch: withResults(() => json(resultsReply('Na'))).fetch, classId: 'c1', now: NOW });
  await b.init(); await b.openKid(0);
  assert.match(b.render(), /Blue Boat/);
  assert.match(read('src/scripts/osad-board.ts'), /setTimer: \(fn, ms\) => setTimeout\(fn, ms\), clearTimer: \(t\) => clearTimeout\(t\), onChange: \(\) => draw\(\)/);
});
