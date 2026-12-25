#!/usr/bin/env node
// R2L-OSAD-GAMES lane U, AC6/AC8: Live mode + approval page in REAL Chrome, API stubbed by route interception.
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/live-e2e.mjs [--shots <dir>]
// - default: the AC6 run (setup -> 6 rounds -> end, __state() scores asserted, offline after Start, reload restore, storage throwing).
// - --shots <dir>: save AC8 screenshots (Live 1280x720 / 1920x1080 / 1024x768, admin 1280x800 / 768) into <dir>.
// The story is MADE UP and generated here (tone mp3 + 5-colour-block jpg with ffmpeg into a temp dir): no book content, ever.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applySurprise, buildUnits, shuffleSeeded, mixSeed, answerOrder, tileBoard } from '../../src/lib/osad-games/engine.mjs';
import { battleOptions, ladderIds, ROUND_INFO, ladderLegal, truefalseItems, stopPlan, stripStarter, availIds } from '../../src/lib/osad-games/live-mix.mjs';

// Also: --dist <dir> (serve another build, e.g. the base build, for the old-vs-new HTML comparison),
//       --dump <dir> (play the same fixed team journeys and save the HTML of every screen, seed and clock fixed),
//       --solo-shots <dir> (the pictures for the 1-kid game at 3 sizes, with the overflow checks), --only solo (just the 1-kid scenarios).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const argv = n => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const DIST = argv('--dist') ? path.resolve(argv('--dist')) : path.join(ROOT, 'dist');
const shotsDir = argv('--shots');
const dumpDir = argv('--dump');
const soloShotsDir = argv('--solo-shots');
const mixShotsDir = argv('--mix-shots'); // R2L-LIVE-MIX: the pictures of the setup and the 5 new rounds
const onlySolo = argv('--only') === 'solo';
const builtDir = argv('--built'); // R2L-LIVE-LADDER: save the screens of the setup and the 9 new rounds here (compare with the approved pictures)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'osad-e2e-'));

// ---------- synthetic content ----------
const SENT = [
  ['Pip is a little red fox.', 0], ['He lives in a green forest.', 0], ['Every morning he runs to the blue river.', 1],
  ['He drinks water and plays with a yellow frog.', 2], ['Then he finds a big orange pumpkin.', 2], ['The pumpkin is as round as the sun.', 3],
  ['Pip rolls it home with his nose.', 3], ['“What a strong fox!”', 4], ['says Mama Fox.', 4],
];
const EXTRA = [['The sun goes down.', 0], ['Pip yawns and smiles.', 0], ['Good night, little fox.', 0]];
function makeSentences(np) {
  const base = np === 5 ? SENT : np === 4 ? SENT.slice(0, 8).map(([x], i) => [x, Math.floor(i / 2)]) : [...SENT.map(([x], i) => [x, Math.floor(i / 2)]), ...EXTRA].slice(0, 12).map(([x], i) => [x, Math.floor(i / 2)]);
  return base.map(([text, si], i) => {
    const s = i * 1.5, e = s + 1.2, w = text.split(' '), h = Math.ceil(w.length / 2);
    return {
      text, who: 'narrator', si, s, e,
      words: w.map((x, k) => [x, +(s + (k * 1.2) / w.length).toFixed(2), +(s + ((k + 1) * 1.2) / w.length).toFixed(2)]),
      chunks: [{ text: w.slice(0, h).join(' '), s, e: +(s + (h * 1.2) / w.length).toFixed(2) }, { text: w.slice(h).join(' '), s: +(s + (h * 1.2) / w.length).toFixed(2), e }],
    };
  });
}
let sentences = makeSentences(5);
const quizText = ['What colour is Pip?', 'Where does Pip live?', 'Where does Pip run every morning?', 'What does Pip play with?', 'What does Pip find?', 'What is the pumpkin like?',
  'How does Pip bring it home?', 'Who says Pip is strong?', 'Which animal is Pip?', 'Which colour is NOT in the story?', 'Why is the pumpkin like the sun?', 'What is the forest like?'];
let pack = {
  schema_version: 1, key: 'L1_Feb_04', title: 'Pip the Fox', level: 1, month: 'Feb', num: 4, slow: 0.85, sentences, status: 'approved', source: 'imported',
  extra: {
    quiz: quizText.map((q, i) => ({ q, a: [`right ${i}`, `wrong a${i}`, `wrong b${i}`, `wrong c${i}`], s: i % sentences.length })),
    fix: [
      [{ s: 0, word: 'red', fake: 'blue', opts: ['red', 'green', 'pink'] }, { s: 2, word: 'blue', fake: 'pink', opts: ['blue', 'red', 'black'] }, { s: 5, word: 'round', fake: 'square', opts: ['round', 'flat', 'tall'] }],
      [{ s: 1, word: 'green', fake: 'purple', opts: ['green', 'red', 'grey'] }, { s: 3, word: 'yellow', fake: 'brown', opts: ['yellow', 'blue', 'white'] }, { s: 6, word: 'nose', fake: 'tail', opts: ['nose', 'foot', 'hand'] }],
    ],
  },
};
function setNp(np) { sentences = makeSentences(np); pack.sentences = sentences; pack.extra.quiz.forEach((q, i) => { q.s = i % sentences.length; }); }
// R2L-LIVE-LADDER: the optional files of a story (retell.json + voice r1..r5.mp3, map.json). Flip these to test "a file is missing".
const FILES = { retell: true, clips: true, map: true, talk: true, failKey: '' };
// R2L-LIVE-MAKE: talk.json (step 7). FILES.talk: true = good, false = 404, 'bad' = a file that does not pass parseTalk.
const TALK = { v: 1,
  metoo: [{ frame: 'My ___ likes ___.', example: 'My mom likes cats.' }, { frame: 'I like to eat ___.', example: 'I like to eat noodles.' }],
  whatif: ['What if Pip had wings?', 'What if the pumpkin could talk?'],
  seat: { who: 'Pip', vi: '', qs: ['What do you like to do?', 'Where do you run every day?', 'Who do you play with?'] } };
const RETELL = { v: 1, lines: [
  { say: 'First, Pip is a little red fox.', keys: ['fox'] }, { say: 'Then, Pip runs to the blue river.', keys: ['river'] }, { say: 'After that, he plays with a yellow frog.', keys: ['frog'] },
  { say: 'Next, he finds a big orange pumpkin.', keys: ['pumpkin'] }, { say: 'In the end, Pip rolls it home.', keys: ['rolls', 'home'] }] };
const MAP = { v: 1, boxes: [{ q: 'Who?', a: 'Pip the fox' }, { q: 'What happens?', a: 'Pip finds a big pumpkin.' }, { q: 'How does it end?', a: 'Pip rolls it home.' }] };
const stories = [
  { key: 'L1_Feb_04', title: 'Pip the Fox', level: 1, month: 'Feb', num: 4, status: 'approved', approved_at: '2026-12-09T08:00:00Z' },
  { key: 'L1_Feb_05', title: 'The Brave Pumpkin', level: 1, month: 'Feb', num: 5, status: 'draft' },
  { key: 'L1_Feb_06', title: 'Mama Fox Cooks', level: 1, month: 'Feb', num: 6, status: 'draft' },
  { key: 'L1_Feb_09', title: 'Night in the Forest', level: 1, month: 'Feb', num: 9, status: 'none' },
  { key: 'L1_Jan_28', title: 'A Walk by the River', level: 1, month: 'Jan', num: 28, status: 'approved', approved_at: '2026-12-08T08:00:00Z' },
];
const classes = [{ id: 'c1', name: 'Level 1 · Tối thứ 2', students: [{ code: 'A', homework: { tasks: [{ type: 'osad_video', story_key: 'L1_Feb_04' }] } }] }];

function makeAssets() {
  const f = n => path.join(tmp, n), ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
  ff('-f', 'lavfi', '-i', 'sine=frequency=330:duration=20', '-ac', '1', '-ar', '44100', '-b:a', '64k', f('a100.mp3'));
  ff('-i', f('a100.mp3'), '-filter:a', 'atempo=0.85', '-ac', '1', f('a85.mp3'));
  const colours = ['0xe8554e', '0xf5a623', '0x7ed321', '0x4a90e2', '0x9b59b6'];
  ff(...colours.flatMap(c => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x900:d=1`]), '-filter_complex', 'hstack=inputs=5', '-frames:v', '1', '-q:v', '5', f('pic.jpg'));
  ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-ac', '1', '-ar', '44100', '-b:a', '32k', f('r.mp3'));
  return { a100: fs.readFileSync(f('a100.mp3')), a85: fs.readFileSync(f('a85.mp3')), pic: fs.readFileSync(f('pic.jpg')), clip: fs.readFileSync(f('r.mp3')) };
}

// ---------- tiny static server for dist ----------
function serveDist() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file = file + '/index.html';
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}

// ---------- API stub (route interception) ----------
async function stubApi(context, assets, { holdAssets = null, approveReply = null, log = [] } = {}) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // The real Fredoka when OSAD_FONT_DIR holds fredoka-500/600/700.ttf (so wide names are measured in the real font); else no font, as before.
  const fontDir = process.env.OSAD_FONT_DIR;
  await context.route('**/fonts.g*/**', r => {
    const u = new URL(r.request().url());
    if (!fontDir) return r.abort();
    if (u.hostname === 'fonts.googleapis.com') return r.fulfill({ status: 200, contentType: 'text/css', body: [500, 600, 700].map(w => `@font-face{font-family:Fredoka;font-weight:${w};src:url(https://fonts.gstatic.com/f/fredoka-${w}.ttf) format('truetype')}`).join('\n') });
    const f = path.join(fontDir, path.basename(u.pathname));
    return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'font/ttf', body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*' } }) : r.abort();
  });
  await context.route('**/api/admin/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    log.push(route.request().method() + ' ' + p + u.search);
    if (p === '/api/admin/classes') return json(route, { ok: true, classes });
    if (p === '/api/admin/osad-games') {
      const lv = u.searchParams.get('level'), mo = u.searchParams.get('month');
      return json(route, { ok: true, stories: stories.filter(s => (!lv || String(s.level) === lv) && (!mo || s.month === mo)) });
    }
    let m = p.match(/^\/api\/admin\/osad-games\/([^/]+)\/asset\/(.+)$/);
    if (m && m[2] === 'retell.json') return FILES.retell ? json(route, RETELL) : route.fulfill({ status: 404, body: 'nf' });
    if (m && m[2] === 'talk.json') return FILES.talk ? json(route, FILES.talk === 'bad' ? { ...TALK, whatif: ['Why?'] } : TALK) : route.fulfill({ status: 404, body: 'nf' });
    if (m && m[2] === 'map.json') return FILES.map ? json(route, MAP) : route.fulfill({ status: 404, body: 'nf' });
    if (m && /^r\d+\.mp3$/.test(m[2])) return FILES.clips ? route.fulfill({ status: 200, contentType: 'audio/mpeg', body: assets.clip }) : route.fulfill({ status: 404, body: 'nf' });
    if (m) {
      if (holdAssets && m[2] === 'a100.mp3') await holdAssets;
      const body = m[2] === 'a100.mp3' ? assets.a100 : m[2] === 'a85.mp3' ? assets.a85 : assets.pic;
      return route.fulfill({ status: 200, contentType: m[2] === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body });
    }
    m = p.match(/^\/api\/admin\/osad-games\/([^/]+)\/approve$/);
    if (m) return approveReply ? approveReply(route, json) : json(route, { ok: true, status: 'approved', approved_at: '2026-12-09T10:00:00Z', warnings: [] });
    m = p.match(/^\/api\/admin\/osad-games\/([^/]+)$/);
    if (m && FILES.failKey === m[1]) return json(route, { ok: false }, 500);
    if (m) {
      const s = stories.find(x => x.key === m[1]) || stories[0];
      const pk = { ...pack, key: s.key, title: s.title, num: s.num, month: s.month };
      return json(route, { ok: true, key: s.key, status: s.status, ...(s.status === 'approved' ? { approved: pk } : { draft: { ...pk, status: 'draft' } }), checks: s.status === 'draft' ? [{ level: 'warn', item: 'quiz.2', msg_vi: 'Câu đếm: máy không tự đếm được, thầy kiểm tra lại.' }] : [] });
    }
    return json(route, { ok: false }, 404);
  });
}

const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const st = page => page.evaluate(() => window.__state());
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The old fixed order. The setup screen picks a random line-up; the tests pin this one through the window.__lineup hook (or pass their own).
const OLD_ORDER = ['listen', 'pic', 'tiles', 'fix', 'echo', 'retell'];
async function newPage(browser, assets, base, { size = { width: 1280, height: 720 }, init = null, stub = {}, lineup = OLD_ORDER, ladder = null, last = null } = {}) {
  const context = await browser.newContext({ viewport: size });
  await context.addInitScript(() => { window.MUTE = true; });
  if (lineup) await context.addInitScript(l => { window.__lineup = l; }, lineup);
  if (ladder) await context.addInitScript(l => { window.__ladder = l; }, ladder);
  if (last) await context.addInitScript(l => { if (!localStorage.getItem('osad-live-ladder-last')) localStorage.setItem('osad-live-ladder-last', JSON.stringify(l)); }, last);
  if (init) await context.addInitScript(init);
  await stubApi(context, assets, stub);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, base };
}
const click = (page, act, extra = '') => page.locator(`[data-act="${act}"]${extra}`).first().click();
const startedPage = async (page, base) => {
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  await click(page, 'start');
  await page.waitForFunction(() => window.__state().round === 1);
};
const expectScores = async (page, want, why) => assert.deepEqual((await st(page)).scores, want, why);

// ---------- AC6 ----------
async function ac6(browser, assets, base) {
  const out = [];
  const ok = m => { out.push('PASS ' + m); console.log('PASS ' + m); };
  let release; const hold = new Promise(r => { release = r; });
  const { context, page, errors } = await newPage(browser, assets, base, { stub: { holdAssets: hold } });
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start');
  await sleep(400);
  assert.equal(await page.locator('#start').isDisabled(), true, 'Start is disabled while the assets are still loading');
  assert.equal((await st(page)).ready, false);
  ok('Start is disabled until the assets have loaded');
  release();
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  assert.equal((await st(page)).ready, true);
  assert.match(await page.locator('#ready').innerText(), /Đã tải xong tiếng và tranh/);
  ok('Start is enabled after all 3 assets loaded and decoded');
  assert.ok(await page.locator('.story.sel').count(), 'this-week story selected from the class homework');
  await click(page, 'start');
  await page.waitForFunction(() => window.__state().round === 1);
  assert.equal(await page.locator('header, footer, nav').count(), 0, 'no site header/footer/nav on the live screen');
  await context.setOffline(true);
  ok('Start pressed; network switched OFF for the rest of the game');

  // round 1: let the whole story play once at normal speed
  await click(page, 'speed', '[data-v="fast"]');
  await page.waitForFunction(() => window.__state().listened === 1, null, { timeout: 40000 });
  ok('Round 1: the story played to the end, listened=1');
  await click(page, 'next-round');

  // round 2
  await page.waitForFunction(() => window.__state().round === 2);
  await page.keyboard.press('1'); await expectScores(page, [10, 0, 0, 0], 'key 1 = +10 to team 1');
  await page.keyboard.press('2'); await expectScores(page, [10, 0, 0, 0], 'a second tap on the same unit does nothing');
  await click(page, 'r2-reveal'); assert.ok(await page.locator('.tile2.right').count());
  await click(page, 'r2-next');
  await click(page, 'team', '[data-t="2"]'); await expectScores(page, [10, 0, 10, 0], 'team button +10');
  await click(page, 'r2-next'); // "Next" without a team = nobody
  await expectScores(page, [10, 0, 10, 0], 'nobody: no change');
  ok('Round 2: key and click scoring, reveal, next, nobody');
  await click(page, 'next-round');

  // round 3: 5 tiles, expected scores tracked with the engine's own surprise maths
  await page.waitForFunction(() => window.__state().round === 3);
  let scores = [10, 0, 10, 0], turn = 0, wrongDone = false, rightDone = false;
  assert.equal(await page.locator('.tile').count(), 16, '12 questions + 4 surprises');
  for (let n = 0; n < 5; n++) {
    if (n === 3) { // reload mid-round, back online, then offline again
      const before = await st(page);
      await context.setOffline(false);
      await page.reload();
      await page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
      assert.deepEqual((await st(page)).scores, before.scores, 'scores restored after reload');
      assert.equal((await st(page)).round, 3);
      assert.deepEqual((await st(page)).tilesUsed, before.tilesUsed);
      await click(page, 'resume');
      await page.waitForSelector('.board');
      await context.setOffline(true);
      assert.deepEqual(await st(page), before, 'the whole state is identical after reload + Continue');
      ok('Reload mid-round restored round, scores, turn and used tiles');
    }
    await page.locator('.tile[data-act="tile"]').first().click();
    if (await page.locator('.qtxt').count()) {
      if (!rightDone) { await page.keyboard.press('r'); scores[turn] += 10; rightDone = true; }
      else { // wrong, then another team tries and is right: +5
        await page.keyboard.press('w'); const t = (turn + 1) % 4;
        await page.keyboard.press(String(t + 1)); await page.keyboard.press('r'); scores[t] += 5; wrongDone = true;
      }
    } else {
      const label = await page.locator('.sp-big b').innerText();
      const kind = { 'Nhân đôi!': 'double', 'Lấy 5!': 'steal5', 'Tặng 5!': 'give5', 'Đổi điểm!': 'swap' }[label];
      if (kind === 'double') scores = applySurprise(scores, turn, kind);
      else { const t = (turn + 1) % 4; await page.keyboard.press(String(t + 1)); scores = applySurprise(scores, turn, kind, t); }
      await click(page, 'r3-ok');
    }
    turn = (turn + 1) % 4;
    const s = await st(page);
    assert.deepEqual(s.scores, scores, `tile ${n + 1}: scores`);
    assert.equal(s.turn, turn, 'turn rotates');
    assert.equal(s.tilesUsed.length, n + 1);
  }
  assert.ok(rightDone);
  ok('Round 3: 5 tiles (right, wrong+retry, surprises) scored exactly as the engine says; turns rotate');
  await click(page, 'next-round');

  // round 4
  await page.waitForFunction(() => window.__state().round === 4);
  await page.waitForFunction(() => /blue fox/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space');
  await page.waitForSelector('.opts4');
  await page.locator('.o[data-o="red"]').click(); // no team yet
  assert.ok(await page.locator('.msg[role="alert"]').count(), 'asks for a team first, in Vietnamese');
  await expectScores(page, scores, 'no team = no points');
  await page.keyboard.press('2');
  await page.locator('.o[data-o="green"]').click(); await expectScores(page, scores, 'a wrong word gives no points');
  await page.locator('.o[data-o="red"]').click(); scores[1] += 10;
  await expectScores(page, scores, 'right word +10'); assert.equal((await st(page)).found, 1);
  await page.keyboard.press('Space'); // keep reading
  await page.waitForFunction(() => /pink/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space');
  await page.keyboard.press('1'); await page.locator('.o[data-o="blue"]').click(); scores[0] += 10;
  await expectScores(page, scores); assert.equal((await st(page)).found, 2);
  await click(page, 'r4-set', '[data-v="1"]');
  assert.equal((await st(page)).found, 0, 'set 2 starts at 0');
  await page.waitForFunction(() => /purple/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space'); await page.keyboard.press('3'); await page.locator('.o[data-o="green"]').click(); scores[2] += 10;
  await expectScores(page, scores); assert.equal((await st(page)).found, 1);
  ok('Round 4: STOP by key, team then word, wrong word free, found counts, set 2');
  await click(page, 'next-round');

  // round 5
  await page.waitForFunction(() => window.__state().round === 5);
  await page.waitForSelector('#line');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('4'); scores[3] += 5; await expectScores(page, scores, 'Echo +5');
  await page.waitForSelector('.tbox', { timeout: 8000 }); // the "Your turn" gap bar
  assert.match(await page.locator('.turn-say').innerText(), /Your turn/);
  await click(page, 'r5-auto');
  ok('Round 5: arrow keys move sentence, +5 to a team, "Your turn" gap shown');
  await click(page, 'next-round');

  // round 6
  await page.waitForFunction(() => window.__state().round === 6);
  let t6 = (await st(page)).turn;
  await page.keyboard.press('r'); scores[t6] += 10; t6 = (t6 + 1) % 4; await expectScores(page, scores, 'retell +10');
  await click(page, 'r6-award', '[data-p="5"]'); scores[t6] += 5; t6 = (t6 + 1) % 4; await expectScores(page, scores, 'retell +5');
  for (let i = 0; i < 3; i++) await click(page, 'r6-skip');
  await page.waitForSelector('.line:has-text("Kể xong rồi")');
  ok('Round 6: +10, +5, skip through all 5 pictures');
  await click(page, 'next-round');
  await page.waitForSelector('.stage.end');
  assert.equal((await st(page)).stage, 'end');
  const txt = await page.locator('.stage.end').innerText();
  assert.match(txt, /Đội .+ thắng!|Hoà rồi!/);
  assert.match(txt, /Lần sau giảng lại/i);
  assert.match(txt, /right 0|wrong|đáp án: right/, 'a missed question is listed');
  assert.match(txt, /chưa ai tìm ra/, 'fix words nobody found are listed');
  assert.match(txt, /Coach Felix tặng 💎 bằng tay/);
  const podiumScores = (await page.locator('.step .pts').allInnerTexts()).map(Number).sort((a, b) => b - a);
  assert.deepEqual(podiumScores, [...scores].sort((a, b) => b - a), 'podium shows the final scores');
  ok('End screen: podium, missed list, 💎 note; the game finished with the network OFF');
  assert.deepEqual(errors, [], 'no page errors');
  await context.close();

  // sessionStorage throwing
  const blocked = await newPage(browser, assets, base, { init: () => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('blocked'); } });
  } });
  await startedPage(blocked.page, base);
  await blocked.page.keyboard.press('Space');
  await click(blocked.page, 'next-round');
  await blocked.page.waitForFunction(() => window.__state().round === 2);
  await blocked.page.keyboard.press('1');
  assert.deepEqual((await st(blocked.page)).scores, [10, 0, 0, 0]);
  await blocked.page.reload();
  await blocked.page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  assert.equal((await st(blocked.page)).round, 0, 'with storage blocked a reload starts fresh instead of crashing');
  assert.deepEqual(blocked.errors, [], 'no errors with sessionStorage throwing');
  ok('With sessionStorage throwing the game still works (and a reload does not crash)');
  await blocked.context.close();
  return out;
}


