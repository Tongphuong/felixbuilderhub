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
import { applySurprise } from '../../src/lib/osad-games/engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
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
  return { a100: fs.readFileSync(f('a100.mp3')), a85: fs.readFileSync(f('a85.mp3')), pic: fs.readFileSync(f('pic.jpg')) };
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
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/admin/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    log.push(route.request().method() + ' ' + p + u.search);
    if (p === '/api/admin/classes') return json(route, { ok: true, classes });
    if (p === '/api/admin/osad-games') {
      const lv = u.searchParams.get('level'), mo = u.searchParams.get('month');
      return json(route, { ok: true, stories: stories.filter(s => (!lv || String(s.level) === lv) && (!mo || s.month === mo)) });
    }
    let m = p.match(/^\/api\/admin\/osad-games\/([^/]+)\/asset\/(.+)$/);
    if (m) {
      if (holdAssets && m[2] === 'a100.mp3') await holdAssets;
      const body = m[2] === 'a100.mp3' ? assets.a100 : m[2] === 'a85.mp3' ? assets.a85 : assets.pic;
      return route.fulfill({ status: 200, contentType: m[2] === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body });
    }
    m = p.match(/^\/api\/admin\/osad-games\/([^/]+)\/approve$/);
    if (m) return approveReply ? approveReply(route, json) : json(route, { ok: true, status: 'approved', approved_at: '2026-12-09T10:00:00Z', warnings: [] });
    m = p.match(/^\/api\/admin\/osad-games\/([^/]+)$/);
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
async function newPage(browser, assets, base, { size = { width: 1280, height: 720 }, init = null, stub = {} } = {}) {
  const context = await browser.newContext({ viewport: size });
  await context.addInitScript(() => { window.MUTE = true; });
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
  assert.match(await page.locator('#ready').innerText(), /Sounds and pictures loaded/);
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
      const kind = { 'Double!': 'double', 'Steal 5!': 'steal5', 'Give 5!': 'give5', 'Swap!': 'swap' }[label];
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
  await page.waitForSelector('.line:has-text("finished")');
  ok('Round 6: +10, +5, skip through all 5 pictures');
  await click(page, 'next-round');
  await page.waitForSelector('.stage.end');
  assert.equal((await st(page)).stage, 'end');
  const txt = await page.locator('.stage.end').innerText();
  assert.match(txt, /wins!|win!/);
  assert.match(txt, /Explain again next time/i);
  assert.match(txt, /right 0|wrong|answer: right/, 'a missed question is listed');
  assert.match(txt, /not found/, 'fix words nobody found are listed');
  assert.match(txt, /Give 💎 by hand/);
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

// ---------- main ----------
if (!fs.existsSync(path.join(DIST, 'admin/live/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const assets = makeAssets();
const { srv, base } = await serveDist();
const browser = await launch();
try {
  if (shotsDir) { await shots(browser, assets, base, shotsDir); await npShots(browser, assets, base, shotsDir); }
  else { const r = await ac6(browser, assets, base); await variants(browser, assets, base); console.log(`\nAC6 e2e: ${r.length + 2} checks passed`); }
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await browser.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
