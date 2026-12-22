// R2L-OSAD-GAMES lane U, AC7 + static checks for the Live page. Hand-rolled mocks, no jsdom (AGENTS.md section 7).
// The Live page itself is driven in real Chrome by scripts/osad/live-e2e.mjs (AC6), not here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const src = p => readFileSync(p, 'utf8');
const code = ts.transpileModule(src('src/scripts/osad-games-admin.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(code, { exports: mod.exports, module: mod, String, Number, JSON, Promise, Set, Math, Array, Object, RegExp, encodeURIComponent, URLSearchParams });
const { createAdmin, MIN_QUIZ, storyToOpen, storyLevelFromSearch } = mod.exports;

// ---- made-up pack (public repo: no book text) ----
const sentences = ['Pip is red.', 'He runs far.', 'Mama waves.'].map((text, i) => ({ text, si: i, s: i * 2, e: i * 2 + 1.5 }));
const quizItems = n => Array.from({ length: n }, (_, i) => ({ q: `Question ${i}?`, a: [`right ${i}`, `x${i}`, `y${i}`, `z${i}`], s: i % 3 }));
const fixSets = () => [0, 1].map(k => [0, 1, 2].map(j => ({ s: j, word: `w${k}${j}`, fake: `f${k}${j}`, opts: [`w${k}${j}`, `o${k}${j}`, `p${k}${j}`] })));
const mkPack = (n = 12, status = 'draft') => ({ schema_version: 1, key: 'L1_Feb_05', title: 'Pip Story', level: 1, month: 'Feb', num: 5, slow: 0.85, sentences, extra: { quiz: quizItems(n), fix: fixSets() }, status });
const listRows = [
  { key: 'L1_Feb_04', title: 'One', level: 1, month: 'Feb', num: 4, status: 'approved' },
  { key: 'L1_Feb_05', title: 'Two', level: 1, month: 'Feb', num: 5, status: 'draft' },
  { key: 'L1_Feb_09', title: 'Three', level: 1, month: 'Feb', num: 9, status: 'none' },
];

function harness({ detail, approve } = {}) {
  const calls = [], played = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
    if (/\/approve$/.test(url)) return approve ? approve(init) : reply(200, { ok: true, status: 'approved', approved_at: '2026-12-09T10:00:00Z', warnings: [] });
    if (/osad-games\?/.test(url)) {
      const lv = /level=(\d)/.exec(url)?.[1], mo = /month=(\w+)/.exec(url)?.[1];
      return reply(200, { ok: true, stories: listRows.filter(r => (!lv || String(r.level) === lv) && (!mo || r.month === mo)).map(r => ({ ...r })) });
    }
    if (/osad-games\/L1_Feb_05$/.test(url)) return reply(200, detail || { ok: true, key: 'L1_Feb_05', status: 'draft', draft: mkPack(), checks: [{ level: 'warn', item: 'quiz.2', msg_vi: 'Câu đếm: máy không tự đếm được, thầy kiểm tra lại.' }] });
    return reply(404, { ok: false });
  };
  const a = createAdmin({ fetch, play: (u, s, e) => played.push([u, s, e]) });
  return { a, calls, played };
}

test('AC7: list loads with level/month filters sent to the API and a status chip per story', async () => {
  const { a, calls } = harness();
  await a.loadList();
  assert.match(calls[0].url, /osad-games\?level=1$/);
  let html = a.render();
  assert.match(html, /✓ Đã duyệt/);
  assert.match(html, /Nháp · chờ duyệt/);
  assert.match(html, /Chưa có game/);
  assert.match(html, /L1 · Feb 05/);
  assert.match(html, /class="row dis"[^>]*aria-disabled="true"/, 'a story with no game cannot be opened');
  await a.setMonth('Feb');
  assert.match(calls.at(-1).url, /level=1&month=Feb/);
  await a.setLevel(2);
  assert.match(calls.at(-1).url, /level=2&month=Feb/);
  assert.equal(a.st.level, 2);
  html = a.render();
  assert.match(html, /class="f on" data-act="level" data-v="2"/);
});

test('AC7: a failed list shows a Vietnamese error with a retry link', async () => {
  const a = createAdmin({ fetch: async () => { throw new Error('offline'); } });
  await a.loadList();
  assert.match(a.render(), /Không tải được danh sách/);
});

test('AC7: opening a draft shows 12 questions, the check summary, a warning under its question and the fix table', async () => {
  const { a } = harness();
  await a.loadList(); await a.select('L1_Feb_05');
  const html = a.render();
  assert.equal(a.st.quiz.length, 12);
  assert.match(html, /12 câu hỏi về nghĩa/);
  assert.match(html, /✓ máy đã kiểm tra: 11 ổn, 1 cần xem/);
  assert.match(html, /⚠ Câu đếm: máy không tự đếm được/);
  assert.match(html, /Stop! Fix it/);
  assert.match(html, /value="w00"/);
  assert.match(html, /Hoàn tác/);
  assert.doesNotMatch(html, /Soạn lại câu này/, 'the pictured "Soạn lại" button became "Hoàn tác" (spec deviation)');
  assert.match(html, /Lưu &amp; duyệt/);
});

test('AC7: edit + Lưu & duyệt posts { quiz, fix } in the exact shape, then the chip and list row update', async () => {
  const { a, calls } = harness();
  await a.loadList(); await a.select('L1_Feb_05');
  a.editQ(0, '  Changed question?  ');
  a.editA(0, 0, 'new right'); a.editA(0, 2, 'new wrong');
  a.editFix(0, 1, 'word', 'newword'); a.editFix(0, 1, 'fake', 'newfake'); a.editFix(0, 1, 'o1', 'alt1'); a.editFix(0, 1, 'o2', 'alt2');
  assert.equal(await a.save(), true);
  const post = calls.at(-1);
  assert.match(post.url, /osad-games\/L1_Feb_05\/approve$/);
  assert.equal(post.init.method, 'POST');
  const body = JSON.parse(post.init.body);
  assert.deepEqual(Object.keys(body).sort(), ['fix', 'quiz']);
  assert.equal(body.quiz.length, 12);
  assert.deepEqual(body.quiz[0], { q: 'Changed question?', a: ['new right', 'x0', 'new wrong', 'z0'], s: 0 }, 'trimmed; correct answer first; sentence index kept');
  assert.equal(body.fix.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(body.fix[0][1])), { s: 1, word: 'newword', fake: 'newfake', opts: ['newword', 'alt1', 'alt2'] }, 'opts[0] always equals word');
  assert.equal(a.st.chip, 'Đã duyệt ✓');
  assert.match(a.render(), /id="og-chip"[^>]*>Đã duyệt ✓/);
  assert.equal(a.st.stories.find(s => s.key === 'L1_Feb_05').status, 'approved', 'the list row flips to approved');
  assert.match(a.render(), /✓ Đã duyệt<\/span><\/button>/);
});