// ---------- NP 4 / NP 6, surprises OFF x reload ----------
async function variants(browser, assets, base) {
  for (const np of [4, 6]) {
    setNp(np);
    const { context, page, errors } = await newPage(browser, assets, base);
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'opt', '[data-o="surprises"]');
    await click(page, 'start');
    await page.waitForFunction(() => window.__state().round === 1);
    await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 2);
    assert.equal(await page.locator('.tile2').count(), np, `round 2 shows ${np} numbered pictures`);
    await page.keyboard.press('1');
    await click(page, 'next-round');
    await page.waitForSelector('.board');
    assert.equal(await page.locator('.tile').count(), 12, 'surprises OFF: 12 tiles, no surprise');
    await page.locator('.tile[data-act="tile"]').first().click();
    await page.keyboard.press('r');
    await page.locator('.tile[data-act="tile"]').first().click(); // left open on purpose
    const before = await st(page);
    await page.reload();
    await page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
    await click(page, 'resume');
    await page.waitForSelector('.qtxt');
    assert.deepEqual(await st(page), before, `NP ${np}, surprises off: state identical after reload`);
    assert.equal(await page.locator('.tile').count(), 12);
    await page.keyboard.press('r'); await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 4);
    await click(page, 'next-round'); await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 6);
    assert.equal(await page.locator('.prog i').count(), np, `round 6 has ${np} pictures`);
    for (let i = 0; i < np; i++) await page.keyboard.press('r');
    await click(page, 'next-round');
    await page.waitForSelector('.stage.end');
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`PASS NP=${np} story, surprises OFF, reload mid-round: rounds 2 and 6 and the end screen work`);
    await context.close();
  }
  setNp(5);
}

// ---------- AC8 screenshots ----------
async function shots(browser, assets, base, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const names = [];
  for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 768]]) {
    const { context, page } = await newPage(browser, assets, base, { size: { width: w, height: h } });
    const snap = async n => { const f = `live-${n}-${w}x${h}.png`; await page.screenshot({ path: path.join(dir, f) }); names.push(f); };
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await sleep(300); await snap('setup');
    await click(page, 'start');
    await page.waitForSelector('#line .ck.on', { timeout: 8000 }); await snap('listen');
    await click(page, 'next-round'); await click(page, 'next-round');
    await page.waitForSelector('.board');
    const resolveSurprise = async () => { // pick a target that is not the team on turn, then close the card
      const lab = await page.locator('.sp-big b').innerText();
      if (!/Double/.test(lab)) await page.keyboard.press(String(((await st(page)).turn + 1) % 4 + 1));
      await click(page, 'r3-ok');
    };
    let scored = 0;
    while (true) { // a few scored tiles first, then leave a question open
      await page.locator('.tile[data-act="tile"]').first().click();
      if (await page.locator('.qtxt').count()) { if (scored >= 4) break; await page.keyboard.press('r'); scored++; }
      else await resolveSurprise();
    }
    await click(page, 'r3-show'); await snap('tiles');
    await click(page, 'r3-nobody').catch(() => {}); await page.keyboard.press('w'); await click(page, 'r3-nobody');
    await click(page, 'next-round');
    await page.waitForFunction(() => /pink/.test(document.querySelector('.s.now')?.textContent || ''), null, { timeout: 15000 });
    await page.keyboard.press('Space'); await page.keyboard.press('2'); await sleep(200); await snap('fix');
    await click(page, 'next-round'); await sleep(2500); await snap('echo');
    await click(page, 'next-round'); await sleep(200); await snap('retell');
    for (let i = 0; i < 5; i++) await click(page, 'r6-award', '[data-p="10"]');
    await click(page, 'next-round'); await page.waitForSelector('.stage.end'); await sleep(200); await snap('end');
    await context.close();
  }
  for (const [w, h] of [[1280, 800], [768, 1024]]) {
    const { context, page } = await newPage(browser, assets, base, { size: { width: w, height: h } });
    await page.goto(base + '/admin/osad-games');
    await page.waitForSelector('.row');
    await page.locator('.row', { hasText: 'The Brave Pumpkin' }).click();
    await page.waitForSelector('.q');
    await sleep(400);
    const f = `admin-${w}x${h}.png`; await page.screenshot({ path: path.join(dir, f) }); names.push(f);
    await context.close();
  }
  console.log('Screenshots:\n' + names.map(n => '  ' + path.join(dir, n)).join('\n'));
}


async function npShots(browser, assets, base, dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const np of [4, 6]) {
    setNp(np);
    const { context, page } = await newPage(browser, assets, base);
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1);
    await click(page, 'next-round'); await page.waitForSelector('.tile2'); await sleep(300);
    await page.screenshot({ path: path.join(dir, `live-r2-np${np}-1280x720.png`) });
    await click(page, 'next-round'); await click(page, 'next-round'); await click(page, 'next-round'); await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 6); await sleep(300);
    await page.screenshot({ path: path.join(dir, `live-r6-np${np}-1280x720.png`) });
    await context.close();
  }
  setNp(5);
}

// ====================== 1 kid against the Monster (R2L-OSAD-LIVE-SOLO) ======================
// Seed and clock are fixed (Date.now), so the test can work out, with the engine's own functions, which picture, tile and answer is right.
const FIXED = 1700000000123, SEED = (FIXED % 900000) + 1;
const fixNow = () => { Date.now = () => 1700000000123; };
const range = n => Array.from({ length: n }, (_, i) => i);
const nPanels = () => Math.max(...sentences.map(s => s.si)) + 1;
const plan = {
  units: () => buildUnits(sentences),
  queue: () => shuffleSeeded(plan.units().map((_, i) => i), mixSeed(SEED, 'r2queue', 0)),
  rightPos: k => shuffleSeeded(range(nPanels()), mixSeed(SEED, 'r2panels', k)).indexOf(plan.units()[plan.queue()[k]].si) + 1, // 1-based, as the key and the badge
  board: surprises => tileBoard(pack.extra.quiz.length, { surprises, seed: SEED }),
  correct: qi => answerOrder(pack.extra.quiz[qi].a, mixSeed(SEED, 'answers', qi)).findIndex(a => a.correct),
};
const FORBIDDEN = /các con|cả lớp|đội|\bteams?\b/i;
const noTeamWords = async (page, where) => { const t = await page.locator('#app').innerText(); assert.doesNotMatch(t, FORBIDDEN, `${where}: no team words in the 1-kid game`); };

async function startSolo(page, base, { name = 'Minh', surprises = false, timer = false } = {}) {
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  await click(page, 'teams-n', '[data-n="1"]');
  await page.fill('input[data-kid]', name);
  if (surprises === false) await click(page, 'opt', '[data-o="surprises"]');
  if (timer) await click(page, 'opt', '[data-o="timer"]');
  await click(page, 'start');
  await page.waitForFunction(() => window.__state().round === 1);
}
const toRound = async (page, r) => { while ((await st(page)).round < r) { await click(page, 'next-round'); await sleep(60); } };
const tileNo = (board, pred) => board.find(pred).no;
const mood = async page => (await st(page)).mood;
const sayText = async page => (await page.locator('.say').count()) ? (await page.locator('.say').innerText()).replace(/\s+/g, ' ') : '';

// Where something is on screen: nothing cut off, nothing outside the picture, every target big enough.
async function layoutCheck(page, label) {
  const bad = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight, out = [];
    if (document.documentElement.scrollWidth > W + 1 || document.documentElement.scrollHeight > H + 1) out.push('the page scrolls');
    document.querySelectorAll('#app *').forEach(el => {
      if (el.classList.contains('conf') || el.classList.contains('dim') || el.closest('.pc') && el.tagName === 'IMG') return;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
      if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) out.push(`outside: ${el.tagName}.${String(el.className.baseVal ?? el.className)} ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
      if (el.tagName === 'BUTTON' && !el.closest('.speed, .setsw') && Math.min(r.width, r.height) < (el.matches('.lu .swap') ? 43.9 : 51.5)) out.push(`small target: ${el.className} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    document.querySelectorAll('.q, .panel, .right-card, .box, .text, .lcol').forEach(el => { if (el.scrollHeight > el.clientHeight + 1) out.push('cut off: ' + el.className); });
    return out.slice(0, 8);
  });
  if (bad.length && process.env.OSAD_FAILSHOT) await page.screenshot({ path: path.join(process.env.OSAD_FAILSHOT, label.replace(/\W+/g, '_') + '.png') });
  assert.deepEqual(bad, [], `${label}: layout`);
}

// ---------- the whole 1-kid game, with the network off after Start ----------
async function soloMain(browser, assets, base, ok) {
  const { context, page, errors } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh', surprises: false });
  await context.setOffline(true);
  await click(page, 'speed', '[data-v="fast"]'); // normal speed for the voice: round 4 reaches its end sooner
  let s = await st(page);
  assert.equal(s.solo, true); assert.deepEqual(s.teams, ['Minh', 'Quái vật']); assert.deepEqual(s.scores, [0, 0]); assert.equal(s.mood, 'calm');
  assert.ok((await page.locator('.team.t1.turn').count()) === 1 && (await page.locator('.team.mn').count()) === 1, 'top bar: the kid (marked) and the Monster');
  await noTeamWords(page, 'round 1');
  ok('Solo setup, Start with the network off; the bar shows the kid and the Monster');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().round === 2);

  // ---- round 2: one answer per sentence
  let sc = [0, 0];
  const pos0 = plan.rightPos(0), wrong0 = pos0 === 1 ? 2 : 1;
  await page.keyboard.press(String(wrong0)); sc = [0, 5];
  await expectScores(page, sc, 'wrong picture: Monster +5');
  assert.equal(await mood(page), 'yum'); assert.match(await sayText(page), /Măm măm! \+5 Sai rồi, quái vật được điểm/);
  assert.equal(await page.locator('.pc.right').count(), 1); assert.equal(await page.locator('.pc.faded').count(), 1, 'the tapped one fades, the right one has the green frame');
  assert.equal(await page.locator('.pc.right.faded').count(), 0);
  await page.keyboard.press(String(pos0)); await page.keyboard.press(String(wrong0));
  await page.evaluate(() => document.querySelectorAll('.pc').forEach(b => b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))));
  await expectScores(page, sc, 'taps after the answer give nothing (key, key, raw taps)');
  assert.match(await page.locator('.r2txt').innerText(), /\w/, 'the sentence text shows after the answer');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelectorAll('.pc[disabled]').length === 0);
  assert.equal(await mood(page), 'calm', 'the Monster calms down when the next sentence opens');
  const pos1 = plan.rightPos(1);
  await page.locator('.pc').nth(pos1 - 1).dblclick(); sc = [10, 5];
  await expectScores(page, sc, 'right picture +10, a double tap pays once');
  assert.equal(await mood(page), 'ouch'); assert.match(await sayText(page), /Ui da! Minh \+10/);
  await click(page, 'r2-next');
  await page.waitForFunction(() => document.querySelectorAll('.pc[disabled]').length === 0);
  assert.match(await page.locator('[data-act="r2-skip"]').innerText(), /Bỏ qua/);
  await click(page, 'r2-skip'); sc = [10, 10];
  await expectScores(page, sc, 'skip: Monster +5');
  assert.match(await sayText(page), /Bỏ qua, quái vật được điểm/);
  assert.equal(await page.locator('.pc.right').count(), 1); assert.equal(await page.locator('.pc.faded').count(), 0, 'skip shows the right picture, nothing fades');
  await page.keyboard.press('1'); await page.keyboard.press('2'); await expectScores(page, sc, 'a tap after skip gives nothing');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.pc[disabled]').length === 0);
  await page.locator('.pc').nth(plan.rightPos(3) - 1).click(); sc = [20, 10];
  await expectScores(page, sc, 'right again +10');
  await noTeamWords(page, 'round 2');
  ok('Round 2: right +10, wrong/skip +5 for the Monster, one answer per sentence, calm on the next sentence, keys 1-6, Enter and arrow go on');

  // ---- round 3: tiles with one column of answers
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().round === 3);
  const b = plan.board(false);
  assert.equal(await page.locator('.tile').count(), 12);
  const open = async no => { await page.locator(`.tile[data-no="${no}"]`).click(); await page.waitForSelector('.q'); };
  await open(1);
  assert.equal(await page.locator('[data-act="r3-show"], [data-act="r3-right"], [data-act="r3-wrong"]').count(), 0, 'no Show answer and no Right/Wrong buttons in solo');
  assert.equal(await page.locator('.qhead .team').count(), 0, "no 's turn chip");
  assert.equal(await page.locator('.a').count(), 4);
  const c1 = plan.correct(b[0].qi);
  await page.locator('.a').nth(c1).click(); sc = [30, 10];
  await expectScores(page, sc, 'tile 1 right +10');
  assert.equal(await page.locator('.a.right').count(), 1);
  await page.keyboard.press('a'); await page.keyboard.press('1'); await expectScores(page, sc, 'no points after the tile is decided');
  await page.evaluate(() => document.querySelectorAll('.a').forEach(x => x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))));
  await expectScores(page, sc, 'raw taps after the tile is decided');
  assert.match(await page.locator('[data-act="r3-back"]').innerText(), /Về bảng ô/);
  await page.keyboard.press('Enter'); await page.waitForSelector('.board:not(.dimmed)');
  assert.equal((await page.locator('.tile.ok').first().innerText()).trim(), '✓');
  // tile 2: first wrong gives one more chance
  const c2 = plan.correct(b[1].qi), w2 = c2 === 0 ? 1 : 0;
  await open(2);
  await page.locator('.a').nth(w2).click();
  await expectScores(page, sc, 'first wrong: nothing paid yet');
  assert.match(await page.locator('.who .again').innerText(), /Còn một cơ hội! \+5/);
  assert.equal(await page.locator('.a.wrong').count(), 1);
  await page.keyboard.press('abcd'[w2]); await expectScores(page, sc, 'the same wrong answer twice is not a second try');
  await page.locator('.a').nth(c2).click(); sc = [35, 10];
  await expectScores(page, sc, 'right at the second try +5');
  await click(page, 'r3-back');
  // tile 3: wrong twice, Monster +10
  const c3 = plan.correct(b[2].qi), ws = range(4).filter(i => i !== c3);
  await open(3);
  await page.locator('.a').nth(ws[0]).click(); await page.keyboard.press('abcd'[ws[1]]); sc = [35, 20];
  await expectScores(page, sc, 'wrong twice: Monster +10');
  assert.equal(await mood(page), 'yum'); assert.match(await sayText(page), /Măm măm! \+10 Sai 2 lần, quái vật được điểm/);
  assert.equal(await page.locator('.a.right').count(), 1); assert.equal(await page.locator('.a.wrong').count(), 2);
  await page.keyboard.press('b'); await expectScores(page, sc, 'no more points after the tile is decided');
  await page.keyboard.press('Enter'); await page.waitForSelector('.board:not(.dimmed)');
  assert.equal(await mood(page), 'yum', 'the Monster stays until the next tile opens');
  assert.match(await page.locator('.tile.no').first().innerText(), /✗ 👾/);
  assert.deepEqual((await st(page)).tilesUsed, [1, 2, 3]);
  await open(4);
  assert.equal(await mood(page), 'calm', 'a new tile opens: the Monster calms down');
  await page.keyboard.press('Enter'); // nothing decided yet: Enter does not skip the question
  assert.equal((await st(page)).tilesUsed.length, 3);
  await noTeamWords(page, 'round 3');
  ok('Round 3: right +10 / second try +5 / wrong twice Monster +10, tiles marked ✓ and ✗ 👾, A-D and 1-4 keys, Enter, nothing paid twice');
  // leave the open tile 4 (undecided) behind by deciding it right
  await page.locator('.a').nth(plan.correct(b[3].qi)).click(); sc = [45, 20];
  await expectScores(page, sc, 'tile 4 right'); await click(page, 'r3-back');
  await click(page, 'next-round');

  // ---- round 4: the Monster is paid once per set for words nobody caught
  await page.waitForFunction(() => window.__state().round === 4);
  await page.waitForFunction(() => /blue fox/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space');
  await page.waitForSelector('.opts4');
  assert.equal(await page.locator('.teams2, .teams2 .btn').count(), 0, 'no choosing a team in solo');
  await page.locator('.o[data-o="green"]').click(); await expectScores(page, sc, 'a wrong word costs nothing');
  await page.locator('.o[data-o="red"]').click(); sc = [55, 20];
  await expectScores(page, sc, 'right word +10 for the kid'); assert.equal((await st(page)).found, 1);
  await page.keyboard.press('Space'); // keep reading, let the voice reach the end of set 1
  await page.waitForSelector('.verdict', { timeout: 60000 });
  sc = [55, 30];
  await expectScores(page, sc, 'the voice reached the end: 2 missed words, Monster +10');
  assert.match(await page.locator('.verdict').innerText(), /Măm măm! \+10\s+Còn 2 chữ sai chưa bắt được/);
  assert.equal(await page.locator('.fake').count(), 2); assert.equal(await page.locator('.fixed').count(), 3, 'the missed words are red with the right word beside them');
  assert.equal(await page.locator('.stop').isDisabled(), true, 'a closed set gives no more points');
  // reload on the closed set: nothing is paid again
  const before4 = await st(page);
  await page.context().setOffline(false);
  await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
  assert.deepEqual((await st(page)).scores, sc); await click(page, 'resume'); await page.context().setOffline(true);
  assert.deepEqual(await st(page), before4, 'state identical after reload');
  await sleep(1200); await expectScores(page, sc, 'reload does not pay again');
  // the set that is already open is tapped again: nothing changes (it used to restart the set)
  await click(page, 'r4-set', '[data-v="0"]'); await sleep(900);
  await expectScores(page, sc, 'a tap on the open set pays nothing');
  assert.match(await page.locator('.verdict').innerText(), /Măm măm! \+10/, 'the closed set is still shown closed');
  assert.equal(await page.locator('.stop').isDisabled(), true);
  // set 2: leave it after 3 sentences were read to their end (1 missed word in them), then back to set 1 and set 2 again
  await click(page, 'r4-set', '[data-v="1"]');
  await page.waitForFunction(() => /brown/.test(document.querySelector('.s.now')?.textContent || ''), null, { timeout: 30000 });
  await click(page, 'r4-set', '[data-v="0"]'); sc = [55, 35];
  await expectScores(page, sc, 'switching away pays the 1 missed word of set 2, once');
  await click(page, 'r4-set', '[data-v="1"]'); await sleep(900); await click(page, 'r4-set', '[data-v="0"]'); await sleep(300);
  await expectScores(page, sc, 'set switch there and back pays nothing more');
  assert.match(await page.locator('.verdict').innerText(), /Măm măm! \+10/, 'set 1 shows its own closed box');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().round === 5);
  await expectScores(page, sc, 'next round after two finished sets pays nothing more, and the new round shows the new score');
  assert.equal(await page.locator('.team.mn .pts').innerText(), '35');
  ok('Round 4: kid +10 per fix, Monster +5 per missed word once per set (finish, other set, there and back, reload, next round)');

  // ---- round 5
  await page.waitForSelector('#line');
  await page.keyboard.press('1'); sc = [60, 35]; await expectScores(page, sc, 'Echo: +5 to the kid');
  assert.equal(await page.locator('.btn.tm').count(), 1);
  assert.match(await page.locator('.btn.tm').innerText(), /^☀\s*Minh \+5$/);
  await click(page, 'team', '[data-t="0"]'); sc = [65, 35]; await expectScores(page, sc);
  await page.keyboard.press('2'); await expectScores(page, sc, 'no second side to give to');
  await page.waitForSelector('.tbox', { timeout: 8000 });
  assert.match(await page.locator('.turn-say').innerText(), /Your turn!\s*· Đến lượt con!/);
  await noTeamWords(page, 'round 5');
  await click(page, 'next-round');

  // ---- round 6
  await page.waitForFunction(() => window.__state().round === 6);
  assert.match(await page.locator('.round b').innerText(), /Vòng 6 · Kể tiếp sức$/);
  assert.match(await page.locator('.turn-say').innerText(), /Minh, your turn!/);
  assert.equal((await st(page)).turn, 0);
  await click(page, 'r6-award', '[data-p="10"]'); sc = [75, 35]; await expectScores(page, sc, 'retell +10');
  assert.equal(await mood(page), 'ouch');
  await sleep(450); await click(page, 'r6-award', '[data-p="5"]'); sc = [80, 35]; await expectScores(page, sc, 'retell with a hint +5');
  await sleep(450); await click(page, 'r6-skip'); sc = [80, 40]; await expectScores(page, sc, 'skip: Monster +5');
  assert.equal(await mood(page), 'yum'); assert.match(await sayText(page), /Bỏ qua, quái vật được điểm/);
  await sleep(450); await page.locator('[data-act="r6-award"][data-p="10"]').dblclick(); sc = [90, 40];
  await expectScores(page, sc, 'a double tap pays one picture');
  await sleep(450); await page.keyboard.press('r'); sc = [100, 40]; await expectScores(page, sc, 'key R');
  await page.waitForSelector('.line:has-text("Kể xong rồi")');
  assert.match(await page.locator('.line').innerText(), /Kể xong rồi!\s*Minh kể rất hay!/);
  assert.equal(await page.locator('.den').count(), 1);
  await noTeamWords(page, 'round 6');
  ok('Round 5 (one button, +5) and round 6 (Retell, +10, +5 with a hint, skip = Monster +5, double tap pays once)');
  await click(page, 'next-round');
  await page.waitForSelector('.stage.end');
  assert.equal((await st(page)).stage, 'end');
  assert.match(await page.locator('.stage.end h1').innerText(), /^Minh thắng Quái vật!$/);
  assert.equal(await page.locator('.crown').count(), 1); assert.equal(await page.locator('.conf').count() > 0, true, 'crown and confetti when the kid wins');
  assert.equal(await page.locator('.rematch').count(), 0);
  assert.match(await page.locator('.right-card').innerText(), /Vòng 3 · Ô bí ẩn · đáp án/); assert.match(await page.locator('.right-card').innerText(), /Vòng 4 · Dừng lại! Sửa câu · chưa bắt được/);
  assert.doesNotMatch(await page.locator('.right-card').innerText(), /✗ \d team/);
  assert.deepEqual((await page.locator('.step .pts').allInnerTexts()).map(Number), [100, 40]);
  await noTeamWords(page, 'end');
  assert.deepEqual(errors, [], 'no page errors');
  ok('End screen: kid wins, crown, confetti, "Explain again" has the wrong-twice question and the missed word; the game finished with the network OFF');
  await context.close();
}

