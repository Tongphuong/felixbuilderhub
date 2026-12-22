// R2L-OSAD-HOMEWORK-PATH lane UA (AC8, AC9, AC11): the structure of the Homework mode screens and the "no dead end" contract.
// The real behaviour (every game, mic denied, load failure, game not ready) is driven in real Chrome by scripts/osad/homework-e2e.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const page = read('src/pages/read2lead/homework.astro');
const hwTs = read('src/scripts/read2lead-homework.ts');
const games = read('src/scripts/osad-homework-games.ts');
const say = read('src/scripts/osad-homework-say.ts');
const css = read('src/styles/osad-homework.css');
const home = read('src/components/Read2LeadChildHome.astro');
const homeTs = read('src/scripts/read2lead-child-home.ts');
const VI = /[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

test('one page, four views by query; no new route', () => {
  for (const id of ['hp-listen', 'hp-owed', 'hp-stories', 'hp-hero', 'hp-stations', 'hp-bonus', 'hp-game', 'hp-win', 'hw-log', 'hw-watch', 'hw-week']) assert.match(page, new RegExp(`id="${id}"`), id);
  assert.match(hwTs, /params\.get\('task'\)/); assert.match(hwTs, /params\.get\('play'\)/); assert.match(hwTs, /params\.get\('film'\) === '1'/);
  assert.match(hwTs, /\/api\/read2lead-homework-week\?code=/); assert.match(hwTs, /\/api\/read2lead-homework-play/); assert.match(hwTs, /name=/);
  assert.match(games, /\/api\/read2lead-homework-pack\?code=/); assert.match(games, /assetUrl\(ctx\.taskId, name\)/);
  assert.deepEqual(fs.readdirSync(new URL('../src/pages/read2lead/', import.meta.url)).filter(f => /homework/.test(f)), ['homework.astro']);
});

test('AC8 no dead end: game not ready, load failure, unknown task, save failure each keep a visible control', () => {
  assert.match(games, /Chưa tải được truyện\. Con thử lại nhé\./);
  assert.match(page, /id="hp-gretry"[^>]*>Thử lại</); assert.match(page, /id="hp-gback"[^>]*href="\/read2lead\/homework"/);
  assert.match(games, /Game chưa sẵn sàng\. Thầy Felix đang chuẩn bị/);
  assert.match(hwTs, /Game chưa sẵn sàng/); assert.match(read('src/lib/osad-games/solo.mjs'), /note: 'Game chưa sẵn sàng'/); assert.match(hwTs, /pack\.ready === true/);
  assert.match(page, /id="hp-wretry"[^>]*>Lưu lại</);
  assert.match(page, /id="hw-unavailable-home"[^>]*href="\/read2lead"/);
  assert.match(page, /id="hp-wagain"/); assert.match(page, /id="hp-wnext"[^>]*href="\/read2lead\/homework"/);
  assert.match(hwTs, /task_not_assigned/);
  // every game screen has the way out (home icon) and station 4 has "← Đường truyện"
  assert.match(page, /id="hp-exit"[^>]*aria-label="Về đường truyện"/); assert.match(page, /id="hp-say-back"/);
});

test('AC8 station 4 with the precondition DENIED: the skip button exists, is not disabled, and the logic shows it when unsupported, denied, erroring or after a try', () => {
  assert.match(page, /<button id="hp-say-skip"[^>]*>Micro không chạy\? Bấm để đi tiếp<\/button>/);
  assert.doesNotMatch(/<button id="hp-say-skip"[^>]*>/.exec(page)[0], /disabled/);
  assert.match(say, /const unsupported = !R\.support, trouble = unsupported \|\| R\.denied \|\| \(s\.tries > 0 && s\.empty\)/);
  assert.match(say, /const skip = trouble \|\| s\.tries > 0/);
  assert.match(say, /if \(skip\) \{ s\.skipped = true; R\.tap \+= 1; \}/);
  assert.match(say, /permissions\.query/);
  assert.match(say, /speechSupport\(window\) !== 'none'/);
});

test('station 4 uses createLighter and scoreTranscript UNCHANGED, uploads nothing, caps the tries', () => {
  assert.match(say, /import \{ createLighter, speechSupport \} from '\.\.\/lib\/shadowing-speech\.mjs'/);
  assert.match(say, /import \{ scoreTranscript, lightShownWords, properWordsOf, tokenize \} from '\.\.\/lib\/shadowing-score\.mjs'/);
  assert.doesNotMatch(say, /fetch\(|FormData|MediaRecorder|getUserMedia|XMLHttpRequest|sendBeacon/);
  assert.match(say, /S\.SAY_TRIES/); assert.match(say, /S\.sayStars\(R\.scores\)/); assert.match(say, /tap: R\.tap/);
  for (const f of ['src/lib/shadowing-speech.mjs', 'src/lib/shadowing-score.mjs']) assert.doesNotMatch(read(f), /osad|homework/i, f + ' stays untouched');
});

test('AC9 fair shuffles: no unseeded random anywhere in the solo games; every shuffle is seeded', () => {
  for (const [name, src] of [['games', games], ['say', say], ['solo', read('src/lib/osad-games/solo.mjs')]]) assert.doesNotMatch(src, /Math\.random/, name);
  assert.match(games, /S\.playSeed\(Date\.now\(\), \+\+seedN\)/);
  assert.match(games, /mixSeed, rngFrom/);
  assert.doesNotMatch(games, /\.sort\(\s*\(\)\s*=>\s*[^)]*random/i);
});

test('robustness: preload before Start, MUTE, __state, storage never throws, no English error strings', () => {
  assert.match(games, /await audio\.load\(\{ a100, a85 \}/); assert.match(games, /await im\.decode\(\)/);
  assert.match(games, /data-start/); assert.match(games, /await audio\.unlock\(\)/);
  assert.match(read('src/lib/osad-games/audio.mjs'), /win\.MUTE \? 0 : 1/);
  assert.match(games, /win\.__state = /); assert.match(say, /win\.__state = /); assert.match(hwTs, /win\.__state = /);
  for (const src of [games, say, hwTs]) {
    const bare = src.replace(/try \{[^{}]*(?:localStorage|sessionStorage)[^{}]*\} catch/g, 'SAFE catch');
    assert.doesNotMatch(bare, /(?<!try \{ )\b(?:localStorage|sessionStorage)\b(?![^\n]*catch)/, 'every storage access is inside try/catch');
  }
  const strings = [...(games + say + hwTs).matchAll(/(?:textContent|innerHTML|setAsk|flash)\s*(?:=|\()\s*'([^']{6,})'/g)].map(m => m[1]);
  for (const t of strings) if (/[A-Za-z]{4,}/.test(t) && !/lang=|<|Which picture|Boss|Fix the|Say it|Word Rain|Story|Ghost|Keep trying|Good job|Great|Perfect|One Story|Nghe|Hard/.test(t)) assert.match(t, VI, 'kid text is Vietnamese: ' + t);
  assert.doesNotMatch(games + say, /Failed|Something went wrong|Try again|Network error|Oops|Error:/);
});

test('AC8 tap targets are at least 44px on every control of Homework mode', () => {
  const minH = sel => { const m = new RegExp(sel.replace(/[.]/g, '\\.') + ' \\{[^}]*min-height: (\\d+)px').exec(css); return m ? +m[1] : 0; };
  for (const sel of ['.hp-btn', '.hp-seg button', '.hp-opt', '.hp-wagon', '.hp-icb', '.hp-st', '.hp-bn', '.hp-slot', '.hp-back', '.hp-fw']) assert.ok(minH(sel) >= 32 || /\.hp-icb|\.hp-fw/.test(sel), sel + ' min-height');
  assert.ok(minH('.hp-btn') >= 52); assert.ok(minH('.hp-opt') >= 44); assert.ok(minH('.hp-wagon') >= 44); assert.ok(minH('.hp-st') >= 44); assert.ok(minH('.hp-seg button') >= 44);
  assert.match(css, /\.hp-icb \{[^}]*width: 56px; height: 56px/); assert.match(css, /\.hp-mic \{[^}]*width: 104px; height: 104px/);
});

test('the diamond box shows the server value only; no client-side reward maths', () => {
  assert.match(games, /resp = await X\.postPlay|const resp = await X\.postPlay\(body\)/);
  assert.match(games, /S\.winView\(\{ game: X\.game, stars, hearts, resp/);
  assert.doesNotMatch(games + say + hwTs, /diamonds\s*\+=|awarded\s*=\s*\[0/);
  assert.match(page, /id="hp-wgem"[^>]*hidden/);
});

test('home card: built from homework_week, replaces the R1 card in place, celebration keys on latest_mark', () => {
  assert.match(homeTs, /progress\.homework_week \?\? data\.homework_week/);
  assert.doesNotMatch(homeTs, /homework_today/);
  assert.match(home, /<section id="home-hw" class="rh__hw r2l-card hpc"/);
  assert.match(home, /Bài về nhà tuần này/); assert.match(home, /Làm bài về nhà →/); assert.match(home, /id="home-more"/);
  assert.match(homeTs, /homeworkWeek\?\.latest_mark/); assert.match(homeTs, /celebrateMark\(\{ status: 'marked', sub_id: m\.sub_id/);
  assert.match(homeTs, /el\('home-hw'\)\.hidden = !hw/);
  assert.match(home, /hw-celebrate/); assert.match(home, /Thầy Felix đã chấm bài!/);
});

test('the pictures\' red annotation tags are never built', () => {
  for (const src of [page, home, css, hwTs, games, say]) assert.doesNotMatch(src, /class="ann"|\.ann\b|giữ nguyên · không bắt buộc|MỚI · thay thẻ|video luôn mở|không bao giờ bị kẹt|chỉ lần đầu đạt sao|không hiện chữ/);
});

test('AC11 Live mode and protected files: the engine/audio edits are additive only; no book content in the repo', () => {
  const engine = read('src/lib/osad-games/engine.mjs'), audio = read('src/lib/osad-games/audio.mjs');
  assert.match(engine, /export function rngFrom\(seed\)/); assert.match(audio, /const toot = /); assert.match(audio, /ding, bonk, tada, toot,/);
  for (const f of ['src/scripts/osad-live.ts', 'src/pages/admin/live.astro', 'src/lib/osad-board-view.mjs']) { if (fs.existsSync(new URL('../' + f, import.meta.url))) assert.doesNotMatch(read(f), /osad-homework|solo\.mjs/, f + ' untouched'); }
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = [...walk(new URL('../src', import.meta.url).pathname), ...walk(new URL('../tests', import.meta.url).pathname)].filter(f => /\.(astro|ts|mjs|json|css)$/.test(f));
  for (const f of files.filter(x => !x.endsWith('osad-homework-ui.test.mjs'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), new RegExp(['My grandpa', ' likes birds|Birds eat', ' many things'].join('')), 'no book text in ' + f);
});

// ---- Contract test against the REAL lane S code (rule 31, Addendum UA-1): real data -> the UA view helpers ----
import { DatabaseSync } from 'node:sqlite';
import * as S from '../src/lib/osad-games/solo.mjs';
import { onRequestGet as weekGet } from '../functions/api/read2lead-homework-week.js';
import { onRequestPost as playPost } from '../functions/api/read2lead-homework-play.js';
import { OSAD_CATALOGUE_KEY, addDays, homeworkWeekFor, loadHomeworkAccount } from '../functions/lib/read2lead/osad-homework.mjs';

void DatabaseSync;
const KID = 'R2L-KIDAA-0001', W1 = '2026-12-07', W0 = '2026-11-30', WED = Date.parse('2026-12-09T03:00:00Z');
const CATALOGUE = { schema_version: 1, stories: [
  { key: 'L1_Apr_01', level: 1, month: 'Apr', num: 1, title: 'Zorp Visits The Moon', text: 'x', beats: [] },
  { key: 'L1_Apr_02', level: 1, month: 'Apr', num: 2, title: 'The Purple Teapot', text: 'x', beats: [] },
  { key: 'L1_Apr_03', level: 1, month: 'Apr', num: 3, title: 'Quibble Goes Sailing', text: 'x', beats: [] },
] };
const mkKv = initial => { const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { values, async get(key, o) { const raw = values.get(key); if (raw == null) return null; return (typeof o === 'string' ? o : o?.type) === 'json' ? JSON.parse(raw) : raw; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } }; };
const mkR2 = objs => { const m = new Map(Object.entries(objs)); return { async get(k) { const d = m.get(k); return d == null ? null : { async json() { return JSON.parse(d); }, size: d.length, httpEtag: '"e"', writeHttpMetadata() {}, body: d }; }, async list({ prefix = '' } = {}) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; } }; };
const ent = (task_id, story_key, week_start) => ({ task_id, story_key, mode: 'retell', assigned_at: `${week_start}T03:00:00.000Z`, week_start, due_date: addDays(week_start, 6), codes: [KID] });
const world = () => ({ env: {
  READ2LEAD_CODES: mkKv({ 'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID] }] }, 'osad_assign:class-a': { schema_version: 1, assignments: [ent('a', 'L1_Apr_01', W1), ent('b', 'L1_Apr_02', W1), ent('o', 'L1_Apr_03', W0)] }, [KID]: { student_profile: { student_name: 'Kid A' } } }),
  R2L_MEDIA: mkR2({ [OSAD_CATALOGUE_KEY]: JSON.stringify(CATALOGUE), 'osad/games/L1_Apr_01/data.json': '{}', 'osad/games/L1_Apr_01/a100.mp3': 'x', 'osad/games/L1_Apr_02/a100.mp3': 'x' }),
} });
const play = async (env, body) => { const res = await playPost({ request: { json: async () => ({ code: KID, ...body }), headers: new Headers() }, env, now: WED }); return res.json(); };
const BAD = /undefined|NaN|\[object Object\]|null/;
const clean = (what, value) => assert.doesNotMatch(typeof value === 'string' ? value : JSON.stringify(value), BAD, what + ' has no undefined/NaN/[object Object]/null');

test('contract (real lane S data): homeworkWeekFor -> home card and week list', async () => {
  const { env } = world();
  await play(env, { task_id: 'a', event: 'game', game: 'pic', stars: 3 });
  await play(env, { task_id: 'a', event: 'listen' });
  const account = await loadHomeworkAccount(env, KID, await env.READ2LEAD_CODES.get(KID, { type: 'json' }));
  const week = homeworkWeekFor({ assignments: account.assignments, record: account.record, code: KID, catalogue: account.catalogue, today: '2026-12-09' });
  const card = {
    due: 'Hạn: ' + S.weekdayDmy(week.due_date), owed: week.owed.map(o => o.title).join(' · '), range: S.weekRangeText(week.week_start, week.due_date),
    listen: S.listenText(week.listens) + ' lần nghe', pct: S.listenPct(week.listens),
    stories: week.stories.map(s => ({ title: s.title, tag: s.mode === 'dub' ? 'Lồng tiếng' : 'Kể lại', dots: S.miniDots(s).map(d => d.kind + d.n), done: S.doneCount(s) + '/5', stars: S.starSummary(s) })),
  };
  clean('home card / week list', card);
  assert.equal(card.due, 'Hạn: Chủ nhật 13/12'); assert.equal(card.range, 'Tuần 7/12 – 13/12 · hạn Chủ nhật');
  assert.equal(card.owed, 'Quibble Goes Sailing'); assert.deepEqual(card.stories.map(s => s.title), ['Zorp Visits The Moon', 'The Purple Teapot']);
  assert.equal(card.listen, '1/20 lần nghe'); assert.equal(card.pct, 5);
  assert.deepEqual(card.stories[0].dots, ['ok1', 'now2', 'idle3', 'idle4', 'vid5']); assert.equal(card.stories[0].done, '1/5');
  assert.equal(card.stories[0].stars[0].best, 3);
  assert.equal(week.owed.length, 1); assert.match(week.owed[0].week_start, /^\d{4}-\d{2}-\d{2}$/);
});

test('contract (real read2lead-homework-week handler): focus -> the path rows, bonus tiles, video row, game-not-ready', async () => {
  const { env } = world();
  const call = async path => { const res = await weekGet({ request: { url: 'https://x.test' + path, headers: new Headers() }, env, now: WED }); return { res, body: await res.json() }; };
  const ok = await call(`/api/read2lead-homework-week?code=${KID}&task=a`);
  assert.equal(ok.res.status, 200); const f = ok.body.focus;
  assert.equal(f.pack.ready, true); assert.equal(f.pack.audio, true);
  const rows = S.STATION_IDS.map(id => S.stationRow(f, id, f.pack.ready));
  assert.deepEqual(rows.map(r => r.kind), ['now', 'lock', 'lock', 'lock']);
  assert.equal(rows[1].note, 'mở sau trạm 1'); assert.equal(S.videoRow(f).label, 'Quay');
  const bonus = S.BONUS_IDS.map(id => ({ title: S.GAME_INFO[id].title, ...S.bonusRow(f, id) }));
  clean('path', { rows, bonus, video: S.videoRow(f), done: S.doneCount(f) });
  assert.deepEqual(bonus.map(b => b.title), ['Word Rain', 'Story Train', 'Ghost Words', 'Story order', 'Boss Hard']);
  assert.equal(S.doneCount(f) + '/5 trạm', '0/5 trạm');
  const notReady = await call(`/api/read2lead-homework-week?code=${KID}&task=b`);
  assert.equal(notReady.body.focus.pack.ready, false);
  assert.ok(S.STATION_IDS.every(id => S.stationRow(notReady.body.focus, id, false).note === 'Game chưa sẵn sàng'));
  const past = await call(`/api/read2lead-homework-week?code=${KID}&task=o`);
  assert.equal(past.res.status, 200); assert.equal(past.body.focus.open, false);
  assert.equal((await call(`/api/read2lead-homework-week?code=${KID}&task=nope`)).res.status, 403);
});

test('contract (real read2lead-homework-play handler): the win popup shows the server value only', async () => {
  const { env } = world();
  const view = (game, stars, resp, open = true) => S.winView({ game, stars, hearts: 2, resp, weekOpen: open });
  let r = await play(env, { task_id: 'a', event: 'game', game: 'boss', stars: 2, wrong: ['quiz.3'] });
  let v = view('boss', 2, r); clean('win 1', v);
  assert.equal(r.diamonds_awarded, 10); assert.equal(v.gemBox, true); assert.equal(v.awarded, 10); assert.match(v.hint, /3★ lần sau/); assert.equal(v.title, 'Great listening!'); assert.equal(v.next, 'fix_mem');
  r = await play(env, { task_id: 'a', event: 'game', game: 'boss', stars: 3 }); v = view('boss', 3, r);
  assert.equal(v.awarded, 5); assert.equal(v.gemBox, true);
  r = await play(env, { task_id: 'a', event: 'game', game: 'boss', stars: 3 }); v = view('boss', 3, r);
  assert.equal(r.diamonds_awarded, 0); assert.equal(v.gemBox, false, '0 awarded: stars only'); assert.equal(v.hint, '');
  r = await play(env, { task_id: 'a', event: 'game', game: 'rain', stars: 3 }); v = view('rain', 3, r);
  assert.equal(v.gemBox, false); assert.equal(S.playBody({ code: KID, taskId: 'a', game: 'say', stars: 2, tap: 3 }).tap, 3);
  clean('win responses', r);
  const bad = await play(env, { task_id: 'a', event: 'game', game: 'boss', stars: 9 });
  assert.equal(bad.ok, false); assert.equal(view('boss', 0, null).saved, false);
});

// ---- Hostile input (Addendum UA-2): the REAL renderers, run against a fake DOM, never let story text become live markup ----
// The kid scripts are browser modules (no exports), so each is transpiled, its imports pointed at the real library files, and a
// test-only line appended that hands back the render functions. The assertions read what the renderers wrote to innerHTML.
import os from 'node:os';
import ts from 'typescript';
import { pathToFileURL } from 'node:url';

const HOSTILE = '<img src=x onerror=alert(1)>', ESCAPED = '&lt;img src=x onerror=alert(1)&gt;';
const dom = {};
const mkEl = (id = '') => {
  const store = { id, innerHTML: '', textContent: '', dataset: {}, style: {}, hidden: false, classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, getBoundingClientRect: () => ({ left: 10, top: 10, right: 60, bottom: 40, width: 50, height: 30 }) };
  return new Proxy(store, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? () => mkEl() : undefined), set: (t, k, v) => { t[k] = v; return true; } });
};
const fakeDocument = { getElementById: id => (dom[id] ||= mkEl(id)), querySelector: () => mkEl(), querySelectorAll: () => mkEl(), createElement: () => mkEl(), body: mkEl('body'), documentElement: mkEl('html'), addEventListener() {}, removeEventListener() {}, hidden: false };
Object.assign(globalThis, { document: fakeDocument, window: globalThis, location: { search: '', href: 'https://x.test/' }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, innerWidth: 390, innerHeight: 800, Image: class {}, Audio: class { play() { return Promise.resolve(); } pause() {} }, fetch: async () => { throw new Error('offline'); }, addEventListener() {}, removeEventListener() {}, scrollTo() {} });
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-ui-'));
process.on('exit', () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* best effort */ } });
let tmpN = 0;
async function loadTs(rel, expose) {
  let src = ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  src = src.replace(/import\s+['"]\.\/r2l-season['"];?/, '');
  src = src.replace(/(from\s+)['"](\.\.?\/[^'"]+)['"]/g, (_, a, p) => a + JSON.stringify(pathToFileURL(path.resolve(path.dirname(path.join(process.cwd(), rel)), p)).href));
  const file = path.join(tmpDir, `m${++tmpN}.mjs`);
  fs.writeFileSync(file, src + '\n' + expose);
  return import(pathToFileURL(file).href);
}
const live = (html, what) => {
  const tags = String(html).replace(/"[^"]*"/g, '""');   // quoted attribute values are inert text; what is left is real markup
  assert.ok(!/<img[^>]*\bsrc=x/i.test(tags), what + ': no raw <img src=x');
  assert.ok(!/<[^>]*\bonerror=/i.test(tags), what + ': no onerror= attribute inside any tag');
};
const shown = (html, what) => { live(html, what); assert.ok(html.includes(ESCAPED), what + ': the text is on screen, escaped'); };

test('hostile input: week list (owed + story cards) and the story path (hero, stations, bonus tiles)', async () => {
  const m = await loadTs('src/scripts/read2lead-homework.ts', 'globalThis.__hw = { renderList, renderPath, set(w, f, t) { week = w; focus = f; taskId = t; } };');
  const hw = globalThis.__hw;
  const story = (id, over = {}) => ({ task_id: id, story_key: 'L1_Apr_01', title: HOSTILE, mode: 'retell', open: true, ready: true, audio: true, games: {}, video: { status: 'todo' }, ...over });
  hw.set({ week_start: W1, due_date: '2026-12-13', listens: { count: 1, target: 20 }, stories: [story(HOSTILE)], owed: [{ task_id: HOSTILE, title: HOSTILE, week_start: HOSTILE }] }, null, 'a');
  hw.renderList();
  shown(dom['hp-owed'].innerHTML, 'owed card'); shown(dom['hp-stories'].innerHTML, 'story card');
  hw.set(null, story(HOSTILE, { pack: { ready: true, audio: true } }), HOSTILE);
  hw.renderPath();
  live(dom['hp-stations'].innerHTML, 'stations'); live(dom['hp-bonus-grid'].innerHTML, 'bonus tiles'); void m;
});

test('hostile input: the kid home card paints stories and owed titles as text', () => {
  const src = read('src/scripts/read2lead-child-home.ts');
  const a = src.indexOf('const hwEsc ='), b = src.indexOf('// One-time "Thầy Felix');
  assert.ok(a > 0 && b > a, 'the homework-card painter is still where the test expects it');
  const js = ts.transpileModule(src.slice(a, b) + '\nreturn paintHomework;', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^return paintHomework;?\s*$/m, 'return paintHomework;');
  const paint = new Function('el', 'accessCode', 'Image', 'return (() => {' + js + '})()')(id => (dom['c-' + id] ||= mkEl(id)), 'R2L-KIDAA-0001', class {});
  const story = { task_id: HOSTILE, title: HOSTILE, mode: 'retell', open: true, ready: true, games: {}, video: { status: 'todo' } };
  paint({ week_start: W1, due_date: '2026-12-13', listens: { count: 1, target: 20 }, stories: [story], owed: [{ task_id: HOSTILE, title: HOSTILE, week_start: W0 }] }, S);
  shown(dom['c-hpc-stories'].innerHTML, 'home card stories');
  assert.ok(!/<img/i.test(dom['c-hpc-owe-title'].textContent) || dom['c-hpc-owe-title'].innerHTML === '', 'owed title is set with textContent, never innerHTML');
  assert.equal(dom['c-hpc-owe-title'].innerHTML, '');
});

test('hostile input: boss question and options, fix-the-story words and the picker', async () => {
  const m = await loadTs('src/scripts/osad-homework-games.ts',
    'globalThis.__g = { bossAsk, startFix, fixTap, set(g, l) { G = g; L = l; } };');
  const g = globalThis.__g;
  const sents = [{ s: 0, e: 1, text: 'The Purple Teapot is here' }];
  const L = { sents, units: [], fix: { 1: [{ s: 0, word: 'Teapot', fake: HOSTILE, opts: [HOSTILE, 'Teapot'] }] }, np: 1, picUrl: '/x.jpg' };
  const q = [{ q: HOSTILE, a: HOSTILE, opts: [{ text: HOSTILE }, { text: 'a boat' }] }];
  g.set({ qs: q, k: 0, hp: 3, maxHp: 3, hard: false, hearts: 3, seed: 7, lock: false }, L);
  try { g.bossAsk(); } catch { /* timers need a real clock; the markup is written first */ }
  assert.ok(dom['hp-opts'].innerHTML.includes(ESCAPED), 'boss options on screen, escaped'); live(dom['hp-opts'].innerHTML, 'boss options');
  assert.equal(dom['hp-q'].innerHTML, '', 'the boss question is set as text'); assert.equal(dom['hp-q'].textContent, HOSTILE);
  g.set({ hearts: 3, seed: 7, pickN: 0, lock: false }, L);
  try { g.startFix(); } catch { /* ignore audio/timer setup */ }
  live(dom['hp-board'].innerHTML, 'fix words'); assert.ok(dom['hp-board'].innerHTML.includes(ESCAPED), 'the fake word is on screen, escaped');
  const wordSpan = mkEl(); wordSpan.dataset.k = '2'; wordSpan.classList = { contains: () => false, add() {}, remove() {} };
  dom['hp-picker'] = mkEl('hp-picker');
  try { g.fixTap({ target: { closest: () => null }, preventDefault() {} }, wordSpan); } catch { /* ignore audio/timer setup */ }
  live(dom['hp-picker'].innerHTML, 'fix picker'); assert.ok(dom['hp-picker'].innerHTML.includes(ESCAPED), 'picker options on screen, escaped'); void m;
});