test('AC7: 400 validation errors are shown inline in Vietnamese next to the item (and the chip stays off)', async () => {
  const approve = async () => ({ ok: false, status: 400, json: async () => ({ error: 'validation_failed', errors: [
    { item: 'quiz.3', msg_vi: 'Câu hỏi phải dài 3–160 ký tự.' }, { item: 'fix.1.2', msg_vi: 'Chữ sai không được trùng chữ đúng.' }, { item: 'pack', msg_vi: 'Cần ít nhất 8 câu hỏi.' }], warnings: [{ item: 'quiz.1', msg_vi: 'Câu có thể bị trùng.' }] }) });
  const { a } = harness({ approve });
  await a.loadList(); await a.select('L1_Feb_05');
  assert.equal(await a.save(), false);
  const html = a.render();
  assert.match(html, /bad-box[^>]*data-i="3"[\s\S]*?Câu hỏi phải dài 3–160 ký tự\./, 'under question 4');
  assert.match(html, /Chữ sai không được trùng chữ đúng\./);
  assert.match(html, /Cần ít nhất 8 câu hỏi\./, 'an unmatched item goes to the general errors');
  assert.match(html, /Câu có thể bị trùng\./, 'warnings show too');
  assert.equal(a.st.chip, '');
  assert.equal(a.st.stories.find(s => s.key === 'L1_Feb_05').status, 'draft');
});

test('AC7: server down or 500 on save gives a Vietnamese message, never an English one', async () => {
  const { a } = harness({ approve: async () => { throw new Error('net'); } });
  await a.loadList(); await a.select('L1_Feb_05');
  await a.save();
  assert.match(a.render(), /Mất kết nối, chưa lưu được/);
  const h2 = harness({ approve: async () => ({ ok: false, status: 500, json: async () => ({ error: 'server_error' }) }) });
  await h2.a.loadList(); await h2.a.select('L1_Feb_05'); await h2.a.save();
  assert.match(h2.a.render(), /Không lưu được/);
  assert.doesNotMatch(h2.a.render(), /server_error/);
});