// ---------- the four end screens (the Monster can lose, win by little, win by a lot, draw) and Rematch ----------
async function injectEnd(page, scores) {
  const raw = await page.evaluate(() => sessionStorage.getItem('osad-live-v1'));
  const g = JSON.parse(raw); g.stage = 'end'; g.round = 6; g.scores = scores;
  await page.evaluate(v => sessionStorage.setItem('osad-live-v1', v), JSON.stringify(g));
  await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
  await click(page, 'resume'); await page.waitForSelector('.stage.end');
}
async function soloEnds(browser, assets, base, ok) {
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh' });
  await toRound(page, 3);
  const b = plan.board(false); await page.locator('.tile[data-no="1"]').click(); await page.locator('.a').nth(plan.correct(b[0].qi)).click(); await click(page, 'r3-back'); // a real missed-free state
  const cases = [
    [[120, 55], /^Minh thắng Quái vật!$/, null, 'ouch'],
    [[85, 90], /^Quái vật thắng lần này!$/, 'Quái vật thắng 5 điểm thôi. Đấu lại nhé!', 'yum'],
    [[20, 90], /^Quái vật thắng lần này!$/, 'Quái vật thắng lần này. Đấu lại nhé!', 'yum'],
    [[70, 90], /^Quái vật thắng lần này!$/, 'Quái vật thắng 20 điểm thôi. Đấu lại nhé!', 'yum'],
    [[69, 90], /^Quái vật thắng lần này!$/, 'Quái vật thắng lần này. Đấu lại nhé!', 'yum'],
    [[90, 70], /^Minh thắng Quái vật!$/, null, 'ouch'],
    [[70, 70], /^Hoà rồi!$/, 'Bằng điểm rồi. Đấu lại để phân thắng bại nhé!', 'calm'],
  ];
  for (const [sc, title, line, face] of cases) {
    await injectEnd(page, sc);
    const kidWins = sc[0] > sc[1];
    assert.match(await page.locator('.stage.end h1').innerText(), title);
    if (line) assert.equal((await page.locator('.endline').innerText()).trim(), line); else assert.equal(await page.locator('.endline').count(), 0);
    assert.equal(await page.locator('.crown').count(), kidWins ? 1 : 0, 'crown only when the kid wins');
    assert.equal(await page.locator('.conf').count() > 0, kidWins, 'confetti only when the kid wins');
    assert.equal(await page.locator('.duel .mon.' + face).count(), 1, `the Monster's face is ${face}`);
    assert.equal(await page.locator('.rematch').count(), kidWins ? 0 : 1);
    assert.equal(await page.locator('.bar [data-act="again"]').count(), kidWins ? 1 : 0, 'Play again in the header only when the kid wins');
    assert.deepEqual((await page.locator('.step .pts').allInnerTexts()).map(Number), sc);
    await noTeamWords(page, 'end ' + sc);
  }
  ok('End screens: kid wins (crown, confetti), Monster wins by 20 or less, by more, draw (boundary 20 and 21 checked)');
  // Rematch = same kid, same story, new shuffles, scores 0-0
  await injectEnd(page, [85, 90]);
  await click(page, 'again');
  await page.waitForFunction(() => window.__state().round === 1 && window.__state().stage === 'game');
  const s = await st(page);
  assert.deepEqual(s.scores, [0, 0]); assert.deepEqual(s.teams, ['Minh', 'Quái vật']); assert.equal(s.solo, true); assert.equal(s.mood, 'calm');
  assert.equal(await page.locator('.team.mn .pts').innerText(), '0');
  ok('Rematch: same kid, 0-0, back in round 1');
  // an old saved game without "solo" opens as a team game
  const raw = await page.evaluate(() => sessionStorage.getItem('osad-live-v1'));
  const g = JSON.parse(raw); delete g.solo; delete g.den;
  await page.evaluate(v => sessionStorage.setItem('osad-live-v1', v), JSON.stringify(g));
  await page.reload(); await page.waitForSelector('[data-act="resume"]'); await click(page, 'resume');
  assert.equal((await st(page)).solo, false); assert.equal(await page.locator('.team.t2').count(), 1, 'opens as a 2-team game');
  ok('A saved game without "solo" opens as a team game');
  await context.close();
}

// ---------- reload in the middle of every round: same scores, nothing paid twice ----------
async function soloReload(browser, assets, base, ok) {
  for (let r = 1; r <= 6; r++) {
    const { context, page, errors } = await newPage(browser, assets, base, { init: fixNow });
    await startSolo(page, base, { name: 'Minh' });
    await toRound(page, r);
    if (r === 2) await page.keyboard.press(String(plan.rightPos(0) === 1 ? 2 : 1));
    if (r === 3) { const b = plan.board(false); await page.locator('.tile[data-no="1"]').click(); await page.locator('.a').nth(plan.correct(b[0].qi) === 0 ? 1 : 0).click(); }
    if (r === 4) { await page.waitForFunction(() => /blue fox/.test(document.querySelector('.s.now')?.textContent || '')); await page.keyboard.press('Space'); await page.waitForSelector('.opts4'); await page.locator('.o[data-o="red"]').click(); }
    if (r === 5) await page.keyboard.press('1');
    if (r === 6) await page.keyboard.press('r');
    await sleep(250);
    const before = await st(page);
    await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
    assert.match(await page.locator('.center').innerText(), /Tiếp tục ván đang chơi\?/);
    assert.deepEqual((await st(page)).scores, before.scores, `round ${r}: scores after reload`);
    await click(page, 'resume'); await sleep(900);
    assert.deepEqual(await st(page), before, `round ${r}: the whole state is the same after reload + Continue`);
    if (r === 2) assert.equal(await page.locator('.pc[disabled]').count(), nPanels(), 'round 2: the answered sentence stays answered');
    if (r === 3) { await page.keyboard.press('abcd'[plan.correct(plan.board(false)[0].qi)]); }
    if (r === 3) assert.equal((await st(page)).scores[0], before.scores[0] + 5, 'round 3: the second try still works after the reload');
    assert.deepEqual(errors, [], `round ${r}: no page errors`);
    await context.close();
  }
  ok('Reload in the middle of each of the 6 rounds: same scores, same state, nothing paid twice');
  // the round-2 clock is not running after a reload until the sentence is played again
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh', timer: true });
  await toRound(page, 2);
  await page.waitForSelector('.tbox:not(.idle)', { timeout: 8000 });
  await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await click(page, 'resume');
  assert.equal(await page.locator('.tbox.idle').count(), 1, 'no running clock after the reload');
  await sleep(11000);
  await expectScores(page, [0, 0], 'the clock did not run out by itself');
  assert.equal(await page.locator('.pc[disabled]').count(), 0, 'the sentence is still open');
  ok('Reload while the round-2 timer runs: no clock until the sentence is played');
  await context.close();
}

// ---------- timer in round 2 ----------
async function soloTimer(browser, assets, base, ok) {
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh', timer: true });
  await toRound(page, 2);
  assert.equal(await page.locator('.tbox').count(), 1);
  await page.waitForSelector('.tbox:not(.idle)', { timeout: 8000 });
  await sleep(10500);
  await expectScores(page, [0, 5], 'time ran out: Monster +5');
  assert.match(await sayText(page), /Hết giờ, quái vật được điểm/);
  assert.equal(await page.locator('.pc.right').count(), 1);
  await page.keyboard.press('1'); await page.keyboard.press('2'); await expectScores(page, [0, 5], 'a tap after time-out gives nothing');
  await click(page, 'r2-next');
  await page.waitForSelector('.tbox:not(.idle)', { timeout: 8000 });
  await click(page, 'r2-replay');
  assert.equal(await page.locator('.tbox.idle').count(), 1, 'Play again stops the bar until the sentence has been spoken');
  await page.waitForSelector('.tbox:not(.idle)', { timeout: 8000 });
  await page.keyboard.press(String(plan.rightPos(1)));
  await expectScores(page, [10, 5], 'answered in time');
  await sleep(10800);
  await expectScores(page, [10, 5], 'an answered sentence never times out later');
  ok('Round 2 timer: 10 s starts after the sentence is spoken, 0 = too slow (Monster +5), Play again restarts it, answering stops it');
  await context.close();
}

// ---------- surprises in solo ----------
async function soloSurprises(browser, assets, base, ok, dir = null) {
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh', surprises: true });
  await toRound(page, 3);
  const b = plan.board(true);
  assert.equal(await page.locator('.tile').count(), 16);
  let sc = [0, 0], plainDone = 0;
  const sps = b.filter(t => t.kind === 'sp'), qs = b.filter(t => t.kind === 'q');
  for (let i = 0; i < sps.length; i++) {
    const t = sps[i];
    await page.locator(`.tile[data-no="${t.no}"]`).click();
    await page.waitForSelector('.note-big');
    assert.equal(await page.locator('.who .btn:not(.sun), .label').count(), 0, 'no "Which team?" step');
    const want = applySurprise(sc, 0, t.sp, 1);
    assert.deepEqual((await st(page)).scores, want, `${t.sp} at ${sc}`);
    const card = (await page.locator('.card.q').innerText()).replace(/\s+/g, ' ');
    const VI = { double: 'Nhân đôi điểm của con', steal5: 'Lấy 5 điểm của quái vật', give5: 'Tặng quái vật 5 điểm', swap: 'Đổi điểm với quái vật' };
    assert.ok(card.includes(VI[t.sp]), `${t.sp}: the card says "${VI[t.sp]}" (got: ${card})`);
    assert.doesNotMatch(card, /đội|team/i, `${t.sp}: nothing about a team on the card`);
    const dk = want[0] - sc[0], dm = want[1] - sc[1];
    if (dk !== dm) assert.equal(await page.locator(dm > dk ? '.team.mn.bump' : '.team.t1.bump').count(), 1, `${t.sp}: the bump is on the chip of the side that gained`);
    if (dir) await page.screenshot({ path: path.join(dir, `surprise-${t.sp}.png`) });
    sc = want;
    await page.keyboard.press('Enter'); await page.waitForSelector('.board:not(.dimmed)');
    assert.equal((await st(page)).turn, 0);
    // between surprises, decide one question so the two sides hold different amounts (0 on one side, then on the other)
    const q = qs[plainDone++];
    await page.locator(`.tile[data-no="${q.no}"]`).click();
    const c = plan.correct(q.qi), ws = range(4).filter(k => k !== c);
    if (i % 2 === 0) { await page.locator('.a').nth(c).click(); sc = [sc[0] + 10, sc[1]]; } else { await page.locator('.a').nth(ws[0]).click(); await page.locator('.a').nth(ws[1]).click(); sc = [sc[0], sc[1] + 10]; }
    await expectScores(page, sc, 'question between surprises');
    await click(page, 'r3-back');
  }
  assert.equal((await page.locator('.tile.sp').count()), 4);
  ok('Surprises in solo: double, steal, give and swap act on the Monster with no "Which team?" step, scores equal the engine, turn stays 0');
  await context.close();
}

// ---------- a name that looks like HTML is text everywhere ----------
async function soloName(browser, assets, base, ok) {
  const NAME = '<b>x</b>';
  const { context, page, errors } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: NAME });
  const isText = async where => {
    const t = await page.locator('#app').innerText();
    assert.ok(t.includes(NAME), `${where}: the name shows as text`);
    assert.equal(await page.locator('#app b', { hasText: /^x$/ }).count(), 0, `${where}: no <b> element was made from the name`);
  };
  await isText('top bar');
  await toRound(page, 2);
  await page.keyboard.press(String(plan.rightPos(0))); await isText('round 2 bubble');
  assert.match(await sayText(page), /Ui da!/);
  await toRound(page, 5); await isText('round 5 button');
  await toRound(page, 6); await isText('round 6 line');
  for (let i = 0; i < 5; i++) { await sleep(420); await click(page, 'r6-award', '[data-p="10"]'); }
  await page.waitForSelector('.line:has-text("Kể xong rồi")'); await isText('round 6 done card');
  await click(page, 'next-round'); await page.waitForSelector('.stage.end');
  await isText('end title'); assert.ok((await page.locator('.stage.end h1').innerText()).includes(NAME));
  await page.reload(); await page.waitForSelector('[data-act="resume"]');
  assert.ok((await page.locator('#app').innerText()).includes('Tiếp tục'), 'resume screen');
  await click(page, 'resume'); await isText('after reload');
  assert.deepEqual(errors, []);
  ok('A kid name like <b>x</b> shows as text on every screen');
  await context.close();
}

// ---------- setup: 1 2 3 4, names kept, 12 letters ----------
async function soloSetup(browser, assets, base, ok) {
  const { context, page } = await newPage(browser, assets, base);
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  assert.deepEqual(await page.locator('.count .n').allInnerTexts(), ['1', '2', '3', '4']);
  assert.match(await page.locator('.panel >> nth=0').innerText(), /2 · Chia đội/);
  await click(page, 'teams-n', '[data-n="3"]');
  await page.locator('input[data-team="0"]').fill('Alpha'); await page.locator('input[data-team="2"]').fill('Gamma');
  await click(page, 'teams-n', '[data-n="1"]');
  const t = await page.locator('.panel >> nth=0').innerText();
  assert.match(t, /2 · Người chơi/); assert.match(t, /Tên của con/); assert.match(t, /Con sai thì quái vật được điểm/); assert.match(t, /Quái vật/);
  assert.equal(await page.locator('input[data-kid]').getAttribute('maxlength'), '12');
  assert.equal(await page.locator('input[data-kid]').getAttribute('placeholder'), 'Bạn nhỏ');
  assert.match(await page.locator('#lineup .r').last().innerText(), /^6\s+Kể lại\s+\S+\s+Kể tiếp sức/, 'the line-up shows 6 rounds, the last one the pinned Kể tiếp sức');
  assert.deepEqual((await st(page)).teams, ['Bạn nhỏ']);
  await page.locator('input[data-kid]').fill('Minh');
  await click(page, 'teams-n', '[data-n="3"]');
  assert.equal(await page.locator('input[data-team="0"]').inputValue(), 'Alpha', 'team names are kept going 1 -> 3'); assert.equal(await page.locator('input[data-team="2"]').inputValue(), 'Gamma');
  await click(page, 'teams-n', '[data-n="1"]');
  assert.equal(await page.locator('input[data-kid]').inputValue(), 'Minh', 'the kid name is kept going 3 -> 1');
  await page.locator('input[data-kid]').fill('   ');
  await click(page, 'start');
  await page.waitForFunction(() => window.__state().round === 1);
  assert.deepEqual((await st(page)).teams, ['Bạn nhỏ', 'Quái vật'], 'an empty name becomes Bạn nhỏ');
  ok('Setup: 1 2 3 4, Players card with Monster, 12 letters, empty name = Bạn nhỏ, team names kept 1 -> 3 -> 1');
  await context.close();
}

// ---------- the fix round: set tap, wide names, pressed team answer ----------
const gameNow = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('osad-live-v1')));
const WIDE = 'WWWWWWWWWWWW';

// Round 4, solo: tapping the set that is already open pays nothing and locks nothing; switching sets still pays once.
async function soloSetTap(browser, assets, base, ok) {
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startSolo(page, base, { name: 'Minh', surprises: false });
  await toRound(page, 4);
  await page.waitForSelector('[data-act="r4-set"]');
  const g0 = await gameNow(page);
  assert.equal(g0.r4.set, 0);
  for (let i = 0; i < 3; i++) { await click(page, 'r4-set', '[data-v="0"]'); await sleep(120); }
  const g1 = await gameNow(page);
  assert.deepEqual(g1.scores, [0, 0], 'the open set tapped again pays the Monster nothing');
  assert.ok(!g1.r4.paid || !g1.r4.paid[0], 'and the set is not locked');
  assert.equal(g1.r4.set, 0);
  await click(page, 'r4-set', '[data-v="1"]'); await sleep(150);
  const g2 = await gameNow(page);
  assert.equal(g2.r4.set, 1, 'a tap on the other set still switches');
  ok('Solo round 4: a tap on the open set does nothing (nothing paid, nothing locked); the other set still switches');
  await context.close();
}

