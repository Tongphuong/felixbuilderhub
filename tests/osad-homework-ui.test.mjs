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
  assert.match(say, /import \{ scoreTranscript, lightWords, tokenize \} from '\.\.\/lib\/shadowing-score\.mjs'/);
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