test('AC7: delete is refused below 8 questions, and works above', async () => {
  const { a } = harness({ detail: { ok: true, key: 'L1_Feb_05', status: 'draft', draft: mkPack(9), checks: [] } });
  await a.loadList(); await a.select('L1_Feb_05');
  a.deleteQ();
  assert.match(a.render(), /Bấm vào một câu hỏi trước/, 'nothing selected');
  a.selectQ(0); a.deleteQ();
  assert.equal(a.st.quiz.length, 8);
  a.selectQ(0); a.deleteQ();
  assert.equal(a.st.quiz.length, 8, 'refused at 8');
  assert.match(a.render(), new RegExp(`Cần giữ ít nhất ${MIN_QUIZ} câu hỏi`));
});

test('AC7: Hoàn tác puts the selected question back to its loaded version', async () => {
  const { a } = harness();
  await a.loadList(); await a.select('L1_Feb_05');
  a.selectQ(4);
  a.editQ(4, 'Something else'); a.editA(4, 0, 'changed');
  a.revert();
  assert.equal(a.st.quiz[4].q, 'Question 4?');
  assert.deepEqual([...a.st.quiz[4].a], ['right 4', 'x4', 'y4', 'z4']);
  // after a delete the indexes shift, but each question still remembers its draft position
  a.selectQ(0); a.deleteQ();
  a.selectQ(3); a.editQ(3, 'edited'); a.revert();
  assert.equal(a.st.quiz[3].q, 'Question 4?');
});

test('AC7 (U-1): Hoàn tác restores the row as LOADED from the server (approved), never a draft looked up by index', async () => {
  const draft = mkPack(12);
  const approved = mkPack(8, 'approved');
  approved.extra.quiz = draft.extra.quiz.slice(4).map(x => ({ ...x, a: [...x.a] })); // approved = draft minus Q0-Q3
  const { a } = harness({ detail: { ok: true, key: 'L1_Feb_05', status: 'approved', approved, draft, checks: [] } });
  await a.loadList(); await a.select('L1_Feb_05');
  assert.equal(a.st.quiz.length, 8);
  assert.equal(a.st.chip, 'Đã duyệt ✓');
  const want = approved.extra.quiz[0];
  a.selectQ(0); a.editQ(0, 'my edit'); a.editA(0, 0, 'my right'); a.editA(0, 3, 'my wrong');
  a.st.quiz[0].s = 99;
  a.revert();
  assert.equal(a.st.quiz[0].q, want.q);
  assert.deepEqual([...a.st.quiz[0].a], want.a);
  assert.equal(a.st.quiz[0].s, want.s, 'the sentence index comes back too');
  assert.notEqual(a.st.quiz[0].q, draft.extra.quiz[0].q, 'it is NOT the draft question at the same index');
});

test('AC7 (U-1): after deleting rows, Hoàn tác on a later row still restores that same row', async () => {
  const { a } = harness({ detail: { ok: true, key: 'L1_Feb_05', status: 'draft', draft: mkPack(12), checks: [] } });
  await a.loadList(); await a.select('L1_Feb_05');
  a.selectQ(0); a.deleteQ(); a.selectQ(0); a.deleteQ();
  a.selectQ(2); a.editQ(2, 'edited'); a.editA(2, 1, 'zzz'); a.revert();
  assert.equal(a.st.quiz[2].q, 'Question 4?');
  assert.deepEqual([...a.st.quiz[2].a], ['right 4', 'x4', 'y4', 'z4']);
  assert.equal(a.st.quiz[2].s, 4 % 3);
});

test('AC7: clicking a sentence plays it from the 100% recording between its start and end', async () => {
  const { a, played } = harness();
  await a.loadList(); await a.select('L1_Feb_05');
  a.play(2);
  assert.deepEqual(played, [['/api/admin/osad-games/L1_Feb_05/asset/a100.mp3', 4, 5.5]]);
});

test('AC7: typed text is escaped in the page (no HTML injection from a pack)', async () => {
  const p = mkPack(); p.extra.quiz[0].q = '<img src=x onerror=1>';
  const { a } = harness({ detail: { ok: true, key: 'L1_Feb_05', status: 'draft', draft: p, checks: [] } });
  await a.loadList(); await a.select('L1_Feb_05');
  assert.doesNotMatch(a.render(), /<img src=x/);
  assert.match(a.render(), /&lt;img src=x/);
});