// A 12-letter wide name: the whole name readable on the end screen, the top bar and the setup field, at two sizes.
async function soloWide(browser, assets, base, ok, dir) {
  const real = !!process.env.OSAD_FONT_DIR;
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const { context, page } = await newPage(browser, assets, base, { size: { width: w, height: h }, init: fixNow });
    if (!real) await context.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '#app,#app *{font-family:"DejaVu Sans",sans-serif !important;font-weight:700 !important}'; document.head.append(s); }); });
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'teams-n', '[data-n="1"]');
    await page.evaluate(() => document.fonts.ready);
    await page.fill('input[data-kid]', WIDE);
    const inp = await page.$eval('input[data-kid]', i => ({ sw: i.scrollWidth, cw: i.clientWidth, v: i.value }));
    assert.equal(inp.v, WIDE); assert.ok(inp.sw <= inp.cw + 1, `${w}x${h}: the setup field shows the whole name (${inp.sw} > ${inp.cw})`);
    if (dir) await page.screenshot({ path: path.join(dir, `wide-setup-${w}x${h}.png`) });
    await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1);
    const chip = await page.$eval('.team.t1', c => { const r = c.getBoundingClientRect(), b = c.parentElement.getBoundingClientRect(); return { r: r.right, pr: b.right, sw: c.scrollWidth, cw: c.clientWidth }; });
    assert.ok(chip.r <= chip.pr + 1 && chip.sw <= chip.cw + 1, `${w}x${h}: the top-bar chip holds the name`);
    for (const sc of [[85, 90], [120, 55]]) {
      await injectEnd(page, sc);
      await page.evaluate(() => document.fonts.ready); await sleep(100);
      const r = await page.$eval('.duel .step.t1', s => { const n = s.querySelector('.nm'), sr = s.getBoundingClientRect(), nr = n.getBoundingClientRect(); return { sw: n.scrollWidth, cw: n.clientWidth, nl: nr.left, nr: nr.right, sl: sr.left, sr: sr.right, fs: getComputedStyle(n).fontSize, text: n.textContent }; });
      assert.equal(r.text, WIDE, 'never cut');
      assert.ok(r.nl >= r.sl - 1 && r.nr <= r.sr + 1, `${w}x${h} ${sc}: the name stays inside the step`);
      assert.ok(r.sw <= r.cw + 1, `${w}x${h} ${sc}: the name fits its column (scroll ${r.sw} > client ${r.cw}, font ${r.fs})`);
      if (dir && sc[0] === 85) await page.screenshot({ path: path.join(dir, `wide-end-${w}x${h}.png`) });
    }
    await context.close();
  }
  // the window changes size after the name was fitted (full screen -> window -> full screen): the name must still fit, with no re-render
  {
    const { context, page } = await newPage(browser, assets, base, { size: { width: 1920, height: 1080 }, init: fixNow });
    if (!real) await context.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '#app,#app *{font-family:"DejaVu Sans",sans-serif !important;font-weight:700 !important}'; document.head.append(s); }); });
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'teams-n', '[data-n="1"]');
    await page.fill('input[data-kid]', WIDE);
    await page.locator('input[data-kid]').focus();
    const fits = () => page.$eval('input[data-kid]', i => i.scrollWidth <= i.clientWidth + 1);
    for (const [w, h] of [[1920, 1080], [1024, 576], [1920, 1080], [1024, 576]]) {
      await page.setViewportSize({ width: w, height: h }); await sleep(250);
      assert.ok(await fits(), `setup field after resize to ${w}x${h}`);
      assert.equal(await page.$eval('input[data-kid]', i => i.value), WIDE, 'the typed value is untouched');
      assert.ok(await page.$eval('input[data-kid]', i => document.activeElement === i), 'focus stays in the field');
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1);
    await injectEnd(page, [85, 90]);
    const endFits = () => page.$eval('.duel .step.t1 .nm', n => ({ ok: n.scrollWidth <= n.clientWidth + 1, sw: n.scrollWidth, cw: n.clientWidth, t: n.textContent }));
    for (const [w, h] of [[1920, 1080], [1024, 576], [1920, 1080], [1024, 576]]) {
      await page.setViewportSize({ width: w, height: h }); await sleep(250);
      const r = await endFits();
      assert.equal(r.t, WIDE); assert.ok(r.ok, `end screen after resize to ${w}x${h}: scroll ${r.sw} > client ${r.cw}`);
    }
    await context.close();
  }
  ok(`A 12-letter wide name (${WIDE}) is shrunk to fit, never cut: setup field, top bar and end step at 1280x720 and 1024x768 (${real ? 'real Fredoka' : 'wide fallback font'})`);
}

// A pressed answer in a TEAM game looks exactly as it does when it is not pressed (the same on the base build).
async function teamPress(browser, assets, base, ok) {
  const { context, page } = await newPage(browser, assets, base, { init: fixNow });
  await startedPage(page, base);
  await toRound(page, 3);
  await page.locator('.tile').first().click(); await page.waitForSelector('.a');
  const look = () => page.$eval('.a', a => { const c = getComputedStyle(a); return { t: c.transform, s: c.boxShadow }; });
  const still = await look();
  const box = await page.locator('.a').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  const held = await look();
  await page.mouse.up();
  assert.deepEqual(held, still, 'a held team answer does not move or lose its shadow');
  assert.equal(held.t, 'none');
  ok('Team game: a team answer held down with the mouse looks the same as when it is not pressed');
  await context.close();
}

async function solo(browser, assets, base) {
  const out = [];
  const ok = m => { out.push('PASS ' + m); console.log('PASS ' + m); };
  await soloSetup(browser, assets, base, ok);
  await soloMain(browser, assets, base, ok);
  await soloEnds(browser, assets, base, ok);
  await soloSurprises(browser, assets, base, ok);
  await soloSetTap(browser, assets, base, ok);
  await soloWide(browser, assets, base, ok, null);
  await soloName(browser, assets, base, ok);
  await soloReload(browser, assets, base, ok);
  await soloTimer(browser, assets, base, ok);
  return out;
}

// ---------- the 1-kid pictures at 3 sizes, with the layout checks (long question, 4 long answers) ----------
async function soloTour(browser, assets, base, dir, [w, h]) {
  const longQ = pack.extra.quiz[11], saved = JSON.stringify(longQ);
  Object.assign(longQ, { q: 'Why did little Pip decide to carry the very big orange pumpkin all the way home through the green forest and over the old blue river?', a: ['Because he wanted to show his mother how strong he was, and she was waiting for him.', 'Because the pumpkin was too heavy for his friend the yellow frog to carry alone today.', 'Because the sun was going down and he could not find any other way to get home safely.', 'Because Mama Fox told him to leave the pumpkin by the river until the morning came.'] });
  const { context, page } = await newPage(browser, assets, base, { size: { width: w, height: h }, init: fixNow });
  const snap = async n => { await page.evaluate(() => document.activeElement && document.activeElement.blur()); if (dir) await page.screenshot({ path: path.join(dir, `solo-${n}-${w}x${h}.png`) }); await layoutCheck(page, `${n} ${w}x${h}`); };
  try {
    await page.goto(base + '/admin/live');
    await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'teams-n', '[data-n="1"]'); await page.fill('input[data-kid]', 'Minh');
    await sleep(300); await snap('1-setup');
    await click(page, 'start');
    await page.waitForSelector('#line .ck.on', { timeout: 8000 }); await snap('2-listen');
    await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 2);
    await snap('3-r2-ask');
    const wrong = plan.rightPos(0) === 1 ? 2 : 1;
    await page.keyboard.press(String(wrong)); await snap('4-r2-wrong');
    await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => document.querySelectorAll('.pc[disabled]').length === 0);
    await page.keyboard.press(String(plan.rightPos(1))); await sleep(150); await snap('5-r2-right');
    await click(page, 'next-round');
    await page.waitForSelector('.board'); await snap('6-r3-board');
    const b = plan.board(true), lq = b.find(t => t.kind === 'q' && t.qi === 11);
    await page.locator(`.tile[data-no="${lq.no}"]`).click(); await page.waitForSelector('.q'); await snap('7-r3-long-question');
    const c = plan.correct(11), ws = range(4).filter(i => i !== c);
    await page.keyboard.press('abcd'[ws[0]]); await snap('8-r3-first-wrong');
    await page.keyboard.press('abcd'[ws[1]]); await snap('9-r3-wrong-twice');
    await page.keyboard.press('Enter');
    const nq = b.find(t => t.kind === 'q' && t.qi === 6), nc = plan.correct(6), nws = range(4).filter(i => i !== nc); // a question of normal length, wrong twice (the picture l3)
    await page.locator(`.tile[data-no="${nq.no}"]`).click(); await page.waitForSelector('.q');
    await page.keyboard.press('abcd'[nws[0]]); await page.keyboard.press('abcd'[nws[1]]); await snap('9b-r3-wrong-twice-normal-question');
    await page.keyboard.press('Enter');
    await page.locator(`.tile[data-no="${b.find(t => t.kind === 'sp').no}"]`).click(); await page.waitForSelector('.note-big'); await snap('10-r3-surprise');
    await page.keyboard.press('Enter');
    await click(page, 'next-round');
    await page.waitForFunction(() => /blue fox/.test(document.querySelector('.s.now')?.textContent || ''));
    await page.keyboard.press('Space'); await page.waitForSelector('.opts4'); await snap('11-r4-stopped');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => /green fox|forest/.test(document.querySelector('.s.now')?.textContent || ''), null, { timeout: 15000 });
    await click(page, 'r4-set', '[data-v="1"]'); await sleep(200); await click(page, 'r4-set', '[data-v="0"]'); await page.waitForSelector('.verdict'); await sleep(150);
    assert.match(await page.locator('#fixtext').innerText(), /little blue red fox\./, 'a missed word: the wrong word in red, the right word beside it, the rest of the sentence still there');
    await snap('12-r4-closed');
    await click(page, 'next-round');
    await page.waitForSelector('#line'); await sleep(300); await snap('13-r5');
    await page.waitForSelector('.tbox', { timeout: 8000 }); await snap('14-r5-your-turn');
    await click(page, 'next-round');
    await page.waitForFunction(() => window.__state().round === 6); await snap('15-r6');
    await click(page, 'r6-award', '[data-p="10"]'); await snap('16-r6-after');
    for (let i = 0; i < 4; i++) { await sleep(420); await click(page, 'r6-skip'); }
    await page.waitForSelector('.line:has-text("Kể xong rồi")'); await snap('17-r6-done');
    await click(page, 'next-round'); await page.waitForSelector('.stage.end'); await snap('18-end');
    for (const [sc, n] of [[[85, 90], '19-end-monster-wins'], [[120, 55], '20-end-kid-wins'], [[70, 70], '21-end-draw']]) { await injectEnd(page, sc); await sleep(150); await snap(n); }
  } finally { Object.assign(longQ, JSON.parse(saved)); await context.close(); }
}

// ---------- old build vs new build: the same team clicks must give the same HTML on every screen ----------
async function dumpJourney(browser, assets, base, dir, name, n, { surprises, timer }) {
  fs.mkdirSync(dir, { recursive: true });
  const { context, page, errors } = await newPage(browser, assets, base, { init: fixNow });
  let k = 0;
  const snap = async label => { const s = await st(page); fs.writeFileSync(path.join(dir, `${name}-${String(++k).padStart(2, '0')}-${label}.html`), (await page.locator('#app').innerHTML()).replace(/blob:http:\/\/[^'")\s]+/g, 'blob:PICTURE') + '\n<!-- ' + JSON.stringify({ r: s.round, sc: s.scores, t: s.turn, u: s.tilesUsed, f: s.found, st: s.stage }) + ' -->\n'); };
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 }); await sleep(200);
  await snap('setup');
  if (n !== 4) { await click(page, 'teams-n', `[data-n="${n}"]`); await snap('setup-n'); }
  if (!surprises) await click(page, 'opt', '[data-o="surprises"]');
  if (timer) await click(page, 'opt', '[data-o="timer"]');
  await snap('setup-opts');
  await click(page, 'start');
  await page.waitForSelector('#line .ck.on', { timeout: 8000 }); await page.keyboard.press('Space'); await snap('r1');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().round === 2); await sleep(900); await snap('r2');
  await page.keyboard.press('1'); await snap('r2-key1');
  await click(page, 'r2-reveal'); await snap('r2-reveal');
  await click(page, 'r2-next'); await snap('r2-next');
  await click(page, 'team', '[data-t="1"]'); await snap('r2-team2');
  await click(page, 'r2-next'); await snap('r2-nobody');
  await click(page, 'next-round');
  await page.waitForSelector('.board'); await snap('r3');
  const b = plan.board(surprises);
  for (let i = 0; i < 7; i++) {
    const no = b[i].no, other = (await st(page)).turn === 0 ? '2' : '1';
    await page.locator(`.tile[data-no="${no}"]`).click(); await snap(`r3-open${i}`);
    if (await page.locator('.qtxt').count()) {
      if (i % 3 === 0) { await page.keyboard.press('r'); await snap(`r3-open${i}-right`); }
      else { await click(page, 'r3-show'); await snap(`r3-open${i}-show`); await page.keyboard.press('w'); await snap(`r3-open${i}-wrong`); await page.keyboard.press(other); await snap(`r3-open${i}-pick`); await page.keyboard.press('r'); await snap(`r3-open${i}-retry`); }
    } else {
      const lab = await page.locator('.sp-big b').innerText();
      if (!/Double/.test(lab)) { await snap(`r3-open${i}-target`); await page.keyboard.press(other); }
      await snap(`r3-open${i}-note`); await click(page, 'r3-ok');
    }
    await snap(`r3-after${i}`);
  }
  const no = b[8].no; await page.locator(`.tile[data-no="${no}"]`).click(); await snap('r3-left-open');
  await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await snap('resume');
  await click(page, 'resume'); await sleep(200); await snap('resumed');
  if (await page.locator('.qtxt').count()) await page.keyboard.press('r'); else if (await page.locator('[data-act="r3-ok"]').count()) await click(page, 'r3-ok');
  await snap('r3-closed');
  await click(page, 'next-round');
  await page.waitForFunction(() => /blue fox/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space'); await page.waitForSelector('.opts4'); await snap('r4-stopped');
  await page.locator('.o[data-o="red"]').click(); await snap('r4-noteam');
  await page.keyboard.press('1'); await snap('r4-team');
  await page.locator('.o[data-o="green"]').click(); await snap('r4-wrongword');
  await page.locator('.o[data-o="red"]').click(); await snap('r4-fixed');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => /pink/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space'); await snap('r4-stopped2');
  await click(page, 'r4-set', '[data-v="1"]');
  await page.waitForFunction(() => /purple/.test(document.querySelector('.s.now')?.textContent || ''));
  await page.keyboard.press('Space'); await snap('r4-set2');
  await click(page, 'next-round');
  await page.waitForSelector('#line .ck'); await page.keyboard.press('Space'); await snap('r5');
  await page.keyboard.press('1'); await snap('r5-key1');
  await click(page, 'r5-auto'); await snap('r5-auto');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().round === 6); await snap('r6');
  await page.keyboard.press('r'); await snap('r6-r');
  await click(page, 'r6-award', '[data-p="5"]'); await snap('r6-5');
  for (let i = 0; i < 3; i++) await click(page, 'r6-skip');
  await snap('r6-done');
  await click(page, 'next-round'); await page.waitForSelector('.stage.end'); await snap('end');
  assert.deepEqual(errors, [], 'no page errors in the dump journey');
  await context.close();
  return k;
}


// ---------- R2L-LIVE-MIX: the line-up, the setup, and the 5 new rounds (teams of 4 and one kid) ----------
const NEW_LINEUP = ['listen', 'order', 'battle', 'ghost', 'lie', 'voices']; // legal: every new round in one lesson
const cleanText = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ').trim();
// ================= R2L-LIVE-LADDER =================
const LAST_C1 = story => ({ c1: { story, lineup: [] } });
const ladderOf = s => s.steps.map((step, i) => ({ step, id: s.lineup[i] }));
const ALL9 = [{ step: 'recall', id: 'recall' }, { step: 'guess', id: 'walk' }, { step: 'listen', id: 'stops' }, { step: 'understand', id: 'truefalse' }, { step: 'understand', id: 'beforeafter' },
  { step: 'remember', id: 'disappear' }, { step: 'remember', id: 'map' }, { step: 'remember', id: 'missing' }, { step: 'tell', id: 'silent' }, { step: 'tell', id: 'retell' }];
const hdrText = page => cleanText(page, '.round b');
const sc = async page => (await st(page)).scores;
const gotoRound = async (page, id) => { while ((await st(page)).rid !== id) { await page.locator('[data-act="next-round"], [data-act="mp-next"]').first().click(); await sleep(60); } await sleep(150); };
const startAt = async (page, base, setup = null) => { await page.goto(base + '/admin/live'); await page.waitForSelector('#start:not([disabled])', { timeout: 15000 }); if (setup) await setup(); await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1); };

async function ladderSetup(browser, assets, base, ok, dir) {
  FILES.retell = FILES.map = FILES.clips = FILES.talk = true; FILES.failKey = '';
  const noScroll = (page, label) => page.evaluate(() => [...document.querySelectorAll('.panel')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.scrollHeight - e.clientHeight)).then(x => assert.deepEqual(x, [], label + ': no scrollbar in a setup panel'));
  const shotSetup = async (page, name) => {
    for (const [w, h] of [[1280, 720], [1366, 768]]) { await page.setViewportSize({ width: w, height: h }); await sleep(150); if (dir) await page.screenshot({ path: path.join(dir, `${name}-${w}x${h}.png`) }); await layoutCheck(page, `${name} ${w}x${h}`); await noScroll(page, `${name} ${w}x${h}`); const cut = await page.evaluate(() => [...document.querySelectorAll('#lineup .nm')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.closest('.r').getBoundingClientRect().right).map(e => e.textContent)); assert.deepEqual(cut, [], `${name} ${w}x${h}: every game name shows in full`); }
    await page.setViewportSize({ width: 1280, height: 720 }); await sleep(100);
  };
  // ---- A0b: the first lesson of the class: nothing saved, step 1 is skipped
  let r = await newPage(browser, assets, base, { lineup: null });
  let { context, page, errors } = r;
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  assert.equal(await page.locator('#lineup .r').count(), 7, 'one greyed row + six steps');
  assert.equal(await page.locator('#lineup .r.ld-skip').count(), 1);
  assert.equal(await page.locator('#lineup .ld-skip .th').count(), 0, 'the skipped row 1 shows NO thumbnail');
  assert.equal(await page.locator('#lineup .ld-skip button').count(), 0, 'and no Đổi');
  assert.match(await page.locator('#lineup .ld-skip').innerText(), /Lần đầu của lớp: bỏ qua/);
  assert.match(await page.locator('.panel >> nth=1').innerText(), /3 · Hôm nay chơi\s*· 6 bước/, 'the header counts the steps that will be played');
  assert.match(await cleanText(page, '.mk-tot'), /≈ 45 phút · lớp 60 phút/);
  let s = await st(page);
  assert.deepEqual(s.steps, ['guess', 'listen', 'understand', 'remember', 'tell', 'make']); assert.ok(ladderLegal(ladderOf(s)), s.lineup + '');
  assert.equal(await page.locator('#lineup .ld-min').count(), 6); assert.match(await page.locator('#lineup .ld-min').first().innerText(), /~5 phút/);
  assert.match(await page.locator('#lineup .r').nth(-2).innerText(), /🎤 Nói to/);
  assert.match(await page.locator('#lineup .r').last().innerText(), /^7\s+Tự nói/, 'step 7 is the last row');
  assert.equal(await page.locator('#lineup button.swap').count(), 6);
  await shotSetup(page, 'A0b');
  // 4b on: a sixth playable step, a different game, no clash; total follows the rows
  await click(page, 'extra');
  s = await st(page);
  assert.equal(s.lineup.length, 7); assert.ok(ladderLegal(ladderOf(s))); assert.match(await page.locator('.panel >> nth=1').innerText(), /· 7 bước/);
  assert.match(await cleanText(page, '.mk-tot'), /≈ 53 phút/); assert.match(await cleanText(page, '.ld-add'), /Đã thêm vòng Hiểu \(~8 phút\) · Bỏ/);
  assert.deepEqual(await page.locator('#lineup .r .n').allInnerTexts(), ['1', '2', '3', '4', '4b', '5', '6', '7']);
  await click(page, 'extra'); assert.equal((await st(page)).lineup.length, 6); assert.match(await cleanText(page, '.ld-add'), /Thêm 1 vòng Hiểu \(~8 phút\)/);
  // Đổi changes ONE row and stays legal; echo / voices only by hand
  const reached = new Set();
  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < 6; i++) {
      const before = await st(page), idx = i;
      await page.locator(`#lineup button.swap[data-i="${idx}"]`).click();
      const after = await st(page);
      assert.ok(ladderLegal(ladderOf(after)), 'legal after swap: ' + after.lineup);
      after.lineup.forEach((id, j) => { if (j !== idx) assert.equal(id, before.lineup[j], 'only the swapped row changes'); reached.add(id); });
    }
  }
  assert.ok(reached.has('echo') && reached.has('voices') && reached.has('stops'), 'Đổi reaches the manual-only games: ' + [...reached]);
  const seen = new Set();
  for (let i = 0; i < 8; i++) { await click(page, 'reroll'); const l = (await st(page)).lineup; assert.ok(!l.includes('echo') && !l.includes('voices'), 'the dice never pick echo / voices'); assert.ok(ladderLegal(ladderOf(await st(page)))); seen.add(l.join()); }
  assert.ok(seen.size > 1, 'Xếp lại changes the line-up');
  await page.locator('#lineup button.swap[data-i="0"]').click(); // step 2 has only one game: a gentle note, no change
  assert.match(await cleanText(page, '.shuf .vi'), /chỉ có một trò/);
  const chosen = await st(page);
  await click(page, 'start');
  await page.waitForFunction(() => window.__state().round === 1);
  assert.deepEqual((await st(page)).lineup, chosen.lineup, 'the game plays the line-up that was shown');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osad-live-ladder-last')));
  assert.deepEqual(saved.c1.lineup, ladderOf(chosen), 'the line-up is saved per class at Start'); assert.equal(saved.c1.story, 'L1_Feb_04', 'with the story played');
  assert.equal(await page.evaluate(() => localStorage.getItem('osad-live-last')), null, 'the old key is not written');
  assert.equal(await hdrText(page), `Vòng 1 · ${chosen.steps[0] === 'guess' ? 'Đoán' : ''} · ${ROUND_INFO[chosen.lineup[0]].name}`, 'the round count starts at 1 even though step 1 is skipped');
  assert.deepEqual(errors, [], 'no page errors on the setup');
  ok('A0b first lesson: step 1 greyed (no thumbnail, no Đổi), "6 bước", total 45, 4b toggle, Đổi/Xếp lại stay legal and reach echo/voices by hand only, saved per class at Start, 1280x720 + 1366x768');
  await context.close();

  // ---- A0 / A0c: the class has a last story (L1_Jan_28) and a last line-up: step 1 shows it; the step 4 game differs from last
  const lastLineup = [{ step: 'recall', id: 'recall' }, { step: 'guess', id: 'walk' }, { step: 'listen', id: 'listen' }, { step: 'understand', id: 'battle' }, { step: 'remember', id: 'ghost' }, { step: 'tell', id: 'retell' }];
  r = await newPage(browser, assets, base, { lineup: null, last: { c1: { story: 'L1_Jan_28', lineup: lastLineup } } });
  ({ context, page, errors } = r);
  await page.goto(base + '/admin/live');
  await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  assert.equal(await page.locator('#lineup .r').count(), 7); assert.equal(await page.locator('#lineup .ld-skip').count(), 0);
  assert.equal(await page.locator('#lineup .r.ld-r1 .th').count(), 1, 'row 1 has the last story thumbnail');
  assert.match(await page.locator('#lineup .r.ld-r1').innerText(), /A Walk by the River/); assert.match(await page.locator('.panel >> nth=1').innerText(), /· 7 bước/);
  assert.match(await cleanText(page, '.mk-tot'), /≈ 49 phút/);
  s = await st(page);
  assert.equal(s.lineup[0], 'recall'); assert.notEqual(s.lineup[3], 'battle', 'step 4 differs from the last lesson'); assert.notDeepEqual(s.lineup, ladderIds(lastLineup));
  await shotSetup(page, 'M0-setup7');
  await click(page, 'extra');
  s = await st(page);
  assert.equal(s.lineup.length, 8); assert.deepEqual(await page.locator('#lineup .r .n').allInnerTexts(), ['1', '2', '3', '4', '4b', '5', '6', '7']);
  assert.match(await page.locator('.panel >> nth=1').innerText(), /· 8 bước/, 'the header says the real row count');
  assert.match(await cleanText(page, '.mk-tot'), /≈ 57 phút/); assert.ok(ladderLegal(ladderOf(s)));
  await shotSetup(page, 'M0b-setup8');
  // The walk below must not depend on the dice: after the setup checks, ⇄ Đổi step 7 (the last row) until it is Ghế nóng, the game that needs the most taps.
  for (let i = 0; i < 10 && (await st(page)).lineup.at(-1) !== 'seat'; i++) await page.locator('#lineup button.swap').last().click();
  assert.deepEqual((await st(page)).lineup, [...s.lineup.slice(0, -1), 'seat'], 'only step 7 is pinned (to seat)');
  await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1);
  // 450 ms between taps: step 7 ignores a tap within 350 ms of the last one.
  const advance = async () => { const r0 = (await st(page)).round; for (let g = 0; g < 14 && (await st(page)).round === r0 && (await st(page)).stage === 'game'; g++) { await page.locator('[data-act="next-round"], [data-act="gh-next"], [data-act="li-next"], [data-act="vo-next"], [data-act="mp-next"], [data-act="mt-next"], [data-act="wi-next"], [data-act="qm-next"], [data-act="se-next"], [data-act="en-vote"], [data-act="en-real"]').first().click(); await sleep(450); } };
  for (let i = 1; i < 8; i++) await advance();
  assert.equal((await st(page)).round, 8);
  await advance(); await page.waitForFunction(() => window.__state().stage === 'end');
  assert.match(await page.locator('.round small').innerText(), /8 vòng/);
  assert.deepEqual(errors, []);
  ok('A0/A0c: row 1 shows the last story, step 4 differs from last, 4b -> "8 bước", total 49 / 57, 8 rounds then the end');
  await context.close();

  // ---- the last story is today's story: step 1 skipped; and a last story that fails to load
  for (const [key, why, want] of [['L1_Feb_04', 'same', /giống truyện hôm nay/], ['L1_Jan_28', 'fail', /Không tải được truyện hôm trước/]]) {
    FILES.failKey = why === 'fail' ? 'L1_Jan_28' : '';
    r = await newPage(browser, assets, base, { lineup: null, last: LAST_C1(key) });
    await r.page.goto(base + '/admin/live');
    await r.page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    assert.equal(await r.page.locator('#lineup .ld-skip').count(), 1); assert.match(await r.page.locator('#lineup .ld-skip').innerText(), want);
    assert.equal((await st(r.page)).lineup.length, 6);
    await click(r.page, 'start'); await r.page.waitForFunction(() => window.__state().round === 1);
    assert.deepEqual(r.errors.filter(e => !/500/.test(e)), []);
    await r.context.close();
  }
  FILES.failKey = '';
  ok('Step 1 is skipped when the last story is today\'s story, and when it fails to load (Start still works)');

  // ---- L5: no retell.json / map.json / clips: Start works and the games that need them are not offered
  for (const [name, set] of [['no retell + no map', () => { FILES.retell = false; FILES.map = false; }], ['no map', () => { FILES.map = false; }], ['retell without voice', () => { FILES.clips = false; }]]) {
    FILES.retell = FILES.map = FILES.clips = true; set();
    r = await newPage(browser, assets, base, { lineup: null, last: LAST_C1('L1_Jan_28') });
    await r.page.goto(base + '/admin/live');
    await r.page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    const banned = FILES.retell ? (FILES.map ? [] : ['map']) : ['stops', 'beforeafter', 'disappear', 'missing', 'silent', 'map'];
    for (let i = 0; i < 25; i++) {
      await click(r.page, 'reroll'); await click(r.page, 'extra'); const l = (await st(r.page)).lineup;
      for (const b of banned) assert.ok(!l.includes(b), `${name}: ${b} is not offered: ${l}`);
      assert.ok(ladderLegal(ladderOf(await st(r.page))));
      await click(r.page, 'extra');
    }
    for (let i = 0; i < 30; i++) { await r.page.locator('#lineup button.swap').nth(i % 7).click(); for (const b of banned) assert.ok(!(await st(r.page)).lineup.includes(b), `${name}: Đổi never offers ${b}`); }
    await click(r.page, 'start'); await r.page.waitForFunction(() => window.__state().round === 1);
    assert.deepEqual(r.errors, [], name);
    await r.context.close();
  }
  FILES.retell = FILES.map = FILES.clips = true;
  ok('L5: without retell.json / map.json / voice clips Start still works and those games are never offered (dice, Xếp lại, Đổi)');

  // ---- storage blocked: the setup and Start still work (nothing remembered)
  const b = await newPage(browser, assets, base, { lineup: null, init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } });
  await b.page.goto(base + '/admin/live');
  await b.page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
  await click(b.page, 'start');
  await b.page.waitForFunction(() => window.__state().round === 1);
  assert.deepEqual(b.errors, [], 'no errors with localStorage throwing');
  ok('With localStorage throwing the ladder still works (nothing is remembered)');
  await b.context.close();

  // ---- L4: an old saved game (6 old round ids, no steps) resumes in today's order, with the old header
  const o = await newPage(browser, assets, base);
  await startedPage(o.page, base);
  await click(o.page, 'next-round'); await click(o.page, 'next-round');
  await o.page.evaluate(() => { const g = JSON.parse(sessionStorage.getItem('osad-live-v1')); delete g.lineup; delete g.steps; sessionStorage.setItem('osad-live-v1', JSON.stringify(g)); });
  await o.page.reload();
  await o.page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
  await click(o.page, 'resume');
  await o.page.waitForSelector('.board');
  const so = await st(o.page);
  assert.deepEqual(so.lineup, ['listen', 'pic', 'tiles', 'fix', 'echo', 'retell']); assert.equal(so.round, 3);
  assert.equal(await o.page.locator('.round b').innerText(), 'Vòng 3 · Ô bí ẩn');
  assert.deepEqual(o.errors, []);
  ok('L4: an old saved game (no line-up) resumes in today\'s fixed order, old header, 6 rounds');
  await o.context.close();
  // and a saved ladder game resumes as a ladder (steps in the header, yesterday's picture back)
  const rs = await newPage(browser, assets, base, { lineup: null, ladder: ALL9, last: LAST_C1('L1_Jan_28') });
  await startedPage(rs.page, base);
  await click(rs.page, 'next-round'); await click(rs.page, 'next-round'); // walk -> stops
  await rs.page.reload();
  await rs.page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
  await click(rs.page, 'resume'); await sleep(300);
  assert.equal(await hdrText(rs.page), 'Vòng 3 · Nghe · Nghe và đoán'); assert.equal((await st(rs.page)).lineup.length, 10);
  assert.deepEqual(rs.errors, []);
  ok('A saved ladder game resumes as a ladder');
  await rs.context.close();
  // a saved ladder game stopped in "disappear"; after the reload retell.json and map.json are gone: no crash, the lesson moves on
  const nf = await newPage(browser, assets, base, { lineup: null, ladder: ALL9, last: LAST_C1('L1_Jan_28') });
  await startedPage(nf.page, base);
  await gotoRound(nf.page, 'disappear');
  await nf.page.reload();
  FILES.retell = false; FILES.map = false;
  try {
    await nf.page.reload();
    await nf.page.waitForSelector('[data-act="resume"]', { timeout: 15000 });
    await click(nf.page, 'resume'); await sleep(400);
    const sn = await st(nf.page);
    assert.equal(sn.rid, 'retell', 'disappear, map, missing and silent need the missing files: the lesson moves on to the next round it can play');
    assert.ok((await nf.page.locator('#app').innerText()).length > 20, 'the TV is not blank');
    assert.deepEqual(nf.errors, []);
  } finally { FILES.retell = FILES.map = FILES.clips = true; }
  ok('A saved ladder game resumed without retell.json / map.json skips those rounds with no page error');
  await nf.context.close();
}