// ---------- static checks on the screens ----------
test('Live page: full-screen, no site header/footer/layout, noindex, no book content, no function named vol', () => {
  const page = src('src/pages/admin/live.astro');
  assert.doesNotMatch(page, /AdminLayout|BaseLayout|<header|<footer|<nav/);
  assert.match(page, /noindex/);
  assert.match(page, /osad-live\.ts/);
  for (const f of ['src/scripts/osad-live.ts', 'src/lib/osad-games/audio.mjs', 'src/lib/osad-games/engine.mjs']) {
    assert.doesNotMatch(src(f), /\bvol\b\s*[=(]|function\s+vol\b|const\s+vol\b/, `${f}: no function named vol`);
  }
  const admin = src('src/pages/admin/osad-games.astro');
  assert.doesNotMatch(admin, /AdminLayout|<header|<footer/);
});

test('Live script: every sessionStorage access is inside try/catch, every error line is Vietnamese, the keys are wired', () => {
  const s = src('src/scripts/osad-live.ts');
  const uses = [...s.matchAll(/sessionStorage\./g)].length;
  const guarded = [...s.matchAll(/try \{[^}]*sessionStorage\.[^}]*\} catch/g)].length;
  assert.ok(uses >= 3 && uses === guarded, `all ${uses} sessionStorage uses are wrapped in try/catch (guarded: ${guarded})`);
  assert.match(s, /Không tải được tiếng của truyện\. Bấm Thử lại\./);
  assert.match(s, /window\.__state|win\.__state/);
  for (const k of ["' '", "'ArrowLeft'", "'ArrowRight'", "'r'", "'w'"]) assert.ok(s.includes(k), `key ${k} handled`);
  assert.match(s, /pointerdown/);
  // R2L-LIVE-MIX: the ONLY thing kept beyond this tab is the class's last line-up (round ids, osad-live-last); nothing about any child.
  assert.doesNotMatch(s.replace(/window\.localStorage\.(get|set)Item\(LAST_KEY[^)]*\)/g, ''), /localStorage/, 'nothing about a child is stored beyond this tab');
  assert.doesNotMatch(s, /diamond|\/reward|method: 'POST'/i, 'Live mode pays no gems and writes nothing to the server');
});