// ================= R2L-LIVE-MAKE: step 7 "Tự nói" =================
const MAKE_LADDER = [{ step: 'listen', id: 'listen' }, ...['metoo', 'whatif', 'qmaker', 'ending', 'seat'].map(id => ({ step: 'make', id }))];
const shotBoth = async (page, dir, name) => {
  for (const [w, h] of [[1024, 768], [1366, 768], [1280, 720]]) { await page.setViewportSize({ width: w, height: h }); await sleep(180); if (dir) await page.screenshot({ path: path.join(dir, `${name}-${w}x${h}.png`) }); await layoutCheck(page, `${name} ${w}x${h}`); }
};
// legitimate taps are further apart than the 0.35 s double-tap lock
const slow = async (page, act, extra = '') => { await sleep(380); await click(page, act, extra); };
const off = (page, sel) => page.locator(sel).isDisabled();
const goOn = async (page, id) => { await slow(page, 'next-round'); await page.waitForFunction(i => window.__state().rid === i, id); };
async function makeRounds(browser, assets, base, ok, dir, n) {
  FILES.retell = FILES.map = FILES.clips = FILES.talk = true; FILES.failKey = '';
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: null, ladder: MAKE_LADDER, init: fixNow });
  const solo = n === 1, dir2 = dir, tag = solo ? 'solo' : n + 'teams';
  if (solo) await startSolo(page, base, { name: 'Minh' });
  else { await page.goto(base + '/admin/live'); await page.waitForSelector('#start:not([disabled])', { timeout: 15000 }); await slow(page, 'teams-n', `[data-n="${n}"]`); await slow(page, 'start'); await page.waitForFunction(() => window.__state().round === 1); }
  await context.setOffline(true);
  const shot = name => shotBoth(page, dir2, `${name}-${tag}`);
  const total = async () => (await sc(page)).reduce((a, b) => a + b, 0);
  const solo0 = async label => { if (solo) { assert.equal((await sc(page))[1], 0, label + ': the Monster never scores'); await noTeamWords(page, label); } };

  // the old Listen round: Vietnamese labels
  let text = await page.locator('.ctl').innerText();
  assert.match(text, /Tạm dừng|Phát|Nghe lại/); assert.match(text, /Ẩn chữ/); assert.doesNotMatch(text, /Pause|Play|Hide words|Listened/);
  await shot('old-listen');

  // ---- metoo (M1, M1b)
  await goOn(page, 'metoo');
  assert.equal(await hdrText(page), 'Vòng 2 · Tự nói · Mình cũng vậy!');
  assert.equal(await page.locator('.mk-bl').count(), 2); assert.equal(await page.locator('.ld-model').count(), 0);
  await shot('M1-metoo');
  await slow(page, 'mt-ex'); assert.deepEqual(await page.locator('.mk-ex u').allInnerTexts(), ['mom', 'cats']); assert.match(await cleanText(page, '[data-act="mt-ex"]'), /Ẩn ví dụ/);
  await shot('M1b-metoo');
  let t = await total();
  await slow(page, 'mt-team', '[data-t="0"]'); assert.equal(await total(), t + 10); assert.ok(await off(page, '[data-act="mt-team"][data-t="0"]'), 'once per starter');
  await page.keyboard.press('1'); assert.equal(await total(), t + 10);
  await slow(page, 'mt-again'); assert.equal(await total(), t + 10, 'Thử lại gives and takes nothing'); await solo0('metoo');
  await slow(page, 'mt-next'); assert.equal(await page.locator('.mk-bl').count(), 1); assert.equal(await page.locator('.ld-model').count(), 0);
  await slow(page, 'mt-team', '[data-t="0"]'); assert.equal(await total(), t + 20, 'the second starter pays again');
  assert.equal(await page.locator('[data-act="mt-next"]').count(), 0);

  // ---- whatif (M2)
  await goOn(page, 'whatif'); t = await total();
  assert.equal(await page.locator('.mk-big').innerText(), TALK.whatif[0]); assert.match(await page.locator('.mk-side .cap2').innerText(), /Tranh 3/);
  await slow(page, 'wi-team', '[data-t="0"]'); await slow(page, 'wi-team', '[data-t="0"]').catch(() => {});
  assert.equal(await total(), t + 10); await shot('M2-whatif'); await solo0('whatif');
  await slow(page, 'wi-next'); assert.equal(await page.locator('.mk-big').innerText(), TALK.whatif[1]); assert.match(await page.locator('.mk-side .cap2').innerText(), /Tranh 5/);
  assert.equal(await off(page, '[data-act="wi-team"][data-t="0"]'), false);

  // ---- qmaker (M3)
  await goOn(page, 'qmaker'); t = await total();
  const turns = solo ? 4 : 2 * n, names = (await st(page)).teams;
  for (let k = 0; k < turns; k++) {
    assert.match(await page.locator('.mk-strip .mk-cnt').innerText(), new RegExp(`Lượt ${k + 1}$`));
    const line = await cleanText(page, '.mk-turn');
    if (solo) assert.match(line, /Con hỏi ➜ Coach Felix trả lời/); else assert.ok(line.includes(`${names[k % n]} hỏi`) && line.includes(`${names[(k + 1) % n]} trả lời`), line);
    if (k === 0) await shot('M3-qmaker');
    const before = await total();
    await slow(page, 'qm-ask'); assert.ok(await off(page, '[data-act="qm-ask"]'), 'asking pays once a turn');
    if (!solo) { await slow(page, 'qm-ans'); assert.ok(await off(page, '[data-act="qm-ans"]')); }
    assert.equal(await total(), before + (solo ? 10 : 20));
    await solo0('qmaker');
    if (k < turns - 1) await slow(page, 'qm-next');
  }
  assert.equal(await page.locator('[data-act="qm-next"]').count(), 0, turns + ' turns, then the next round');

  // ---- ending (M4, M4b, M4c)
  await goOn(page, 'ending'); t = await total();
  assert.equal(await page.locator('.ld-pics .ld-pic').count(), 5); assert.equal(await page.locator('.ld-pics .ld-pic.slot').count(), 1);
  assert.ok(!(await page.locator('#app').innerText()).includes(RETELL.lines[4].say), 'the real ending is not shown yet');
  await shot('M4-ending');
  for (let i = 0; i < n; i++) { await slow(page, 'en-team', `[data-t="${i}"]`); assert.ok(await off(page, `[data-act="en-team"][data-t="${i}"]`)); }
  assert.equal(await total(), t + 10 * n); await solo0('ending');
  if (!solo) {
    await slow(page, 'en-vote'); assert.equal(await page.locator('.mk-vote .v').count(), n); assert.match(await page.locator('.mk-title').innerText(), /Cả lớp bình chọn — giơ tay![\s\S]*Không bầu cho đội mình/);
    await shot('M4b-vote');
    const before = await sc(page);
    await slow(page, 'en-win', '[data-t="1"]');
    await page.keyboard.press('1'); await page.keyboard.press('2');
    assert.deepEqual(await sc(page), before.map((v, i) => v + (i === 1 ? 10 : 0)), 'exactly one vote tap');
    assert.equal(await page.locator('.mk-vote .v.win').count(), 1); assert.equal(await page.locator('.mk-vote .v:disabled').count(), n);
    await shot('M4b-vote-done');
  } else assert.equal(await page.locator('[data-act="en-vote"]').count(), 0, 'one kid: no vote');
  await slow(page, 'en-real');
  assert.equal(await page.locator('.mk-real').innerText(), RETELL.lines[4].say); assert.match(await page.locator('.ld-card').innerText(), /Kết thúc trong truyện/);
  await slow(page, 'en-hear'); await shot('M4c-real');

  // ---- seat (M5, M5b, M6)
  await goOn(page, 'seat'); t = await total();
  if (solo) {
    assert.equal(await page.locator('.mk-soloq').innerText(), TALK.seat.qs[0]);
    assert.match(await page.locator('.say').innerText(), /Con nói hay quá!/);
    assert.equal(await page.locator('.team.mn .pts').count(), 0);
    await shot('M6-seat');
    for (let k = 0; k < 3; k++) {
      assert.equal(await page.locator('.mk-soloq').innerText(), TALK.seat.qs[k]);
      await slow(page, 'se-ans'); assert.ok(await off(page, '[data-act="se-ans"]')); assert.equal(await total(), t + 10 * (k + 1)); await solo0('seat');
      if (k < 2) await slow(page, 'se-next');
    }
    assert.equal(await page.locator('[data-act="se-next"]').count(), 0);
    await slow(page, 'se-other'); assert.equal(await page.locator('.mk-soloq').innerText(), TALK.seat.qs[0]);
  } else {
    for (let seat = 0; seat < n; seat++) {
      assert.match(await page.locator('.mk-char .fire').innerText(), new RegExp(names[seat]));
      assert.match(await cleanText(page, '.mk-char .nm'), /Bạn là Pip/); assert.match(await cleanText(page, '.mk-askq'), /Ask Pip a question!/);
      if (!seat) { await shot('M5-seat'); await slow(page, 'se-hint'); assert.equal(await page.locator('.mk-qh').count(), 3); await shot('M5b-seat'); }
      const before = await total(), askers = [];
      for (let i = 0; i < 3; i++) { askers.push(+(await page.locator('[data-act="se-ask"]').getAttribute('data-t'))); await slow(page, 'se-ask'); await slow(page, 'se-ans'); }
      assert.ok(!askers.includes(seat), 'the seated team never asks itself: ' + askers);
      if (n > 2) assert.ok(new Set(askers).size > 1, 'the asking team rotates');
      assert.ok(await off(page, '[data-act="se-ask"]') && await off(page, '[data-act="se-ans"]'), '3 times each per seat');
      assert.equal(await total(), before + 60);
      if (seat < n - 1) await slow(page, 'se-next');
    }
    assert.equal(await page.locator('[data-act="se-next"]').count(), 0);
  }
  await slow(page, 'next-round');
  await page.waitForFunction(() => window.__state().stage === 'end');
  const end = await page.locator('#app').innerText();
  assert.match(end, solo ? /đã học xong!/ : /lớp đã học xong!/); assert.match(end, /Điểm không được lưu — Coach Felix tặng 💎 bằng tay nhé\./); assert.match(end, /Truyện khác/);
  assert.doesNotMatch(end, /class finished|Play again|New story|Explain again|Nothing is saved|Give 💎 by hand/i);
  await shot('end');
  assert.deepEqual(errors, [], 'no page errors, nothing fetched after Start');
  ok(`K3 step 7, ${solo ? '1 child' : n + ' teams'}: metoo, whatif, qmaker, ending, seat play to the end screen; each prompt pays once; end + Listen labels in Vietnamese`);
  await context.close();
}
// Two real clicks at the same spot, 90 ms apart: whatever appears under the finger must not be pressed.
async function doubleTap(page, sel) {
  await sleep(380);
  let b = null;
  for (let i = 0; i < 20 && !b; i++) { b = await page.locator(sel).first().boundingBox(); if (!b) await sleep(100); } // (the Listen round redraws as it starts)
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(90);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(60);
}
async function makeDoubleTap(browser, assets, base, ok, n) {
  FILES.retell = FILES.map = FILES.clips = FILES.talk = true; FILES.failKey = '';
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: null, ladder: MAKE_LADDER });
  if (n === 1) await startSolo(page, base, { name: 'Minh' }); else await startedPage(page, base);
  const sub = async () => (await st(page)).sub, rid = async () => (await st(page)).rid, total = async () => (await sc(page)).reduce((x, y) => x + y, 0);
  let t;
  await doubleTap(page, '[data-act="next-round"]'); // into metoo: its "Câu tiếp" sits where "Vòng tiếp" was
  assert.equal(await rid(), 'metoo'); assert.equal((await sub()).k, 0, 'entering by double tap stays on prompt 1');
  t = await total(); await doubleTap(page, '[data-act="mt-team"]'); assert.equal(await total(), t + 10);
  await doubleTap(page, '[data-act="mt-next"]'); assert.equal(await rid(), 'metoo'); assert.equal((await sub()).k, 1, 'metoo: one step');
  await slow(page, 'next-round');
  await doubleTap(page, '[data-act="wi-next"]'); assert.equal(await rid(), 'whatif'); assert.equal((await sub()).k, 1, 'whatif: one step');
  await slow(page, 'next-round');
  t = await total(); await doubleTap(page, '[data-act="qm-ask"]'); assert.equal(await total(), t + 10);
  await doubleTap(page, '[data-act="qm-next"]'); assert.equal((await sub()).k, 1, 'qmaker: one turn');
  while (await page.locator('[data-act="qm-next"]').count()) await slow(page, 'qm-next');
  await slow(page, 'next-round');
  t = await total(); await doubleTap(page, '[data-act="en-team"]'); assert.equal(await total(), t + 10);
  if (n > 1) {
    await doubleTap(page, '[data-act="en-vote"]'); assert.equal((await sub()).stage, 'vote', 'ending: the vote is not skipped');
    t = await total(); await doubleTap(page, '[data-act="en-win"][data-t="1"]'); assert.equal(await total(), t + 10);
  }
  await doubleTap(page, '[data-act="en-real"]'); assert.equal(await rid(), 'ending'); assert.equal((await sub()).stage, 'real', 'ending: the real ending stays');
  await slow(page, 'next-round');
  t = await total();
  if (n > 1) {
    await doubleTap(page, '[data-act="se-ask"]'); assert.equal(await total(), t + 10, 'seat: one team is paid although the asker rotates'); assert.equal((await sub()).asked, 1);
    await doubleTap(page, '[data-act="se-ans"]'); assert.equal(await total(), t + 20); assert.equal((await sub()).answered, 1);
    await doubleTap(page, '[data-act="se-next"]'); assert.equal((await sub()).k, 1, 'seat: one seat');
    for (let i = 2; i < n - 1; i++) await slow(page, 'se-next');
    if (n > 2) await doubleTap(page, '[data-act="se-next"]');
    assert.equal(await rid(), 'seat'); assert.equal((await sub()).k, n - 1, 'the last seat is not skipped');
  } else {
    await doubleTap(page, '[data-act="se-ans"]'); assert.equal(await total(), t + 10);
    await doubleTap(page, '[data-act="se-next"]'); assert.equal((await sub()).k, 1, 'solo seat: one question');
    await doubleTap(page, '[data-act="se-next"]'); assert.equal((await sub()).k, 2);
  }
  assert.equal((await st(page)).stage, 'game', 'no double tap ended the lesson');
  assert.deepEqual(errors, []);
  ok(`Double tap (90 ms), ${n === 1 ? '1 child' : n + ' teams'}: one step / one payment on every step 7 button`);
  await context.close();
}
// Everybody level at the end: the tied teams are named.
async function tieTitle(browser, assets, base, ok, dir) {
  for (const [n, want] of [[2, /^Sun và Sky hoà!$/], [4, /^Sun, Sky, Leaf và Berry hoà!$/]]) {
    const { context, page, errors } = await newPage(browser, assets, base, { lineup: null, ladder: MAKE_LADDER });
    await page.goto(base + '/admin/live'); await page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    await click(page, 'teams-n', `[data-n="${n}"]`); await click(page, 'start'); await page.waitForFunction(() => window.__state().round === 1);
    await page.evaluate(() => { const g = JSON.parse(sessionStorage.getItem('osad-live-v1')); g.stage = 'end'; sessionStorage.setItem('osad-live-v1', JSON.stringify(g)); });
    await page.reload(); await page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await click(page, 'resume'); await sleep(250);
    assert.match(await page.locator('.stage.end h1').innerText(), want);
    await layoutCheck(page, `tie ${n}`); if (dir) await page.screenshot({ path: path.join(dir, `end-tie-${n}teams-1280x720.png`) });
    assert.deepEqual(errors, []);
    await context.close();
  }
  ok('A tie of all teams names them: "Sun và Sky hoà!"');
}
async function makeFiles(browser, assets, base, ok, dir) {
  // K5: talk.json missing or bad -> Start works and step 7 is qmaker / ending
  for (const talk of [false, 'bad']) {
    FILES.retell = FILES.map = FILES.clips = true; FILES.talk = talk; FILES.failKey = '';
    const r = await newPage(browser, assets, base, { lineup: null, last: LAST_C1('L1_Jan_28') });
    await r.page.goto(base + '/admin/live');
    await r.page.waitForSelector('#start:not([disabled])', { timeout: 15000 });
    const make = async () => (await st(r.page)).lineup.at(-1), seen = new Set();
    for (let i = 0; i < 20; i++) { await slow(r.page, 'reroll'); seen.add(await make()); }
    for (let i = 0; i < 6; i++) { await r.page.locator('#lineup button.swap').last().click(); seen.add(await make()); }
    assert.ok([...seen].every(id => ['qmaker', 'ending'].includes(id)), `talk ${talk}: ${[...seen]}`);
    await slow(r.page, 'start'); await r.page.waitForFunction(() => window.__state().round === 1);
    assert.deepEqual(r.errors, []);
    await r.context.close();
  }
  FILES.talk = true;
  ok('K5: with talk.json missing or bad, Start works and step 7 is qmaker / ending');

  // the ending round without retell.json: the picture only
  FILES.retell = false;
  const e = await newPage(browser, assets, base, { lineup: null, ladder: [{ step: 'make', id: 'ending' }] });
  await startedPage(e.page, base);
  await slow(e.page, 'en-vote'); await slow(e.page, 'en-real');
  assert.equal(await e.page.locator('.mk-real').count(), 0); assert.equal(await e.page.locator('[data-act="en-hear"]').count(), 0);
  assert.match(await e.page.locator('.ld-card').innerText(), /Kết thúc trong truyện/);
  await shotBoth(e.page, dir, 'M4c-no-retell');
  assert.deepEqual(e.errors, []);
  await e.context.close();
  FILES.retell = true;

  // a saved seat round, then talk.json is gone: the lesson moves on, no error
  const nf = await newPage(browser, assets, base, { lineup: null, ladder: MAKE_LADDER });
  await startedPage(nf.page, base);
  await gotoRound(nf.page, 'listen'); await goOn(nf.page, 'metoo'); await slow(nf.page, 'mt-team', '[data-t="0"]');
  await nf.page.reload(); await nf.page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await slow(nf.page, 'resume'); await sleep(200);
  assert.ok(await nf.page.locator('[data-act="mt-team"][data-t="0"]').isDisabled(), 'a reload never pays twice');
  FILES.talk = false;
  try {
    await nf.page.reload(); await nf.page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await slow(nf.page, 'resume'); await sleep(400);
    assert.equal((await st(nf.page)).rid, 'qmaker'); assert.deepEqual(nf.errors, []);
  } finally { FILES.talk = true; }
  await nf.context.close();
  ok('A saved step 7 round resumes without paying twice; without talk.json it moves on');

  // K4: a saved 6-row ladder game (before step 7) resumes in its own order
  const six = [{ step: 'recall', id: 'recall' }, { step: 'guess', id: 'walk' }, { step: 'listen', id: 'listen' }, { step: 'understand', id: 'battle' }, { step: 'remember', id: 'ghost' }, { step: 'tell', id: 'retell' }];
  const o = await newPage(browser, assets, base, { lineup: null, ladder: six, last: LAST_C1('L1_Jan_28') });
  await startedPage(o.page, base); await goOn(o.page, 'walk');
  await o.page.reload(); await o.page.waitForSelector('[data-act="resume"]', { timeout: 15000 }); await slow(o.page, 'resume'); await sleep(200);
  assert.deepEqual((await st(o.page)).lineup, six.map(x => x.id)); assert.equal((await st(o.page)).rid, 'walk');
  assert.deepEqual(o.errors, []);
  await o.context.close();
  ok('K4: a saved 6-row game resumes in its own order');
}
async function make(browser, assets, base, ok, dir) {
  if (dir) fs.mkdirSync(dir, { recursive: true });
  for (const n of [4, 2, 1]) await makeRounds(browser, assets, base, ok, dir, n);
  await makeFiles(browser, assets, base, ok, dir);
  for (const n of [4, 2, 1]) await makeDoubleTap(browser, assets, base, ok, n);
  await tieTitle(browser, assets, base, ok, dir);
}

const shotRound = async (page, dir, name, label) => { await sleep(150); if (dir) await page.screenshot({ path: path.join(dir, name + '.png') }); await layoutCheck(page, label || name); };
async function ladderTeams(browser, assets, base, ok, dir) {
  FILES.retell = FILES.map = FILES.clips = true; FILES.failKey = '';
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: null, ladder: ALL9, last: LAST_C1('L1_Jan_28'), init: fixNow });
  await startedPage(page, base);
  await context.setOffline(true); // nothing is fetched after Start
  const names = (await st(page)).teams, G = () => gameNow(page);
  const first = () => page.locator('#app').innerText();
  const quiz = pack.extra.quiz;

  // ---- 1 recall (A1)
  assert.equal(await hdrText(page), 'Vòng 1 · Nhớ lại · Nhớ truyện hôm trước'); assert.match(await page.locator('.round small').innerText(), /Hôm trước mình học truyện gì/);
  let s = await st(page);
  assert.equal(s.rid, 'recall'); assert.equal(s.sub.qs.length, 3); assert.equal(s.sub.k, 0);
  assert.equal(await page.locator('.ld-strip .ld-sq').count(), 5, 'yesterday\'s pictures are on top'); assert.match(await page.locator('.stage').first().innerText(), /A Walk by the River\s*\n?\s*Câu 1\/3/);
  assert.equal(await page.locator('.ans .a').count(), 4);
  assert.equal(await page.locator('.ans .a.right').count(), 0, 'the answer is hidden');
  assert.ok(await page.locator('[data-act="rc-team"]').first().isDisabled(), 'no points before the answer is shown');
  await shotRound(page, dir, 'A1-recall');
  for (let k = 0; k < 3; k++) {
    s = await st(page);
    assert.match(await page.locator('.ld-q').innerText(), new RegExp(s.sub.qs[k].q.replace('?', '\\?')));
    await click(page, 'rc-show');
    assert.equal(await page.locator('.ans .a.right').count(), 1); assert.match(await page.locator('.ans .a.right').innerText(), /right \d+/);
    const before = (await sc(page))[0];
    await click(page, 'rc-team', '[data-t="0"]');
    assert.equal((await sc(page))[0], before + 10);
    assert.ok(await page.locator('[data-act="rc-team"][data-t="0"]').isDisabled(), 'one payment per team per question');
    await page.keyboard.press('2'); assert.equal((await sc(page))[1], k * 10 + 10, 'key 2 pays team 2 once');
    await page.keyboard.press('2'); assert.equal((await sc(page))[1], k * 10 + 10);
    if (k < 2) await click(page, 'rc-next'); else assert.equal(await page.locator('[data-act="rc-next"]').count(), 0, 'the last question: the way on is Vòng tiếp');
  }
  assert.deepEqual(await sc(page), [30, 30, 0, 0]);
  await click(page, 'next-round');

  // ---- 2 walk (A2)
  await page.waitForFunction(() => window.__state().rid === 'walk');
  assert.equal(await hdrText(page), 'Vòng 2 · Đoán · Xem tranh đoán truyện');
  for (let k = 0; k < 5; k++) {
    assert.match(await page.locator('.ld-dots span').first().innerText(), new RegExp(`Tranh ${k + 1}/5`));
    assert.ok((await first()).includes(RETELL.lines[k].keys[0]), 'the key-word chip: ' + RETELL.lines[k].keys[0]);
    assert.match(await first(), /What do you see\?\s*What will happen\?/); assert.match(await first(), /I think …/);
    if (k === 0) await shotRound(page, dir, 'A2-walk');
    const b = (await sc(page))[2];
    await click(page, 'wk-team', '[data-t="2"]'); assert.equal((await sc(page))[2], b + 10);
    assert.ok(await page.locator('[data-act="wk-team"][data-t="2"]').isDisabled());
    if (k < 4) await click(page, 'wk-next');
  }
  assert.match(await first(), /Nghe để xem mình đoán đúng không!/, 'the last picture says what comes next');
  assert.deepEqual(await sc(page), [30, 30, 50, 0]);
  await click(page, 'next-round');

  // ---- 3 stops (A3)
  await page.waitForFunction(() => window.__state().rid === 'stops');
  assert.equal(await hdrText(page), 'Vòng 3 · Nghe · Nghe và đoán');
  const sp = stopPlan(sentences, nPanels());
  assert.deepEqual(sp.map(x => x.pic), [2, 4]);
  for (let i = 0; i < sp.length; i++) {
    await page.waitForFunction(i => { const x = window.__state().sub; return x && x.phase === 'stop' && x.at === i; }, i, { timeout: 20000 });
    s = await st(page);
    assert.equal(s.sub.si, sp[i].si); assert.equal(sentences[s.sub.si].si, sp[i].pic, 'it stops before a sentence of picture ' + sp[i].pic); assert.equal(sentences[s.sub.si - 1].si, sp[i].pic - 1, 'and it is the FIRST sentence of that picture');
    assert.equal(await page.locator('.ld-ch').count(), 3); assert.match(await first(), /What happens next\?/); assert.match(await first(), new RegExp(`Đã nghe đến tranh ${sp[i].pic}`)); assert.match(await first(), /Truyện đang dừng/);
    assert.equal(await page.locator('.ld-strip .ld-sq:not(.dim)').count(), sp[i].pic, 'only the pictures heard so far are lit');
    assert.equal(await page.locator('.ld-ch.right').count(), 0);
    if (i === 0) await shotRound(page, dir, 'A3-stops');
    await click(page, 'sp-show');
    assert.equal(await page.locator('.ld-ch.right').count(), 1);
    assert.equal((await page.locator('.ld-ch.right').innerText()).replace(/^[ABC]\s*/, ''), stripStarter(RETELL.lines[sp[i].pic].say), 'the right choice is the retell line of the next picture, without its starter');
    for (const t of await page.locator('.ld-ch').allInnerTexts()) assert.doesNotMatch(t, /\b(First|Then|After that|Next|In the end),/);
    const b = (await sc(page))[3];
    await click(page, 'sp-team', '[data-t="3"]'); assert.equal((await sc(page))[3], b + 10); assert.ok(await page.locator('[data-act="sp-team"][data-t="3"]').isDisabled());
    await click(page, 'sp-go');
  }
  await page.waitForFunction(() => window.__state().sub.phase === 'done', null, { timeout: 20000 });
  assert.match(await first(), /Hết truyện/); assert.equal(await page.locator('[data-act="next-round"]').first().isVisible(), true);
  assert.equal((await st(page)).listened, 1, 'the stops round counts as one listen');
  assert.deepEqual(await sc(page), [30, 30, 50, 20]);
  await click(page, 'next-round');

  // ---- 4 truefalse (A4, A4b)
  await page.waitForFunction(() => window.__state().rid === 'truefalse');
  assert.equal(await hdrText(page), 'Vòng 4 · Hiểu · Đúng thì đứng');
  s = await st(page); const seed = (await G()).seed;
  assert.deepEqual(s.sub.items, truefalseItems(sentences, pack.extra.fix, seed), 'items come from the pure rule');
  const items = s.sub.items;
  assert.ok(items.length >= 4 && items.length <= 8); assert.equal(new Set(items.map(x => x.s)).size, items.length);
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    assert.equal((await page.locator('.ld-bigs').innerText()).trim(), it.shown, 'the sentence on screen');
    if (it.isFalse) assert.notEqual(it.shown, sentences[it.s].text, 'a false sentence really differs from the book');
    assert.match(await first(), /ĐỨNG/); assert.match(await first(), /NGỒI/); assert.match(await first(), new RegExp(`Câu ${k + 1}/${items.length}`));
    if (k === 0) await shotRound(page, dir, 'A4-truefalse');
    await click(page, 'tf-show');
    assert.match(await cleanText(page, '.ld-verdict'), it.isFalse ? /FALSE · Câu này sai: cả lớp ngồi là đúng rồi!/ : /TRUE · Câu này đúng: cả lớp đứng là đúng rồi!/);
    if (it.isFalse) { assert.equal(await page.locator('.ld-bigs s').count(), 1); assert.equal((await page.locator('.ld-bigs s').innerText()).toLowerCase(), it.fake.toLowerCase()); assert.equal((await page.locator('.ld-bigs u').innerText()), it.word); assert.equal(await page.locator('.ld-sign.win').innerText().then(t => /NGỒI/.test(t)), true); }
    else assert.equal(await page.locator('.ld-bigs s').count(), 0);
    assert.equal(await page.locator('.ld-pic').count(), 1, 'the picture panel of the sentence');
    if (k === 0 || k === 1) await shotRound(page, dir, 'A4b-truefalse-answer-' + k);
    const b = (await sc(page))[k % 4];
    await click(page, 'tf-team', `[data-t="${k % 4}"]`); assert.equal((await sc(page))[k % 4], b + 10);
    if (k < items.length - 1) await click(page, 'tf-next');
  }
  assert.equal(await page.locator('[data-act="tf-next"]').count(), 0);
  await click(page, 'next-round');

  // ---- 4b beforeafter (A5)
  await page.waitForFunction(() => window.__state().rid === 'beforeafter');
  assert.equal(await hdrText(page), 'Vòng 5 · Hiểu · Trước hay sau?');
  s = await st(page); assert.equal(s.sub.pairs.length, 5);
  for (let k = 0; k < 5; k++) {
    const pr = s.sub.pairs[k];
    assert.match(await first(), new RegExp(`Cặp ${k + 1}/5`)); assert.match(await first(), /Which came first\?/);
    const txt = await page.locator('.ld-ev .tx').allInnerTexts();
    assert.deepEqual(txt, [stripStarter(RETELL.lines[pr.a].say), stripStarter(RETELL.lines[pr.b].say)]);
    assert.equal(await page.locator('.ld-pic.hid').count(), 2, 'both pictures are hidden');
    if (k === 0) await shotRound(page, dir, 'A5-beforeafter');
    await click(page, 'ba-show');
    assert.equal(await page.locator('.ld-pic.hid').count(), 0); assert.equal(await page.locator('.ld-ev.ref').count(), 1);
    assert.equal((await page.locator('.ld-ev.ref .tx').innerText()), stripStarter(RETELL.lines[pr.first].say), 'the earlier card is marked');
    if (k === 0) await shotRound(page, dir, 'A5b-beforeafter-answer');
    const b = (await sc(page))[1]; await click(page, 'ba-team', '[data-t="1"]'); assert.equal((await sc(page))[1], b + 10);
    if (k < 4) await click(page, 'ba-next');
  }
  await click(page, 'next-round');

  // ---- 5 disappear (A6, A6b)
  await page.waitForFunction(() => window.__state().rid === 'disappear');
  assert.equal(await hdrText(page), 'Vòng 6 · Ghi nhớ · Truyện biến mất');
  const before5 = await sc(page);
  const lineTxt = () => page.locator('.ld-sl > div').allInnerTexts();
  assert.deepEqual((await lineTxt()).map(t => t.replace(/\s+/g, ' ').trim()), RETELL.lines.map(l => l.say), 'stage 1: the full lines');
  assert.equal(await page.locator('.ld-sl .ld-sq').count(), 5); assert.match(await first(), /Lần 1\/5/); assert.ok(await page.locator('[data-act="di-back"]').isDisabled());
  assert.equal(await page.locator('[data-act="di-play"]').count(), 1, 'the voice button shows when every clip loaded');
  const words = t => t.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
  let prevWords = Infinity;
  for (let stage = 2; stage <= 5; stage++) {
    await click(page, 'di-more'); await sleep(60);
    const t = (await lineTxt()).map(x => x.replace(/\s+/g, ' ').trim());
    const n = t.reduce((a, x) => a + words(x), 0);
    assert.ok(n < prevWords || stage === 5 && n === 0, `stage ${stage}: fewer words (${n} < ${prevWords})`); prevWords = n;
    assert.equal((await st(page)).sub.stage, stage);
    if (stage === 2) { RETELL.lines.forEach((l, i) => l.keys.forEach(k => assert.ok(!t[i].includes(k), `stage 2 hides the key word ${k}`))); assert.ok(t[0].includes('First,')); assert.ok(await page.locator('.ld-bl').count() >= 5); await shotRound(page, dir, 'A6-disappear-2'); }
    if (stage === 3) await shotRound(page, dir, 'A6-disappear-3');
    if (stage === 4) { assert.deepEqual(t, ['First,', 'Then,', 'After that,', 'Next,', 'In the end,'], 'stage 4: only the starters'); assert.equal(await page.locator('.ld-st').count(), 8, 'one highlight per starter word'); await shotRound(page, dir, 'A6b-disappear-4'); }
    if (stage === 5) { assert.deepEqual(t, ['', '', '', '', ''], 'stage 5: only the pictures'); await shotRound(page, dir, 'A6-disappear-5'); }
  }
  assert.deepEqual(await sc(page), before5.map(x => x + 10), 'reaching stage 5 pays every team +10');
  await click(page, 'di-back'); await click(page, 'di-more');
  assert.deepEqual(await sc(page), before5.map(x => x + 10), 'once only');
  await click(page, 'di-back'); await click(page, 'di-back'); await click(page, 'di-back'); await click(page, 'di-back');
  assert.equal((await st(page)).sub.stage, 1); const full = (await lineTxt()).map(t => t.replace(/\s+/g, ' ').trim()); assert.deepEqual(full, RETELL.lines.map(l => l.say));
  await click(page, 'di-more'); await click(page, 'di-more'); const a3 = await lineTxt(); await click(page, 'di-more'); await click(page, 'di-back'); assert.deepEqual(await lineTxt(), a3, 'stage 3 hides the same words every time');
  await click(page, 'di-play'); await sleep(300); assert.match(await page.locator('[data-act="di-play"]').innerText(), /Dừng/); await click(page, 'di-play');
  await click(page, 'next-round');

  // ---- 5 map (A7)
  await page.waitForFunction(() => window.__state().rid === 'map');
  assert.equal(await hdrText(page), 'Vòng 7 · Ghi nhớ · Bản đồ truyện');
  assert.equal(await page.locator('.ld-mb.hide2').count(), 3); assert.equal(await page.locator('.ld-mb .e').count(), 0, 'no emoji faces: there is no data for them');
  assert.equal(await page.locator('.ld-strip .ld-sq').count(), 5);
  await shotRound(page, dir, 'A7-map');
  const bm = await sc(page);
  for (let i = 0; i < 3; i++) {
    await click(page, 'mp-show', `[data-i="${i}"]`);
    assert.match(await page.locator('.ld-mb:not(.hide2)').nth(i).innerText(), new RegExp(MAP.boxes[i].q.replace('?', '\\?')));
    assert.ok((await page.locator('.ld-mb:not(.hide2)').nth(i).innerText()).includes(MAP.boxes[i].a));
    await click(page, 'mp-team', `[data-t="${i}"]`); assert.equal((await sc(page))[i], bm[i] + 10);
    assert.ok(await page.locator(`[data-act="mp-team"][data-t="${i}"]`).isDisabled());
    if (i === 0) await shotRound(page, dir, 'A7b-map-1');
  }
  assert.equal(await page.locator('[data-act="mp-next"]').count(), 0); assert.equal(await page.locator('.ld-mb.hide2').count(), 0);
  await click(page, 'next-round');

  // ---- 5 missing (A8)
  await page.waitForFunction(() => window.__state().rid === 'missing');
  assert.equal(await hdrText(page), 'Vòng 8 · Ghi nhớ · Tranh nào biến mất?');
  s = await st(page); assert.equal(s.sub.plan.length, 3); assert.equal(new Set(s.sub.plan).size, 3);
  for (let k = 0; k < 3; k++) {
    const hid = s.sub.plan[k];
    assert.equal(await page.locator('.ld-pic.slot').count(), 1); assert.equal(await page.locator('.ld-pics .ld-pic').count(), 5);
    assert.equal(await page.locator('.ld-pics .ld-pic').nth(hid).evaluate(e => e.classList.contains('slot')), true, 'the hidden picture is the planned one');
    assert.match(await first(), /Which picture is missing\?/); assert.match(await first(), /What happens in it\?/);
    if (k === 0) await shotRound(page, dir, 'A8-missing');
    await click(page, 'ms-show');
    assert.equal(await page.locator('.ld-pic.slot').count(), 0); assert.match(await first(), new RegExp(RETELL.lines[hid].say.replace(/[.,]/g, '\\$&')));
    const b = (await sc(page))[0]; await click(page, 'ms-team', '[data-t="0"]'); assert.equal((await sc(page))[0], b + 10);
    if (k === 0) await shotRound(page, dir, 'A8b-missing-answer');
    if (k < 2) await click(page, 'ms-next');
  }
  await click(page, 'next-round');

  // ---- 6 silent (A9, A9b)
  await page.waitForFunction(() => window.__state().rid === 'silent');
  assert.equal(await hdrText(page), 'Vòng 9 · Kể lại · Tranh không lời');
  s = await st(page);
  const sb = await sc(page);
  assert.match(await first(), new RegExp(`${names[0]}, your turn!`)); assert.match(await first(), /Tell the story of this picture!/);
  assert.equal(await page.locator('.ld-model.no').count(), 1, 'no model line yet'); assert.ok(!(await first()).includes(RETELL.lines[0].say));
  await shotRound(page, dir, 'A9-silent');
  await click(page, 'sl-team', '[data-t="0"]'); assert.equal((await sc(page))[0], sb[0] + 10, 'told before the model: +10');
  await click(page, 'sl-model'); assert.match(await first(), /Câu mẫu · không cần giống từng chữ/); assert.ok((await first()).includes(RETELL.lines[0].say));
  await click(page, 'sl-team', '[data-t="1"]'); assert.equal((await sc(page))[1], sb[1] + 5, 'after the model: +5');
  assert.ok(await page.locator('[data-act="sl-team"][data-t="1"]').isDisabled());
  await shotRound(page, dir, 'A9b-silent-model');
  await click(page, 'sl-next');
  assert.equal((await st(page)).turn, 1); assert.match(await first(), new RegExp(`${names[1]}, your turn!`)); assert.equal(await page.locator('.ld-model.no').count(), 1);
  const b1 = (await sc(page))[1]; await click(page, 'sl-help'); assert.equal((await sc(page))[1], b1 + 5, '+5 (có giúp) pays the team on turn');
  assert.ok(await page.locator('[data-act="sl-help"]').isDisabled());
  for (let k = 1; k < 4; k++) await click(page, 'sl-next');
  assert.equal(await page.locator('[data-act="sl-next"]').count(), 0); 
  await click(page, 'next-round');

  // ---- 6 retell with the finished map beside it (A11); an old round in its new place
  await page.waitForFunction(() => window.__state().rid === 'retell');
  assert.equal(await hdrText(page), 'Vòng 10 · Kể lại · Kể tiếp sức'); assert.match(await page.locator('.round small').innerText(), /nhìn bản đồ truyện để nhớ/);
  assert.equal(await page.locator('.ld-mside .ld-mb.sd').count(), 3); assert.match(await page.locator('.ld-mside').innerText(), /Bản đồ truyện/); assert.ok((await page.locator('.ld-mside').innerText()).includes('Pip rolls it home.'));
  await shotRound(page, dir, 'A11-retell-map');
  await click(page, 'r6-award', '[data-p="10"]');
  assert.deepEqual(errors, [], 'no page errors, nothing fetched after Start');
  ok('L3 teams: recall, walk, stops (stops at the right sentence), truefalse (never a sentence the fake word did not change), beforeafter, disappear (all 5 stages), map (no emoji), missing, silent, retell + map; 4 teams, once per team per item');
  await context.close();

  // the retell round WITHOUT map in the lesson stays exactly as before
  const r2 = await newPage(browser, assets, base, { lineup: null, ladder: [{ step: 'listen', id: 'listen' }, { step: 'tell', id: 'retell' }], last: LAST_C1('L1_Jan_28') });
  await startedPage(r2.page, base);
  await click(r2.page, 'next-round'); await r2.page.waitForFunction(() => window.__state().rid === 'retell');
  assert.equal(await r2.page.locator('.ld-mside').count(), 0); assert.equal(await r2.page.locator('.stage.withmap').count(), 0);
  assert.equal(await hdrText(r2.page), 'Vòng 2 · Kể lại · Kể tiếp sức'); assert.doesNotMatch(await r2.page.locator('.round small').innerText(), /bản đồ/);
  assert.deepEqual(r2.errors, []);
  ok('A11: the retell round without a map round before it is exactly as today');
  await r2.context.close();

  // L6: 1024x768 and 1366x768: every new round laid out
  for (const [w, h] of [[1366, 768], [1024, 768]]) {
    const q = await newPage(browser, assets, base, { size: { width: w, height: h }, lineup: null, ladder: ALL9, last: LAST_C1('L1_Jan_28') });
    await startedPage(q.page, base);
    for (const id of ['recall', 'walk', 'stops', 'truefalse', 'beforeafter', 'disappear', 'map', 'missing', 'silent']) {
      await gotoRound(q.page, id);
      if (id === 'stops') await sleep(200);
      if (id === 'disappear' || id === 'beforeafter' || id === 'truefalse') await click(q.page, { disappear: 'di-more', beforeafter: 'ba-show', truefalse: 'tf-show' }[id]);
      if (id === 'map') await click(q.page, 'mp-show', '[data-i="1"]');
      if (id === 'missing') await click(q.page, 'ms-show');
      if (id === 'silent') await click(q.page, 'sl-model');
      await shotRound(q.page, dir, `${id}-${w}x${h}`, `${id} ${w}x${h}`);
      assert.ok(await q.page.locator('[data-act="next-round"], [data-act="mp-next"]').first().isVisible(), id + ': the way on is on screen');
    }
    assert.deepEqual(q.errors, []);
    await q.context.close();
  }
  ok('Every new round at 1366x768 and 1024x768: nothing cut or outside the picture, targets >= 44 px, the way on is visible');
}

async function ladderSolo(browser, assets, base, ok, dir) {
  FILES.retell = FILES.map = FILES.clips = true; FILES.failKey = '';
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: null, ladder: ALL9, last: LAST_C1('L1_Jan_28'), init: fixNow });
  await startSolo(page, base, { name: 'Minh' });
  await context.setOffline(true);
  const kid = async () => (await sc(page))[0], mon = async () => (await sc(page))[1];
  const quiet = label => noTeamWords(page, label);
  let s = await st(page);

  // recall: the teacher taps the option the child chose
  assert.equal(await hdrText(page), 'Vòng 1 · Nhớ lại · Nhớ truyện hôm trước');
  for (let k = 0; k < 3; k++) {
    s = await st(page); const opts = s.sub.qs[k].opts, right = opts.findIndex(o => o.correct), wrong = opts.findIndex(o => !o.correct);
    if (k === 0) { await shotRound(page, dir, 'A1-recall-solo'); }
    await page.locator(`[data-act="rc-pick"][data-i="${k === 1 ? wrong : right}"]`).click();
    if (k === 1) { assert.match(await page.locator('.msgline').innerText(), /Không sao con! Đáp án là/); assert.equal(await page.locator('.a.right').count(), 1, 'the right answer is shown'); assert.equal(await kid(), 10, 'a wrong tap pays nothing and costs nothing'); assert.equal(await mon(), 0); }
    else assert.match(await page.locator('.msgline').innerText(), /Đúng rồi/);
    await quiet('recall solo');
    if (k < 2) await click(page, 'rc-next');
  }
  assert.deepEqual(await sc(page), [20, 0]); await click(page, 'next-round');
  // walk
  await page.waitForFunction(() => window.__state().rid === 'walk');
  for (let k = 0; k < 5; k++) { await click(page, 'wk-team'); assert.ok(await page.locator('[data-act="wk-team"]').isDisabled()); if (k < 4) await click(page, 'wk-next'); }
  assert.deepEqual(await sc(page), [70, 0]); await quiet('walk solo'); await click(page, 'next-round');
  // stops
  await page.waitForFunction(() => window.__state().rid === 'stops');
  await page.waitForFunction(() => window.__state().sub.phase === 'stop', null, { timeout: 20000 });
  s = await st(page); await quiet('stops solo');
  await page.locator(`[data-act="sp-pick"][data-i="${s.sub.opts.findIndex(o => o.correct)}"]`).click();
  assert.equal(await kid(), 80); await shotRound(page, dir, 'A3-stops-solo');
  await click(page, 'next-round');
  // truefalse vs the Monster (A10): a wrong sign loses one heart gently; the Monster loses 1 per right sign
  await page.waitForFunction(() => window.__state().rid === 'truefalse');
  s = await st(page); const items = s.sub.items, K0 = await kid();
  assert.equal(s.sub.b.hearts, 3); assert.equal(s.sub.b.hp, s.sub.maxHp);
  await shotRound(page, dir, 'A10-truefalse-solo-start');
  const sign = (it, ok2) => ((it.isFalse ? '0' : '1') === (ok2 ? (it.isFalse ? '0' : '1') : (it.isFalse ? '1' : '0')) ? (it.isFalse ? '0' : '1') : (it.isFalse ? '1' : '0')); // the sign that is right (ok2) or wrong
  await page.locator(`[data-act="tf-sign"][data-v="${sign(items[0], false)}"]`).click();
  assert.match(await page.locator('.msgline').innerText(), /Không sao con! Câu này (sai|đúng)/); assert.equal((await st(page)).sub.b.hearts, 2); await shotRound(page, dir, 'A10-truefalse-solo');
  await quiet('truefalse solo'); await click(page, 'tf-next');
  for (let k = 1; k < items.length; k++) { await page.locator(`[data-act="tf-sign"][data-v="${sign(items[k], true)}"]`).click(); if (k < items.length - 1) await click(page, 'tf-next'); await quiet('truefalse solo'); }
  s = await st(page); assert.equal(s.sub.b.over, 'win'); assert.equal(s.sub.b.hp, 0); assert.match(await first2(page), /Quái vật gục rồi!/); assert.equal(await kid(), K0 + 10, 'a win pays the kid +10');
  await shotRound(page, dir, 'A10-truefalse-solo-win');
  await click(page, 'next-round');
  // beforeafter
  await page.waitForFunction(() => window.__state().rid === 'beforeafter');
  s = await st(page); const K1 = await kid();
  for (let k = 0; k < 5; k++) {
    const pr = s.sub.pairs[k], rightV = pr.a === pr.first ? 'a' : 'b', wrongV = rightV === 'a' ? 'b' : 'a';
    await page.locator(`[data-act="ba-pick"][data-v="${k === 0 ? wrongV : rightV}"]`).click();
    if (k === 0) assert.match(await page.locator('.msgline').innerText(), /Không sao con!/);
    if (k < 4) await click(page, 'ba-next');
  }
  assert.equal(await kid(), K1 + 40, 'four right, one gentle miss'); await quiet('beforeafter solo'); await click(page, 'next-round');
  // disappear
  await page.waitForFunction(() => window.__state().rid === 'disappear');
  const K2 = await kid(); for (let i = 0; i < 4; i++) await click(page, 'di-more');
  assert.equal(await kid(), K2 + 10); assert.equal(await mon(), 0); await quiet('disappear solo'); await click(page, 'next-round');
  // map
  await page.waitForFunction(() => window.__state().rid === 'map');
  const K3 = await kid();
  for (let i = 0; i < 3; i++) { await click(page, 'mp-show', `[data-i="${i}"]`); await click(page, 'mp-team'); }
  assert.equal(await kid(), K3 + 30); await quiet('map solo'); await click(page, 'next-round');
  // missing
  await page.waitForFunction(() => window.__state().rid === 'missing');
  const K4 = await kid();
  for (let k = 0; k < 3; k++) { await click(page, 'ms-show'); await click(page, 'ms-team'); if (k < 2) await click(page, 'ms-next'); }
  assert.equal(await kid(), K4 + 30); await quiet('missing solo'); await click(page, 'next-round');
  // silent: the child tells every picture
  await page.waitForFunction(() => window.__state().rid === 'silent');
  const K5 = await kid();
  assert.match(await first2(page), /Minh, your turn!/);
  await click(page, 'sl-team'); assert.equal(await kid(), K5 + 10); assert.ok(await page.locator('[data-act="sl-team"]').isDisabled());
  await click(page, 'sl-model'); await quiet('silent solo'); await click(page, 'sl-next');
  assert.match(await first2(page), /Minh, your turn!/); await click(page, 'sl-help'); assert.equal(await kid(), K5 + 15);
  for (let k = 2; k < 5; k++) await click(page, 'sl-next');
  await click(page, 'next-round');
  // retell + the finished map as a thin strip
  await page.waitForFunction(() => window.__state().rid === 'retell');
  assert.equal(await page.locator('.ld-mstrip .ld-mb.sd').count(), 3); await quiet('retell solo'); await shotRound(page, dir, 'A11-retell-map-solo');
  assert.deepEqual(errors, [], 'no page errors, nothing fetched after Start');
  ok('L3 one child: recall (tap the chosen answer, a miss is gentle), walk, stops, truefalse vs the Monster (3 hearts, win +10), beforeafter, disappear, map, missing, silent, retell + map strip; no team words');
  await context.close();
}
const first2 = page => page.locator('#app').innerText();

// Is this option text one of the pack's real sentences, or the real sentence of this turn with the word swapped?
const realSentence = txt => sentences.some(s => s.text === txt);
const tap = async (page, sel) => { await page.locator(sel).first().click(); await sleep(40); };