test('Live CSS: buttons and tap targets are at least 52px, in every size', () => {
  const css = src('src/styles/osad-live.css');
  assert.match(css, /\.btn\{[^}]*min-height:max\(52px,/);
  assert.match(css, /\.btn\{[^}]*min-width:max\(52px,/);
  assert.match(css, /\.tile\{[^}]*min-height:max\(52px,/);
  assert.match(css, /html\{font-size:min\(1\.25vw,2\.2222vh\)\}/, 'TV scaling');
  assert.match(css, /touch-action:manipulation/);
  const tiny = [...css.matchAll(/min-height:max\((\d+)px/g)].map(m => +m[1]).filter(n => n < 44);
  assert.deepEqual(tiny, [], 'no floor under 44px');
});

test('Admin index: two new cards go to /admin/live and /admin/osad-games', () => {
  const s = src('src/pages/admin/index.astro');
  assert.match(s, /href: '\/admin\/live',\s*title: 'Live class'/);
  assert.match(s, /href: '\/admin\/osad-games',\s*title: 'Game truyện'/);
});

test('AC10: no committed file of this lane carries book content (the story text here is made up)', () => {
  const files = ['src/lib/osad-games/engine.mjs', 'src/lib/osad-games/audio.mjs', 'src/scripts/osad-live.ts', 'src/scripts/osad-games-admin.ts', 'scripts/osad/live-e2e.mjs', 'tests/osad-games-engine.test.mjs', 'tests/osad-games-ui.test.mjs'];
  for (const f of files) assert.doesNotMatch(src(f), new RegExp(['Corn and' + ' butter', 'shines like' + ' gold', 'You are' + ' rich'].join('|'), 'i'), f);
  assert.deepEqual(readdirSync('tests').filter(n => /osad-games.*\.(mp3|jpg|png)$/.test(n)), [], 'no committed audio or picture');
});

test('UB-1: ?story=<KEY> opens a listed story as if clicked; missing or unknown key gives the normal page', async () => {
  const { a } = harness();
  await a.loadList();
  assert.equal(storyToOpen('?story=L1_Feb_05', a.st.stories), 'L1_Feb_05');
  assert.equal(storyToOpen('', a.st.stories), '');
  assert.equal(storyToOpen('?story=NOPE_1', a.st.stories), '');
  assert.equal(storyToOpen('?story=L1_Feb_05', []), '');
  const none = a.st.stories.find(s => s.status === 'none');
  assert.equal(storyToOpen('?story=' + none.key, a.st.stories), '', 'a story with no game cannot be opened');
  assert.equal(storyLevelFromSearch('?story=L2_Jan_01'), 2);
  assert.equal(storyLevelFromSearch('?story=L1_Feb_05'), 1);
  assert.equal(storyLevelFromSearch('?story=zzz'), 0);
  assert.equal(storyLevelFromSearch(''), 0);
  await a.select(storyToOpen('?story=L1_Feb_05', a.st.stories));   // the page then selects it exactly like a click
  assert.equal(a.st.sel, 'L1_Feb_05');
  assert.equal(a.st.loadState, 'ok');
});

// ---------- R2L-OSAD-LIVE-SOLO: static checks on the 1-kid screens (the clicks themselves run in real Chrome: scripts/osad/live-e2e.mjs) ----------
test('solo: every Vietnamese and English line of the spec is on the screen, spelled as the spec spells it', () => {
  const s = src('src/scripts/osad-live.ts');
  for (const line of [
    'Sai rồi, quái vật được điểm', 'Hết giờ, quái vật được điểm', 'Bỏ qua, quái vật được điểm', 'Sai 2 lần, quái vật được điểm',
    'Nghe câu, chỉ đúng tranh', 'Con chọn 1 ô rồi trả lời. Sai lần đầu vẫn còn một cơ hội', 'Nghe xong, con nhắc lại thật to',
    'Còn một cơ hội! +5', 'Skip · Bỏ qua', 'Next sentence ▶', 'Back to the tiles ▶', '🔊 Play again', '🔊 Play the sentence',
    'Còn ${p.n} chữ sai chưa bắt được', 'Bắt hết chữ sai rồi!', 'Yum! +', 'Ouch!', 'Tên của con', 'Con sai thì quái vật được điểm', '2 · Người chơi',
    'Đến lượt con!', '${kid}, your turn!', '${kid} kể rất hay · Great retelling!', '⚔ Rematch · Đấu lại', 'Giảng lại',
  ]) assert.ok(s.includes(line), `missing: ${line}`);
  const e = src('src/lib/osad-games/engine.mjs');
  for (const line of ['The Monster wins… this time!', "It's a draw!", 'Quái vật thắng lần này. Đấu lại nhé!', 'Bằng điểm rồi. Đấu lại để phân thắng bại nhé!', 'beats the Monster!']) assert.ok(e.includes(line), `missing in engine: ${line}`);
});

test('solo: the kid name is always escaped, and no kid-facing line for one kid says "các con", "cả lớp" or "đội"', () => {
  const s = src('src/scripts/osad-live.ts');
  assert.doesNotMatch(s, /\$\{G\.names\[0\]\}|\$\{SU\.kid\}|\$\{soloName\(/, 'the name is only ever put into HTML through esc()');
  assert.match(s, /value="\$\{esc\(SU\.kid\)\}"/); assert.match(s, /\$\{esc\(G\.names\[0\]\)\}/);
  // the solo screens are the functions with Solo in the name plus the solo branches; cut the file into those and look for team words
  const parts = [...s.matchAll(/function (r2HtmlSolo|r3HtmlSolo|r3OverlaySolo|r6HtmlSolo|renderEndSolo|soloBar|denHtml)\b[\s\S]*?\n\}\n/g)].map(m => m[0]).join('\n');
  assert.ok(parts.length > 3000, 'found the solo screens');
  assert.doesNotMatch(parts.replace(/class="teams? /g, 'class="chip ').replace(/id="teams"/g, 'id="chips"'), /các con|cả lớp|đội|\bteams?\b/i);
  assert.match(s, /SOLO_ROUND[\s\S]*?Nghe xong, con nhắc lại thật to/);
});

test('solo: the rules that must not pay twice are taken from the engine, not copied into the screen', () => {
  const s = src('src/scripts/osad-live.ts');
  assert.match(s, /soloAnswer2\(before, R\.res, res\)/, 'round 2: one answer per sentence');
  assert.match(s, /soloCloseSet\(G\.scores, R\.paid, R\.set, m, R\.readDone\[R\.set\]\)/, 'round 4: once per set');
  assert.match(s, /R\.paid = c\.paid/, 'and the lock is kept in the saved game');
  assert.match(s, /if \(G\.solo && RN\(\) === 4\) r4Close\(\)/, 'leaving round 4 pays the open set');
  assert.match(s, /r4SetSwitch[\s\S]{0,80}r4Close\(\)/, 'switching sets pays the set being left');
  assert.match(s, /function r3Pick[\s\S]*?R\.phase !== 'ask'\) return/, 'round 3: nothing after the tile is decided');
  assert.match(s, /function r3Right\(\) \{\s*const R = G\.r3;\s*if \(!R\.open \|\| G\.solo\) return;/, 'the team buttons pay nothing in solo');
  assert.equal((s.match(/G\.turn = nextTurn\(/g) || []).length, (s.match(/if \(!G\.solo\) G\.turn = nextTurn\(/g) || []).length, 'the turn never moves in solo');
});

test('solo: the screens match the pictures in what they show (Monster corner, one column of answers, pictures as buttons)', () => {
  const s = src('src/scripts/osad-live.ts'), css = src('src/styles/osad-live.css');
  assert.match(s, /class="pc\$\{c\}" data-act="r2-pick"/); assert.match(s, /data-act="r3-pick"/);
  assert.doesNotMatch(s.match(/function r3OverlaySolo[\s\S]*?\n\}\n/)[0], /r3-show|r3-right|r3-wrong|'s turn/, 'no Show answer, Right, Wrong or turn chip');
  assert.match(css, /\.stage\.solo2\{display:grid;grid-template-columns:1fr 18\.75rem/, 'right column 300 px of 1280');
  assert.match(css, /\.main \.ans\{grid-template-columns:1fr\}/);
  for (const rule of [/\.pc\{[^}]*min-height:max\(52px,/, /\.main \.a\{[^}]*min-height:max\(52px,/, /\.pl \.name\{[^}]*min-height:max\(52px,/, /\.btn\.rematch\{[^}]*min-height:max\(76px,/]) assert.match(css, rule);
  assert.match(css, /\.q\.f1 \.qtxt/); assert.match(css, /\.q\.f2 \.a\{[^}]*font-size:1\.125rem/, 'the text shrinks in two steps before anything is cut, never below 18 px at 1280');
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.text \.fixed\{position:static\}/, 'the utility stylesheet .fixed{position:fixed} must not take the green pill out of the line');
});

test('monster.mjs: markup only, no DOM, no storage, no network; the state is saved with the game', () => {
  const m = src('src/lib/osad-games/monster.mjs');
  assert.doesNotMatch(m, /document\.|window\.|fetch\(|sessionStorage|localStorage|innerHTML/);
  const s = src('src/scripts/osad-live.ts');
  assert.match(s, /solo: G \? !!G\.solo : SU\.teamsN === 1, mood:/, '__state() gains solo and mood');
  assert.match(s, /\.\.\.\(solo \? \{ solo: true, den: CALM\(\) \} : \{\}\)/, 'the saved game carries solo and the mood');
  assert.doesNotMatch(s, /fetch\([^)]*solo/, 'nothing is sent anywhere for a solo game');
});

test('solo fixes: solo surprise card, same-set tap, scoped press rule, names fitted not cut', () => {
  const s = src('src/scripts/osad-live.ts'), css = src('src/styles/osad-live.css');
  assert.match(s.match(/function r3OverlaySolo[\s\S]*?\n\}\n/)[0], /SOLO_SURPRISE_INFO/, 'the solo card uses the solo lines');
  assert.doesNotMatch(s.match(/function r3OverlaySolo[\s\S]*?\n\}\n/)[0], /[^_]SURPRISE_INFO as any\)\[tile/, 'and not the team lines');
  assert.match(s, /case 'r4-set': \{ const v = soloSetTap\(G\.solo, G\.r4\.set,/, 'a tap on the open set is ignored in solo');
  assert.match(s, /T\.bump = G\.solo \? soloBumpSide\(before, after\) : G\.turn/, 'the bump goes to the side that gained');
  assert.doesNotMatch(css, /(^|\n)\.a:(active|disabled)/, 'the press rules are not global: team answers stay as they were');
  assert.match(css, /\.main \.a:active:not\(:disabled\)/); assert.match(css, /\.main \.a:disabled/);
  assert.match(s, /querySelectorAll<HTMLElement>\('\.duel \.step \.nm'\)\.forEach\(el => fitToWidth/, 'end-screen names are fitted to the step');
  assert.match(s, /fitKidInput\(\)/, 'the setup name field is fitted');
  assert.match(css, /\.duel \.step \.nm[^{]*\{[^}]*white-space:nowrap/);
});