async function mixTeams(browser, assets, base, ok, dir) {
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: NEW_LINEUP, init: fixNow });
  await startedPage(page, base);
  await context.setOffline(true); // nothing is fetched after Start
  const shot = async name => { await layoutCheck(page, 'teams ' + name); if (dir) { await sleep(120); await page.screenshot({ path: path.join(dir, name + '.png') }); } };
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'order');

  // ---- Xếp tranh
  let s = await st(page);
  assert.equal(s.sub.shown.length, nPanels()); assert.equal(await page.locator('.pc .lt').count(), nPanels());
  assert.equal(await page.locator('.round b').innerText(), 'Vòng 2 · Xếp tranh');
  await shot('L1-order-start');
  await click(page, 'ord-team', '[data-t="0"]');
  s = await st(page); assert.deepEqual(s.scores, [10, 0, 0, 0]); assert.equal(s.sub.k, 1); assert.equal(s.sub.nums[0], 1);
  await sleep(400);
  await page.keyboard.press('w'); // wrong: the next team (Sky, then Leaf) may try
  s = await st(page); assert.deepEqual(s.sub.tried, [1]); assert.equal(s.sub.turn, 2); assert.deepEqual(s.scores, [10, 0, 0, 0], 'a wrong try gives no points');
  assert.equal(await page.locator('[data-act="ord-team"][data-t="1"]').isDisabled(), true, 'a team that tried cannot be paid for this picture');
  await sleep(400);
  await click(page, 'ord-team', '[data-t="2"]');
  s = await st(page); assert.deepEqual(s.scores, [10, 0, 5, 0], 'the next team that is right gets +5'); assert.equal(s.sub.k, 2);
  await sleep(400);
  await page.keyboard.press('4'); s = await st(page); assert.deepEqual(s.scores, [10, 0, 5, 10]); assert.equal(s.sub.k, 3);
  // a held key (repeat) and a double tap pay one picture, not every remaining one
  await page.evaluate(() => { for (let i = 0; i < 5; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', repeat: true, bubbles: true })); });
  s = await st(page); assert.deepEqual(s.scores, [10, 0, 5, 10], 'held keys are ignored'); assert.equal(s.sub.k, 3);
  await sleep(400);
  await page.locator('[data-act="ord-team"][data-t="0"]').dblclick();
  s = await st(page); assert.equal(s.sub.k, 4, 'a double tap pays one picture'); assert.equal(s.scores[0], 20);
  assert.ok((await page.locator('.pc.right').count()) === 4, 'four pictures have their number');
  await shot('L1-order-mid');
  await click(page, 'ord-reveal');
  assert.equal(await page.locator('.pc .onum').count(), nPanels(), 'Hiện số shows every number');
  assert.equal(await page.locator('[data-act="ord-team"]').first().isDisabled(), true);
  assert.match(await cleanText(page, '.ordline'), /Thứ tự đúng/);
  await shot('L1-order-end');
  ok('Xếp tranh (4 teams): +10, wrong then next team +5, tried team blocked, key 4, Hiện số, Thứ tự đúng');
  const afterOrder = (await st(page)).scores;
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'battle');

  // ---- Đấu quái vật
  s = await st(page);
  const seed = (await gameNow(page)).seed, quiz = pack.extra.quiz;
  const opts = () => st(page).then(x => { const qi = x.sub.queue[x.sub.k]; return battleOptions(quiz[qi].a, seed, qi); });
  const sel = async kind => { const o = await opts(); return o.findIndex(a => (kind === 'right') === a.correct); };
  assert.equal(s.sub.hp, 7); assert.equal(s.sub.hearts, 5); assert.equal(await page.locator('.a').count(), 3, '3 options');
  assert.match(await page.locator('.hearts').innerText(), /❤️❤️❤️❤️❤️/);
  assert.ok(await page.locator('.den svg.mon').count(), 'the real Monster is drawn'); assert.ok((await page.locator('.den svg.mon path').count()) >= 3, 'monsterSvg paths');
  await tap(page, `.a[data-i="${await sel('wrong')}"]`);
  s = await st(page); assert.equal(s.sub.hearts, 4); assert.equal(s.sub.hp, 7);
  let txt = await cleanText(page, '#app');
  assert.match(txt, /Gần rồi!/); assert.match(txt, /Không sao! Đáp án là “/); assert.doesNotMatch(txt, /Ouch|sai rồi|thua|fail|Ngu/i, 'no harsh line');
  await shot('L2-battle-wrong');
  await click(page, 'bat-next');
  await tap(page, `.a[data-i="${await sel('right')}"]`);
  s = await st(page); assert.equal(s.sub.hp, 6);
  txt = await cleanText(page, '#app'); assert.match(txt, /Ui da!/); assert.doesNotMatch(txt, /Ouch/); assert.match(txt, /Cả lớp giỏi quá, quái vật còn 6 máu/);
  await shot('L2-battle-right');
  assert.equal(await page.locator('.a').first().isDisabled(), true, 'one answer per question');
  for (let i = 0; i < 6; i++) { await click(page, 'bat-next'); await page.keyboard.press(String((await sel('right')) + 1)); } // keys 1-3 choose
  s = await st(page); assert.equal(s.sub.over, 'win'); assert.equal(s.sub.hp, 0);
  assert.deepEqual(s.scores, afterOrder.map(x => x + 10), 'a win pays every team +10');
  assert.match(await cleanText(page, '.q'), /Quái vật gục rồi! Cả lớp giỏi quá!/);
  await shot('L2-battle-win');
  assert.equal(await page.locator('[data-act="next-round"]').count(), 1);
  ok('Đấu quái vật (4 teams): 7 health / 5 hearts / 3 options, "Gần rồi!" + gentle answer, "Ui da!", keys 1-3, win pays every team +10');
  const afterBattle = (await st(page)).scores;
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'ghost');

  // ---- Từ bóng ma
  await page.waitForFunction(() => window.__state().sub.phase === 'wait', null, { timeout: 15000 });
  s = await st(page);
  assert.ok(s.sub.plan.length >= 4 && s.sub.plan.length <= 6);
  const it = s.sub.plan[0], sen = sentences[it.si];
  assert.ok(it.stop > sen.s && it.stop < sen.words[it.wi][1], 'the book stops before the last content word starts');
  assert.match(await cleanText(page, '.heard'), /👻 \?\?\?\?\?/);
  assert.ok(!(await cleanText(page, '.heard')).includes(it.word.replace(/[^A-Za-z']/g, '')), 'the word is not on screen yet');
  await shot('L3-ghost-wait');
  await page.keyboard.press('2');
  s = await st(page); assert.deepEqual(s.scores, afterBattle.map((x, i) => x + (i === 1 ? 10 : 0))); assert.equal(s.sub.phase, 'shown');
  assert.equal(await cleanText(page, '.gword'), it.word.replace(/[^A-Za-z']/g, ''));
  await shot('L3-ghost-shown');
  await click(page, 'gh-next');
  await page.waitForFunction(() => window.__state().sub.phase === 'wait', null, { timeout: 15000 });
  const before = (await st(page)).scores;
  await click(page, 'gh-show'); assert.deepEqual((await st(page)).scores, before, '"Hiện từ" gives no points');
  assert.equal(await page.locator('[data-act="gh-team"]').first().isDisabled(), true);
  for (let i = s.sub.k + 2; i < s.sub.plan.length; i++) await click(page, 'gh-next');
  await click(page, 'gh-again'); // replay is always allowed
  assert.equal(await page.locator('[data-act="gh-next"]').count(), 0, 'the last word shows the round button');
  ok('Từ bóng ma (4 teams): stops before the last content word, word hidden then shown, +10 to the team, Hiện từ = no points, Nghe lại');
  const afterGhost = (await st(page)).scores;
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'lie');

  // ---- Ai nói dối?
  s = await st(page);
  assert.ok(s.sub.plan.length >= 3, 'at least 3 turns'); assert.equal(s.sub.plan.length, 4, '4 teams: 4 turns');
  const lieOpts = async () => (await page.locator('.lie span[lang]').allInnerTexts()).map(t => t.replace(/\n.*/s, '').trim());
  let li = s.sub.plan[0];
  let texts = await lieOpts(); assert.equal(texts.length, 3);
  texts.forEach((t, i) => { if (li.win[i] === li.s) return; assert.ok(realSentence(t), 'a neighbour is a real sentence: ' + t); });
  assert.ok(li.win.includes(li.s) && li.win.every(i => sentences[i]), 'the window is made of real sentences');
  assert.ok(!(await page.locator('.lie .fake').count()), 'the fake word is not red before it is found');
  assert.notEqual(texts[li.win.indexOf(li.s)], sentences[li.s].text, 'the shown sentence has the swapped word');
  await shot('L5-lie-step1');
  const wrongI = li.win.findIndex(i => i !== li.s);
  await tap(page, `.lie[data-i="${wrongI}"]`);
  s = await st(page); assert.equal(s.turn, 1, 'a wrong pick lets the next team try'); assert.deepEqual(s.scores, afterGhost, 'no points for a wrong pick');
  await tap(page, `.lie[data-i="${li.win.indexOf(li.s)}"]`);
  assert.equal(await page.locator('.lie .fake').count(), 1, 'the fake word turns red'); assert.equal(await page.locator('.lie .fake').innerText(), (sentences[li.s].text.match(new RegExp(li.word, 'i'))[0][0] === li.word[0].toUpperCase() ? li.fake[0].toUpperCase() + li.fake.slice(1) : li.fake));
  assert.match(await cleanText(page, '.box'), /Bước 2: nói lại câu đúng/);
  await shot('L5-lie-step2');
  await click(page, 'li-help'); // helped: +5 instead of +10
  await click(page, 'li-say');
  s = await st(page); assert.deepEqual(s.scores, afterGhost.map((x, i) => x + (i === 1 ? 5 : 0)), 'after hearing the book, Nói đúng gives +5');
  assert.match(await cleanText(page, '.say2'), new RegExp(li.word));
  await shot('L5-lie-done');
  for (let t = 1; t < 4; t++) { await click(page, 'li-next'); li = (await st(page)).sub.plan[t]; await tap(page, `.lie[data-i="${li.win.indexOf(li.s)}"]`); await click(page, 'li-say'); }
  s = await st(page); assert.deepEqual(s.scores, afterGhost.map((x, i) => x + [10, 5, 10, 10][i]), 'every turn was played: team 2 after the wrong pass (+5 with the book), then teams 3, 4 and 1 (+10 each)');
  ok('Ai nói dối? (4 teams): 3 real sentences, fake word red when found, wrong pick passes the turn, +10 / +5 after hearing the book, one turn per team');
  const afterLie = (await st(page)).scores;
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'voices');

  // ---- Giọng ngộ nghĩnh
  s = await st(page);
  assert.equal(s.sub.plan.length, 8, '2 sentences per team');
  assert.equal(await page.locator('.round .tag, #app .tag').count(), 0);
  const v0 = s.sub.voice; await click(page, 'vo-spin'); s = await st(page); assert.notEqual(s.sub.voice, v0, 'a respin gives another voice');
  assert.match(await cleanText(page, '.vcard'), /giọng hôm nay/i); assert.equal(await page.locator('.vchips span').count(), 5);
  await shot('L4-voices');
  await click(page, 'vo-listen');
  assert.match(await cleanText(page, '[data-act="vo-team"]'), /\+5/, 'after the book helped it is +5');
  await click(page, 'vo-team');
  s = await st(page); assert.deepEqual(s.scores, afterLie.map((x, i) => x + (i === 0 ? 5 : 0)));
  assert.equal(await page.locator('[data-act="vo-team"]').isDisabled(), true, 'paid once per turn');
  await click(page, 'vo-next');
  await page.keyboard.press('2'); s = await st(page); assert.equal(s.scores[1], afterLie[1] + 10, 'team 2 key pays the team whose turn it is');
  await page.keyboard.press('1'); assert.equal((await st(page)).scores[0], afterLie[0] + 5, 'another team\'s key pays nothing');
  for (let i = 0; i < 6; i++) await click(page, 'vo-next');
  assert.equal(await page.locator('[data-act="vo-next"]').count(), 0); assert.match(await page.locator('[data-act="next-round"]').innerText(), /Kết thúc ▶/);
  ok('Giọng ngộ nghĩnh (4 teams): 8 turns, voice spin, Nghe sách then +5, +10 by key, the last slot says Kết thúc');
  await click(page, 'next-round');
  await page.waitForSelector('.stage.end');
  if (dir) await page.screenshot({ path: path.join(dir, 'end-with-ghost-buttons.png') }); // the old screen whose "Play again" / "New story" are .btn.ghost
  assert.deepEqual(errors, [], 'no page errors in the 4-team journey');
  await context.close();
}

async function mixSolo(browser, assets, base, ok, dir) {
  const { context, page, errors } = await newPage(browser, assets, base, { lineup: NEW_LINEUP, init: fixNow });
  await startSolo(page, base, { name: 'Minh' });
  await context.setOffline(true);
  const shot = async name => { await layoutCheck(page, 'solo ' + name); await noTeamWords(page, name); if (dir) { await sleep(120); await page.screenshot({ path: path.join(dir, name + '.png') }); } };
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'order');
  // order
  await click(page, 'ord-team', '[data-t="0"]'); let s = await st(page); assert.deepEqual(s.scores, [10, 0]);
  await sleep(400);
  await page.keyboard.press('w'); s = await st(page); assert.deepEqual(s.scores, [10, 5], 'a wrong naming gives the Monster +5');
  await sleep(400);
  await click(page, 'ord-team', '[data-t="0"]'); s = await st(page); assert.deepEqual(s.scores, [15, 5], 'a second try that is right gives +5');
  await shot('L1-order-solo');
  await click(page, 'ord-reveal');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'battle');
  // battle: lose with 3 hearts (warm, no points)
  const seed = (await gameNow(page)).seed, quiz = pack.extra.quiz;
  const pickKind = async kind => { const x = await st(page); const qi = x.sub.queue[x.sub.k], o = battleOptions(quiz[qi].a, seed, qi); return o.findIndex(a => (kind === 'right') === a.correct); };
  assert.equal((await st(page)).sub.hearts, 3);
  assert.match(await page.locator('.hearts').innerText(), /❤️❤️❤️/);
  const sc = (await st(page)).scores;
  await tap(page, `.a[data-i="${await pickKind('wrong')}"]`);
  assert.match(await cleanText(page, '.msgline'), /Không sao con! Đáp án là “/);
  await shot('L2-battle-solo');
  await click(page, 'bat-next'); await tap(page, `.a[data-i="${await pickKind('wrong')}"]`); await click(page, 'bat-next'); await tap(page, `.a[data-i="${await pickKind('wrong')}"]`);
  s = await st(page); assert.equal(s.sub.over, 'lose'); assert.deepEqual(s.scores, sc, 'losing gives no points and takes none');
  const lt = await cleanText(page, '#app'); assert.match(lt, /Quái vật thắng lần này, lần sau mình thắng nhé!/); assert.doesNotMatch(lt, /Minh.*thua|you lost|failed/i);
  await shot('L2-battle-lose');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'ghost');
  // ghost: shout then "Hiện từ" gives the Monster the word
  await page.waitForFunction(() => window.__state().sub.phase === 'wait', null, { timeout: 15000 });
  await page.keyboard.press('1'); s = await st(page); assert.deepEqual(s.scores, [sc[0] + 10, sc[1]]);
  await click(page, 'gh-next');
  await page.waitForFunction(() => window.__state().sub.phase === 'wait', null, { timeout: 15000 });
  await click(page, 'gh-show'); s = await st(page); assert.deepEqual(s.scores, [sc[0] + 10, sc[1] + 5], 'the Monster gets the word nobody shouted');
  await shot('L3-ghost-solo');
  while (await page.locator('[data-act="gh-next"]').count()) await click(page, 'gh-next');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'lie');
  // lie
  s = await st(page); assert.equal(s.sub.plan.length, 4, 'solo: 4 turns');
  const li = s.sub.plan[0], wrongI = li.win.findIndex(i => i !== li.s), b0 = s.scores;
  await tap(page, `.lie[data-i="${wrongI}"]`); s = await st(page); assert.deepEqual(s.scores, [b0[0], b0[1] + 5], 'a wrong pick: the Monster +5');
  await tap(page, `.lie[data-i="${li.win.indexOf(li.s)}"]`); await shot('L5-lie-solo');
  await click(page, 'li-say'); s = await st(page); assert.deepEqual(s.scores, [b0[0] + 10, b0[1] + 5]);
  for (let t = 1; t < 4; t++) await click(page, 'li-next');
  await click(page, 'next-round');
  await page.waitForFunction(() => window.__state().rid === 'voices');
  s = await st(page); assert.equal(s.sub.plan.length, 6, 'solo: 6 turns');
  await shot('L4-voices-solo');
  await click(page, 'vo-team'); assert.equal((await st(page)).scores[0], s.scores[0] + 10);
  for (let i = 0; i < 5; i++) await click(page, 'vo-next');
  await click(page, 'next-round');
  await page.waitForSelector('.stage.end.soloend');
  assert.deepEqual(errors, [], 'no page errors in the 1-kid journey');
  ok('1 kid: Xếp tranh, Đấu quái vật (3 hearts, warm loss), Từ bóng ma, Ai nói dối? (4 turns), Giọng ngộ nghĩnh (6 turns) all play to the end screen');
  await context.close();
}

async function mixTargets(browser, assets, base, ok, dir = null) {
  // every button on every new round is at least 52 px (the layoutCheck inside the journeys) and no round has a dead end with the mic / network gone
  const { context, page } = await newPage(browser, assets, base, { lineup: NEW_LINEUP, size: { width: 1024, height: 768 } });
  await startedPage(page, base);
  for (const id of ['order', 'battle', 'ghost', 'lie', 'voices']) {
    for (let g = 0; g < 12 && !(await page.locator('[data-act="next-round"]').count()); g++) await page.locator('[data-act="gh-next"], [data-act="li-next"], [data-act="vo-next"]').first().click();
    await click(page, 'next-round');
    await page.waitForFunction(i => window.__state().rid === i, id);
    await sleep(400);
    await layoutCheck(page, id + ' 1024x768');
    if (dir) await page.screenshot({ path: path.join(dir, `${id}-1024x768.png`) });
    assert.ok(await page.locator('[data-act="next-round"], [data-act="gh-next"], [data-act="li-next"], [data-act="vo-next"]').count(), id + ': the way forward is always on screen');
  }
  ok('Every new round at 1024x768: nothing cut or outside the picture, targets >= 52 px, the way on is always visible');
  await context.close();
}
async function mix(browser, assets, base, ok, dir = null) {
  if (dir) fs.mkdirSync(dir, { recursive: true });
  await ladderSetup(browser, assets, base, ok, dir);
  await ladderTeams(browser, assets, base, ok, dir);
  await ladderSolo(browser, assets, base, ok, dir);
  await mixTeams(browser, assets, base, ok, dir);
  await mixSolo(browser, assets, base, ok, dir);
  await mixTargets(browser, assets, base, ok, dir);
  await make(browser, assets, base, ok, builtDir);
}

// ---------- main ----------
if (!fs.existsSync(path.join(DIST, 'admin/live/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const assets = makeAssets();
const { srv, base } = await serveDist();
const browser = await launch();
try {
  if (dumpDir) {
    let total = 0;
    for (const [name, n, o] of [['t2', 2, { surprises: true, timer: false }], ['t3', 3, { surprises: false, timer: true }], ['t4', 4, { surprises: true, timer: true }]]) { total += await dumpJourney(browser, assets, base, dumpDir, name, n, o); console.log(`dumped ${name}`); }
    console.log(`Dumped ${total} screens into ${dumpDir}`);
  } else if (argv('--only') === 'make') {
    await make(browser, assets, base, m => console.log('PASS ' + m), builtDir);
  } else if (argv('--only') === 'ladder') {
    await ladderSetup(browser, assets, base, m => console.log('PASS ' + m), builtDir);
    await ladderTeams(browser, assets, base, m => console.log('PASS ' + m), builtDir);
    await ladderSolo(browser, assets, base, m => console.log('PASS ' + m), builtDir);
  } else if (mixShotsDir) {
    await mix(browser, assets, base, m => console.log('PASS ' + m), mixShotsDir);
  } else if (argv('--only') === 'mix') { await mix(browser, assets, base, m => console.log('PASS ' + m)); }
  else if (soloShotsDir) {
    fs.mkdirSync(soloShotsDir, { recursive: true });
    await soloSurprises(browser, assets, base, m => console.log('PASS ' + m), soloShotsDir);
    await soloWide(browser, assets, base, m => console.log('PASS ' + m), soloShotsDir);
    for (const size of [[1280, 720], [1920, 1080], [1024, 768]]) { await soloTour(browser, assets, base, soloShotsDir, size); console.log(`PASS solo tour ${size.join('x')}: every screen laid out, nothing cut or outside the picture, targets >= 52 px`); }
  } else if (shotsDir) { await shots(browser, assets, base, shotsDir); await npShots(browser, assets, base, shotsDir); }
  else if (argv('--only') === 'wide') { await soloWide(browser, assets, base, m => console.log('PASS ' + m), null); }
  else if (argv('--only') === 'press') { await teamPress(browser, assets, base, m => console.log('PASS ' + m)); }
  else if (onlySolo) { const r = await solo(browser, assets, base); for (const size of [[1280, 720], [1920, 1080], [1024, 768]]) { await soloTour(browser, assets, base, null, size); console.log(`PASS solo layout ${size.join('x')}`); } console.log(`\nSolo e2e: ${r.length + 3} checks passed`); }
  else {
    const r = await ac6(browser, assets, base); await variants(browser, assets, base);
    await teamPress(browser, assets, base, m => { r.push(m); console.log('PASS ' + m); });
    await mix(browser, assets, base, m => { r.push(m); console.log('PASS ' + m); });
    const s = await solo(browser, assets, base);
    for (const size of [[1280, 720], [1920, 1080], [1024, 768]]) { await soloTour(browser, assets, base, null, size); console.log(`PASS solo layout ${size.join('x')}: nothing cut or outside the picture, targets >= 52 px`); }
    console.log(`\nLive e2e: ${r.length + 2} team checks + ${s.length + 3} solo checks passed`);
  }
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await browser.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
