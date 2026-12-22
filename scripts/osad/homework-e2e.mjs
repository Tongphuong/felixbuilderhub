#!/usr/bin/env node
// R2L-OSAD-HOMEWORK-PATH lane UA, AC8/AC9/AC10: Homework mode in REAL Chrome, every API stubbed by route interception.
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/homework-e2e.mjs [--shots <dir>] [--quick]
// - default: plays EVERY game (pic, boss, fix_mem, say, rain, train, ghost, order, boss_hard) with window.MUTE on
//   (a) the real NP=5 pack read at run time from ~/work/onestory-data/packs-apply/L1_Jan_29/ (never committed), and
//   (b) the made-up NP=4 fixture tests/fixtures/osad-games/hp-np4-pack.json; plus the no-dead-end checks (AC8), reload mid-game, fair-play checks.
// - --quick: NP=4 fixture only (about 3 minutes). --shots <dir>: save the AC10 screenshots into <dir> (hp-kid-<screen>-<w>-built.png).
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const quick = args.includes('--quick');
const REAL = path.join(os.homedir(), 'work/onestory-data/packs-apply/L1_Jan_29');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'osad-hw-e2e-'));
const CODE = 'R2L-TEST';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let checks = 0;
const ok = m => { checks++; console.log('PASS ' + m); };

// ---------- the content ----------
function ff(...a) { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]); }
function synthAssets() {
  const f = n => path.join(tmp, n);
  ff('-f', 'lavfi', '-i', 'sine=frequency=330:duration=14', '-ac', '1', '-ar', '44100', '-b:a', '64k', f('s100.mp3'));
  ff('-i', f('s100.mp3'), '-filter:a', 'atempo=0.85', '-ac', '1', f('s85.mp3'));
  const colours = ['0xe8554e', '0xf5a623', '0x7ed321', '0x4a90e2'];
  ff(...colours.flatMap(c => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x540:d=1`]), '-filter_complex', 'hstack=inputs=4', '-frames:v', '1', '-q:v', '5', f('spic.jpg'));
  return { a100: fs.readFileSync(f('s100.mp3')), a85: fs.readFileSync(f('s85.mp3')), pic: fs.readFileSync(f('spic.jpg')) };
}
function videoFile() {
  const f = path.join(tmp, 'story.mp4');
  ff('-f', 'lavfi', '-i', 'color=c=0x4a90e2:s=320x180:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', f);
  return fs.readFileSync(f);
}
const fox = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/osad-games/hp-np4-pack.json'), 'utf8'));
const hasReal = fs.existsSync(path.join(REAL, 'draft.json')) && !quick;
const PACKS = {};   // task id -> { story_key, title, pack, assets }
const synth = synthAssets();
if (hasReal) {
  const d = JSON.parse(fs.readFileSync(path.join(REAL, 'draft.json'), 'utf8'));
  PACKS['T-BIRDS'] = { story_key: d.key, title: d.title, pack: d, assets: { a100: fs.readFileSync(path.join(REAL, 'a100.mp3')), a85: fs.readFileSync(path.join(REAL, 'a85.mp3')), pic: fs.readFileSync(path.join(REAL, 'pic.jpg')) } };
}
PACKS['T-FOX'] = { story_key: 'L1_Feb_04', title: 'Pip the Fox', pack: fox, assets: synth };
const BIRDS = PACKS['T-BIRDS'] ? 'T-BIRDS' : 'T-FOX';   // the "first story" of the week
const VIDEO = videoFile();
// R2L-RETELL-LADDER: the example retell for the film screen (one line per picture, starters as in src/lib/osad-games/retell.mjs).
const RT_NP = PACKS['T-BIRDS'] ? 5 : 4;
const RT_LINES = (RT_NP === 5 ? [
  ['First, Grandpa shows me birds in the garden.', ['Grandpa', 'birds']],
  ['Then, a robin pulls a worm from the ground.', ['worm']],
  ['After that, Grandpa gives the birds seeds and nuts.', ['seeds', 'nuts']],
  ['Next, we laugh at the happy birds.', ['laugh']],
  ['In the end, I wonder how birds chew their food.', ['chew', 'food']],
] : [
  ['First, Pip the fox finds a red ball.', ['fox', 'ball']],
  ['Then, Pip runs to the river.', ['river']],
  ['After that, Pip drops the ball in the water.', ['ball', 'water']],
  ['In the end, a duck brings it back.', ['duck']],
]).map(([say, keys]) => ({ say, keys }));
const RT_JSON = { v: 1, key: 'L1_Test', lines: RT_LINES };
const RT_CLIP = (() => { const f = path.join(tmp, 'rt.mp3'); ff('-f', 'lavfi', '-i', 'sine=frequency=520:duration=1', '-ac', '1', '-ar', '44100', '-b:a', '48k', f); return fs.readFileSync(f); })();
const NSTORIES = PACKS['T-BIRDS'] ? 2 : 1;

// ---------- a tiny model of the server (spec 4.2 / 4.5), only to make the stubbed screens move ----------
const ORDER = ['pic', 'boss', 'fix_mem', 'say'];
function makeSv(o = {}) {
  const tasks = {
    [BIRDS]: { task_id: BIRDS, story_key: PACKS[BIRDS].story_key, title: PACKS[BIRDS].title, mode: 'retell', open: true, ready: true, audio: true, games: {}, video: { status: 'todo' } },
    'T-FOX': { task_id: 'T-FOX', story_key: 'L1_Feb_04', title: 'Pip the Fox', mode: 'dub', open: true, ready: true, audio: true, games: {}, video: { status: 'todo' } },
    'T-OWED': { task_id: 'T-OWED', story_key: 'L1_Jan_22', title: 'Quibble Goes Sailing', mode: 'retell', open: false, ready: false, audio: false, games: {}, video: { status: 'todo' }, past: true },
  };
  if (BIRDS === 'T-FOX') delete tasks['T-FOX'].dup;
  const sv = { tasks, week: ['2026-12-14', '2026-12-20'], diamonds: 355, listens: { count: 12, goal: 20 }, latest_mark: null, log: [], failPlay: 0, holdA100: null, failAsset: 0, plays: [], ...o };
  if (o.tweak) o.tweak(sv);
  return sv;
}
function storyView(sv, t) {
  const stations = {};
  ORDER.forEach((id, i) => {
    const g = t.games[id] || { best: 0, plays: 0, paid: 0 };
    const prev = i ? t.games[ORDER[i - 1]] || { best: 0, plays: 0 } : null;
    const locked = i > 0 && !(prev.best >= 2 || prev.plays >= 2);
    stations[id] = { best: g.best, plays: g.plays, paid: g.paid, state: locked ? 'locked' : g.best >= 2 ? 'passed' : g.plays >= 1 ? 'tried' : 'open' };
  });
  const bonus = Object.fromEntries(['rain', 'train', 'ghost', 'order', 'boss_hard'].map(id => [id, { best: (t.games[id] || {}).best || 0 }]));
  const passed = ORDER.filter(id => stations[id].state === 'passed').length;
  return {
    task_id: t.task_id, story_key: t.story_key, title: t.title, mode: t.mode, week_start: sv.week[0], due_date: sv.week[1], open: t.open, stations, bonus,
    video: t.video, done: passed + (t.video.status !== 'todo' ? 1 : 0),
  };
}
const withPack = (sv, t) => ({ ...storyView(sv, t), pack: { ready: t.ready, audio: t.audio }, ...(sv.retell ? { wake: { enabled: true, np: RT_NP } } : {}) });
const weekBody = (sv, pack) => {
  const cur = Object.values(sv.tasks).filter(t => !t.past), past = Object.values(sv.tasks).filter(t => t.past);
  const f = t => (pack ? withPack(sv, t) : storyView(sv, t));
  return {
    ok: true, week_start: sv.week[0], due_date: sv.week[1], stories: cur.map(f), owed: past.filter(t => t.video.status === 'todo').map(t => ({ task_id: t.task_id, story_key: t.story_key, title: t.title, mode: t.mode, week_start: '2026-12-07' })),
    owed_total: past.length, listens: sv.listens, latest_mark: sv.latest_mark,
  };
};
function applyPlay(sv, body) {
  const t = sv.tasks[body.task_id];
  if (!t) return [403, { ok: false, error: 'task_not_assigned' }];
  if (body.event === 'listen') { sv.listens.count += 1; return [200, { ok: true, counted: true, diamonds_awarded: 0 }]; }
  const g = t.games[body.game] || (t.games[body.game] = { best: 0, plays: 0, paid: 0 });
  g.best = Math.max(g.best, body.stars); g.plays += 1;
  let awarded = 0;
  if (['pic', 'boss', 'fix_mem'].includes(body.game) && t.open) { const target = [0, 0, 10, 15][g.best]; const delta = target - g.paid; if (delta > 0) { awarded = delta; g.paid += delta; sv.diamonds += delta; } }
  return [200, { ok: true, game: { best: g.best, plays: g.plays, paid: g.paid }, diamonds_awarded: awarded, diamonds: sv.diamonds, story: storyView(sv, t) }];
}

// ---------- static server + API stubs ----------
function serveDist() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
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
async function stubApi(context, sv) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname, q = u.searchParams, method = route.request().method();
    if (p === '/api/read2lead-progress') return json(route, { ok: true, progress: { student_name: 'Minh', homework_week: weekBody(sv, false), current_pack: null }, read2lead_state: { diamonds: sv.diamonds, streak_days: 3 }, original_pack_retired: false });
    if (p === '/api/read2lead-homework-week') {
      const body = weekBody(sv, true), task = q.get('task');
      if (task) { const t = sv.tasks[task]; if (!t) return json(route, { ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao.' }, 403); body.focus = withPack(sv, t); }
      return json(route, body);
    }
    if (p === '/api/read2lead-homework-pack') {
      const t = sv.tasks[q.get('task')];
      if (!t) return json(route, { ok: false, error: 'task_not_assigned' }, 403);
      if (!t.ready || !PACKS[t.task_id]) return json(route, { ok: false, error: 'game_not_ready', message: 'Thầy Felix đang chuẩn bị trò chơi cho truyện này.' }, 404);
      const k = PACKS[t.task_id];
      return json(route, { ok: true, story_key: k.story_key, title: k.title, sentences: k.pack.sentences, extra: k.pack.extra });
    }
    if (p === '/api/read2lead-homework-asset') {
      const t = sv.tasks[q.get('task')], name = q.get('name');
      if (!t || !PACKS[t.task_id]) return json(route, { ok: false, error: 'asset_not_found' }, 404);
      if (name === 'retell.json') {
        sv.assetHits = (sv.assetHits || []).concat(name);
        const m = sv.retell && sv.retell.json;
        if (!m || m === '404') return json(route, { ok: false, error: 'asset_not_found' }, 404);
        if (m === 'bad') return route.fulfill({ status: 200, contentType: 'application/json', body: '{nope' });
        if (m === 'wrong') return json(route, { ...RT_JSON, lines: RT_JSON.lines.slice(1) });
        return json(route, RT_JSON);
      }
      if (/^r\d+\.mp3$/.test(name)) {
        sv.assetHits = (sv.assetHits || []).concat(name);
        if (sv.retell && (sv.retell.missing || []).includes(name)) return json(route, { ok: false, error: 'asset_not_found' }, 404);
        return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: RT_CLIP });
      }
      if (name === 'a100.mp3' && sv.holdA100) await sv.holdA100;
      if (name === 'a100.mp3' && sv.failAsset > 0) { sv.failAsset--; return json(route, { ok: false, error: 'boom' }, 500); }
      const k = PACKS[t.task_id].assets, body = name === 'a100.mp3' ? k.a100 : name === 'a85.mp3' ? k.a85 : k.pic;
      return route.fulfill({ status: 200, contentType: name === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body });
    }
    if (p === '/api/read2lead-homework-play' && method === 'POST') {
      const body = JSON.parse(route.request().postData() || '{}');
      sv.plays.push(body);
      if (sv.failPlay > 0) { sv.failPlay--; return json(route, { ok: false, error: 'account_transaction_unavailable' }, 503); }
      const [status, resp] = applyPlay(sv, body);
      return json(route, resp, status);
    }
    if (p === '/api/read2lead-homework-log') return json(route, { ok: true, weeks: [
      { task_id: 'T-LOG1', title: 'What Colour Are Your Eyes?', mode: 'retell', assigned_at: '2026-12-06T12:00:00Z', status: 'marked', mark: { diamonds: 15, note: '' } },
      { task_id: 'T-OWED', title: 'Quibble Goes Sailing', mode: 'retell', assigned_at: '2026-12-06T12:00:00Z', status: 'todo' },
    ], totals: { weeks: 2, submitted: 1, marked: 1, diamonds: 15 } });
    if (p === '/api/read2lead-osad-video') return route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO });
    return json(route, { ok: false }, 404);
  });
}

// ---------- browser helpers ----------
const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const SR_STUB = `window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { this.n = 0; } start() { const t = window.__SAY || ''; setTimeout(() => { if (t && this.onresult) this.onresult({ resultIndex: 0, results: [[{ transcript: t }]] }); setTimeout(() => { if (this.onend) this.onend(); }, 40); }, 80); } stop() { setTimeout(() => { if (this.onend) this.onend(); }, 10); } };`;
const SR_ABSENT = `Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true }); Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });`;
const MIC_DENIED = `const q = navigator.permissions && navigator.permissions.query ? navigator.permissions.query.bind(navigator.permissions) : null; if (navigator.permissions) navigator.permissions.query = (d) => d && d.name === 'microphone' ? Promise.resolve({ state: 'denied' }) : (q ? q(d) : Promise.reject(new Error('x')));`;
async function newPage(browser, base, sv, { size = { width: 390, height: 844 }, init = [], season = '2026-06-15T05:00:00Z' } = {}) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  await context.addInitScript(({ s }) => { window.MUTE = true; window.__R2L_SEASON_NOW__ = s; }, { s: season });
  for (const i of init) await context.addInitScript(i);
  await stubApi(context, sv);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + String(e)));
  page.on('console', m => { if (process.env.DEBUG && /DBG/.test(m.text())) console.log(m.text()); if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource|status of 5|status of 4/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, base, sv };
}
const url = (base, task, extra = '') => `${base}/read2lead/homework?code=${CODE}${task ? '&task=' + task : ''}${extra}`;
const st = page => page.evaluate(() => window.__state());
const text = (page, sel) => page.locator(sel).first().innerText();
const poll = (page, fn, arg, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const tap = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return false; el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }, sel);
async function openGame(page, base, task, game, start = 0) {
  await page.goto(url(base, task, '&play=' + game));
  await poll(page, () => window.__state && window.__state().stage === 'intro', null, 60000);
  await page.click(`[data-start="${start}"]`);
  await poll(page, () => window.__state().stage === 'play', null, 20000);
}
async function finished(page) {
  await poll(page, () => window.__state().stage === 'end', null, 280000);
  await poll(page, () => !!window.__lastPlay, null, 10000);
  return { s: await st(page), play: await page.evaluate(() => window.__lastPlay) };
}
async function noErrors(h, what) { assert.deepEqual(h.errors, [], what + ': no console/page errors: ' + h.errors.join(' | ')); }

// ---------- the games ----------
async function playPic(h, task, { wrongFirst = false, allWrong = false } = {}) {
  await openGame(h.page, h.base, task, 'pic');
  let last = -1, did = false;
  for (let n = 0; n < 3000; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    if (process.env.DEBUG) console.log('pic', s.k, s.hearts, s.lock, s.answer);
    if (!s.lock && s.answer != null && s.k !== last) {
      last = s.k;
      const wrong = allWrong || (wrongFirst && !did);
      const target = wrong ? await h.page.evaluate(a => { const p = [...document.querySelectorAll('.hp-panel')].find(x => +x.dataset.p !== a); return p ? +p.dataset.p : -1; }, s.answer) : s.answer;
      did = true;
      await tap(h.page, `.hp-panel[data-p="${target}"]`);
    }
    await sleep(120);
  }
  return finished(h.page);
}
async function playBoss(h, task, game, { wrongFirst = false } = {}) {
  await openGame(h.page, h.base, task, game);
  let last = '', did = false;
  for (let n = 0; n < 3000; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    const key = s.k + ':' + s.queue;
    if (!s.lock && s.answer != null && s.answer >= 0 && key !== last && (await h.page.locator('.hp-opt').count())) {
      last = key;
      const bad = wrongFirst && !did; did = true;
      const k = bad ? await h.page.evaluate(a => [...document.querySelectorAll('#hp-opts .hp-opt')].map(x => +x.dataset.k).find(x => x !== a), s.answer) : s.answer;
      await tap(h.page, `#hp-opts .hp-opt[data-k="${k}"]`);
    }
    await sleep(120);
  }
  return finished(h.page);
}
async function playFix(h, task, { wrongFirst = false } = {}) {
  await openGame(h.page, h.base, task, 'fix_mem');
  const set = PACKS[task].pack.extra.fix[1];
  let did = false;
  for (let n = 0; n < 60; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    const k = (s.errK || [])[0];
    if (k == null) { await sleep(150); continue; }
    const word = await h.page.evaluate(({ k }) => document.querySelector(`.hp-fw[data-k="${k}"]`).textContent, { k });
    const entry = set.find(f => { const c = w => w.toLowerCase().replace(/[^a-z']/g, ''); return c(f.fake) === c(word); });
    assert.ok(entry, 'the shown fake word belongs to the set: ' + word);
    await tap(h.page, `.hp-fw[data-k="${k}"]`);
    await h.page.waitForSelector('#hp-picker:not([hidden])');
    if (wrongFirst && !did) { did = true; const bad = entry.opts.find(o => o !== entry.word); await tap(h.page, `#hp-picker .hp-opt[data-o="${bad}"]`); await sleep(200); await tap(h.page, `.hp-fw[data-k="${k}"]`); await h.page.waitForSelector('#hp-picker:not([hidden])'); }
    await tap(h.page, `#hp-picker .hp-opt[data-o="${entry.word}"]`);
    await sleep(250);
  }
  return finished(h.page);
}
async function playOrder(h, task, { wrongFirst = false } = {}) {
  await openGame(h.page, h.base, task, 'order');
  await poll(h.page, () => !window.__state().lock, null, 120000);
  const np = (await st(h.page)).np; let did = false;
  for (let p = 0; p < np; p++) {
    if (wrongFirst && !did) { did = true; const wrong = await h.page.evaluate(a => [...document.querySelectorAll('.hp-panel')].map(x => +x.dataset.p).find(x => x !== a), p); await tap(h.page, `.hp-panel[data-p="${wrong}"]`); await sleep(200); }
    await tap(h.page, `.hp-panel[data-p="${p}"]`); await sleep(150);
  }
  return finished(h.page);
}
async function playRain(h, task, level) {
  await openGame(h.page, h.base, task, 'rain', level);
  await h.page.evaluate(() => {
    const norm = t => String(t).toLowerCase().replace(/[^a-z' ]/g, '').replace(/\s+/g, ' ').trim();
    window.__auto = setInterval(() => {
      const s = window.__state(); if (!s || s.game !== 'rain' || s.stage !== 'play' || s.rstate !== 'rain' || !s.needText) return;
      for (const el of document.querySelectorAll('.hp-drop')) {
        if (el.classList.contains('fade') || el.classList.contains('bad') || el.classList.contains('ok')) continue;
        if (norm(el.textContent) === norm(s.needText)) { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); break; }
      }
    }, 120);
  });
  return finished(h.page);
}
async function playTrain(h, task, mode, { wrongFirst = false } = {}) {
  await openGame(h.page, h.base, task, 'train', mode);
  let did = false, lastTap = 0;
  for (let n = 0; n < 3000; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    if (Date.now() - lastTap > 350 && s.answer != null && s.answer >= 0 && !s.done) {
      lastTap = Date.now();
      if (wrongFirst && !did) { did = true; const w = await h.page.evaluate(a => [...document.querySelectorAll('.hp-wagon')].findIndex((_, i) => i !== a), s.answer); await h.page.locator('.hp-wagon').nth(w).evaluate(el => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))); await sleep(600); continue; }
      await h.page.locator('.hp-wagon').nth(s.answer).evaluate(el => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))).catch(() => {});
    }
    await sleep(120);
  }
  return finished(h.page);
}
async function playGhost(h, task) {
  await openGame(h.page, h.base, task, 'ghost');
  await h.page.evaluate(() => {
    window.__auto = setInterval(() => {
      const s = window.__state(); if (!s || s.game !== 'ghost' || !s.ghosts) return;
      for (const g of s.ghosts) if (s.t >= g.a + 0.15 && s.t < g.b + 1) { const el = document.querySelector(`.gh[data-k="${g.k}"]`); if (el && !el.classList.contains('got')) el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }
    }, 60);
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 280000) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    if (await h.page.locator('#hp-ghostplay:visible').count()) await h.page.click('#hp-ghostplay').catch(() => {});
    await sleep(300);
  }
  return finished(h.page);
}
async function playSay(h, task, { say = true, finalClick = true } = {}) {
  await h.page.goto(url(h.base, task, '&play=say'));
  await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 60000);
  const n = (await st(h.page)).n;
  for (let i = 0; i < n; i++) {
    const s = await st(h.page);
    if (say) {
      await h.page.evaluate(t => { window.__SAY = t; }, s.text);
      await h.page.click('#hp-say-mic');
      await poll(h.page, k => window.__state().tries >= 1 || window.__state().i > k, i, 30000);
      assert.equal((await st(h.page)).nextEnabled, true, 'Câu tiếp opens after a try');
      await h.page.click('#hp-say-next');
    } else {
      assert.equal((await st(h.page)).skipVisible, true, 'the skip button is visible with recognition unsupported');
      await h.page.click('#hp-say-skip');
    }
    await poll(h.page, k => window.__state().i > k || window.__state().stage === 'end', i, 30000);
  }
  return finished(h.page);
}

const lastBody = h => h.sv.plays[h.sv.plays.length - 1];
const NP_LABEL = t => (t === 'T-BIRDS' ? 'NP=5 (real pack)' : 'NP=4 (fixture)');

// ---------- AC9: every game, on each pack ----------
async function allGames(browser, base, task) {
  const label = NP_LABEL(task);
  const sv = makeSv();
  const h = await newPage(browser, base, sv, { init: [SR_STUB] });
  const np = PACKS[task].pack.sentences.reduce((m, s) => Math.max(m, s.si), 0) + 1;

  let r = await playPic(h, task, { wrongFirst: true });
  if (process.env.DEBUG) console.log('PICEND', JSON.stringify({ s: r.s, body: r.play.body }));
  assert.equal(r.s.np, np); assert.equal(r.play.body.game, 'pic'); assert.equal(r.play.body.stars, 2, 'one heart lost = 2 stars'); assert.deepEqual(r.play.body.wrong, []);
  assert.equal(r.play.resp.diamonds_awarded, 10); assert.match(await text(h.page, '#hp-wgem-n'), /\+10/); assert.equal(await h.page.locator('#hp-wgem').isVisible(), true);
  ok(`${label}: pic (Which picture?) 2 stars after one wrong tap, server paid 10 shown as +10`);
  r = await playPic(h, task);
  assert.equal(r.play.body.stars, 3); assert.equal(r.play.resp.diamonds_awarded, 5);
  ok(`${label}: pic 3 stars, +5 more`);
  r = await playPic(h, task);
  assert.equal(r.play.resp.diamonds_awarded, 0); assert.equal(await h.page.locator('#hp-wgem').isVisible(), false, '0 awarded: stars only, no diamond box');
  ok(`${label}: pic replay pays 0 and shows no diamond box`);

  r = await playBoss(h, task, 'boss', { wrongFirst: true });
  assert.equal(r.play.body.game, 'boss'); assert.equal(r.play.body.stars, 2); assert.equal(r.play.body.wrong.length, 1); assert.match(r.play.body.wrong[0], /^quiz\.\d{1,2}$/);
  ok(`${label}: boss (Boss Battle) 2 stars, wrong item ${r.play.body.wrong[0]} reported, missed question came back`);
  r = await playFix(h, task, { wrongFirst: true });
  assert.equal(r.play.body.game, 'fix_mem'); assert.equal(r.play.body.stars, 2); assert.equal(r.play.body.wrong.length, 1); assert.match(r.play.body.wrong[0], /^fix\.1\.\d$/);
  ok(`${label}: fix_mem (Fix the Story, from memory) 2 stars, wrong item ${r.play.body.wrong[0]}`);

  r = await playSay(h, task, { say: true });
  assert.equal(r.play.body.game, 'say'); assert.equal(r.play.body.stars, 3); assert.equal(r.play.body.tap, 0); assert.equal(r.play.resp.diamonds_awarded, 0);
  assert.equal(await h.page.locator('#hp-wgem').isVisible(), false);
  ok(`${label}: say (station 4) with recognition stubbed: 3 stars, tap 0, no diamonds`);

  r = await playRain(h, task, 0);
  assert.equal(r.play.body.game, 'rain'); assert.equal(r.play.body.stars, 3);
  ok(`${label}: rain level 1 (Easy) 3 stars`);
  if (task === 'T-FOX') for (const lv of [1, 2]) { r = await playRain(h, task, lv); assert.equal(r.play.body.stars, 3); ok(`${label}: rain level ${lv + 1} 3 stars`); }
  r = await playTrain(h, task, 0);
  assert.equal(r.play.body.game, 'train'); assert.equal(r.play.body.stars, 3);
  ok(`${label}: train "Listen & find" 3 stars`);
  r = await playTrain(h, task, 1, { wrongFirst: true });
  assert.equal(r.play.body.stars, 2, 'one wrong wagon = 2 stars (<=3 wrong)');
  ok(`${label}: train "What comes next?" 2 stars after one wrong wagon`);
  r = await playGhost(h, task);
  assert.equal(r.play.body.game, 'ghost'); assert.equal(r.play.body.stars, 3);
  ok(`${label}: ghost 3 stars (all ghosts caught in 4 rounds)`);
  r = await playOrder(h, task, { wrongFirst: true });
  assert.equal(r.play.body.game, 'order'); assert.equal(r.play.body.stars, 2);
  ok(`${label}: order (Story order) 2 stars after one wrong picture`);
  r = await playBoss(h, task, 'boss_hard');
  assert.equal(r.play.body.game, 'boss_hard'); assert.equal(r.play.body.stars, 3); assert.equal(r.play.resp.diamonds_awarded, 0, 'bonus games never pay');
  ok(`${label}: boss_hard 3 stars, pays nothing`);
  await noErrors(h, label);
  await h.context.close();
}

// ---------- AC8 and the rest: no dead ends, robustness ----------
async function robustness(browser, base) {
  const T = BIRDS, pk = PACKS[T];
  // out of hearts = 0 stars + "Keep trying!", still saved, and "Chơi lại" is there
  { const h = await newPage(browser, base, makeSv());
    const r = await playPic(h, 'T-FOX', { allWrong: true });
    assert.equal(r.play.body.stars, 0); assert.equal(await text(h.page, '#hp-wtitle'), 'Keep trying!'); assert.equal(await h.page.locator('#hp-wagain').isVisible(), true);
    assert.equal(await h.page.locator('#hp-wnext').innerText(), 'Đường truyện', 'no next station after 0 stars');
    ok('out of hearts: 0 stars, "Keep trying!", result saved, Chơi lại + Đường truyện offered');
    // the win popup: save failure shows a Vietnamese retry; replay works
    await h.context.close(); }
  { const h = await newPage(browser, base, makeSv({ failPlay: 1 }));
    await playPic(h, 'T-FOX').catch(() => {});
    await poll(h.page, () => !document.querySelector('#hp-wretry').hidden, null, 60000);
    assert.match(await text(h.page, '#hp-wsave'), /Chưa lưu được điểm/);
    await h.page.click('#hp-wretry'); await poll(h.page, () => /Đã lưu/.test(document.querySelector('#hp-wsave').textContent), null, 10000);
    assert.equal(h.sv.plays.length, 2); assert.equal(h.sv.plays[0].game, h.sv.plays[1].game);
    ok('save failure: Vietnamese message + "Lưu lại" retry saves the same result'); await h.context.close(); }
  // load failure: Vietnamese + Thử lại, then it loads
  { let release; const hold = new Promise(r => { release = r; });
    const h = await newPage(browser, base, makeSv({ failAsset: 1, holdA100: hold }));
    await h.page.goto(url(base, 'T-FOX', '&play=pic'));
    await sleep(400); assert.match(await text(h.page, '#hp-gload-text'), /Đang tải truyện/); release();
    await poll(h.page, () => window.__state().stage === 'load_error', null, 30000);
    assert.equal((await text(h.page, '#hp-gload-text')), 'Chưa tải được truyện. Con thử lại nhé.');
    assert.equal(await h.page.locator('#hp-gretry').isVisible(), true); assert.equal(await h.page.locator('#hp-gback').isVisible(), true);
    await h.page.click('#hp-gretry'); await poll(h.page, () => window.__state().stage === 'intro', null, 30000);
    ok('AC8 load failure: "Chưa tải được truyện. Con thử lại nhé." + Thử lại + back link; Thử lại loads the game'); await h.context.close(); }
  // pack not ready (404): path shows the notice, listening and video stay; the game URL has a message and a way back
  { const h = await newPage(browser, base, makeSv({ tweak: sv => { sv.tasks['T-FOX'].ready = false; } }));
    await h.page.goto(url(base, 'T-FOX'));
    await h.page.waitForSelector('#hp-stations .hp-st');
    assert.equal(await h.page.locator('#hp-stations .hp-st.off').count(), 4, 'stations 1-4 show as not ready');
    assert.equal((await h.page.locator('#hp-stations .hp-st.off').first().innerText()).includes('Game chưa sẵn sàng'), true);
    assert.equal(await h.page.locator('#hp-stations a.hp-st').count(), 1, 'only the video station is a link');
    assert.equal(await h.page.locator('#hp-bonus-grid .hp-bn[aria-disabled="true"]').count(), 5);
    assert.equal(await h.page.locator('#hp-wait').isVisible(), true);
    assert.equal(await h.page.locator('#hp-listen-btn').isVisible(), true); assert.equal(await h.page.locator('#hp-stations a.hp-st.vid').isVisible(), true);
    await h.page.goto(url(base, 'T-FOX', '&play=pic'));
    await poll(h.page, () => window.__state().stage === 'not_ready', null, 20000);
    assert.match(await text(h.page, '#hp-gload-text'), /Game chưa sẵn sàng/); assert.equal(await h.page.locator('#hp-gback').isVisible(), true);
    ok('AC8 pack 404: stations 1-4 and bonus show "Game chưa sẵn sàng"; listening and video stay open; a direct game link has a way back'); await h.context.close(); }
  // listening: audio to the end sends the listen event; audio:false falls back to the story video
  { const h = await newPage(browser, base, makeSv(), { init: ['HTMLMediaElement.prototype.__p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = 12; return this.__p(); };'] });
    await h.page.goto(url(base, T)); await h.page.waitForSelector('#hp-stations .hp-st');
    await h.page.click('#hp-listen-btn'); await poll(h.page, () => !window.__state().listening, null, 60000);
    await poll(h.page, () => true); await sleep(500);
    const ev = h.sv.plays.filter(p => p.event === 'listen');
    assert.equal(ev.length, 1, 'one listen event after the audio ended'); assert.equal(h.sv.listens.count, 13);
    ok('listening: a full play of the audio to the end sends exactly one listen event'); await h.context.close(); }
  { const h = await newPage(browser, base, makeSv({ tweak: sv => { sv.tasks['T-FOX'].audio = false; } }), { init: ['HTMLMediaElement.prototype.__p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = 4; return this.__p(); };'] });
    await h.page.goto(url(base, 'T-FOX')); await h.page.waitForSelector('#hp-stations .hp-st');
    await h.page.click('#hp-listen-btn'); await poll(h.page, () => document.querySelector('#hp-vplay') && !document.querySelector('#hp-vplay').hidden, null, 10000);
    await poll(h.page, () => !window.__state().listening, null, 30000); await sleep(500);
    assert.equal(h.sv.plays.filter(p => p.event === 'listen').length, 1);
    ok('listening with pack.audio:false plays the story video and sends the listen event when it ends'); await h.context.close(); }
  // reload mid-game is safe: nothing is saved, the game restarts from the intro
  { const h = await newPage(browser, base, makeSv());
    await openGame(h.page, base, 'T-FOX', 'pic');
    await poll(h.page, () => !window.__state().lock, null, 30000);
    await h.page.reload(); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 30000);
    assert.equal(h.sv.plays.length, 0, 'nothing was saved by the reload');
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000);
    ok('AC9 reload mid-game is safe: nothing saved, the game starts again from the intro'); await h.context.close(); }
  // station 4 with the precondition DENIED
  { const h = await newPage(browser, base, makeSv(), { init: [SR_ABSENT] });
    const r = await playSay(h, 'T-FOX', { say: false });
    assert.equal(r.play.body.stars, 1); assert.equal(r.play.body.tap, r.s.n); assert.equal(r.play.body.game, 'say');
    ok(`AC8 station 4, SpeechRecognition ABSENT: the tap button carries on through all ${r.s.n} sentences (stars 1, tap ${r.s.n}), nothing uploaded`);
    assert.equal(h.sv.plays.every(p => !('audio' in p) && !('transcript' in p)), true);
    await noErrors(h, 'say absent'); await h.context.close(); }
  { const h = await newPage(browser, base, makeSv(), { init: [MIC_DENIED, SR_STUB] });
    await h.page.goto(url(base, 'T-FOX', '&play=say')); await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 30000); await sleep(400);
    let s = await st(h.page); assert.equal(s.denied, true); assert.equal(s.skipVisible, true, 'mic denied: skip is visible BEFORE any try');
    assert.match(await text(h.page, '#hp-say-micmsg'), /Micro đang bị chặn/);
    await h.page.click('#hp-say-skip'); await poll(h.page, () => window.__state().i === 1, null, 10000); s = await st(h.page);
    assert.equal(s.tap, 1); assert.deepEqual(s.scores, [0]);
    ok('AC8 station 4, microphone DENIED: skip visible before any try; skipping scores 0 and counts one tap'); await h.context.close(); }
  { const h = await newPage(browser, base, makeSv(), { init: [SR_STUB] });   // recognition present but hears nothing (erroring)
    await h.page.goto(url(base, 'T-FOX', '&play=say')); await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 30000);
    let s = await st(h.page); assert.equal(s.skipVisible, false, 'working mic, no try yet: the skip link is not shown');
    await h.page.evaluate(() => { window.__SAY = ''; }); await h.page.click('#hp-say-mic'); await poll(h.page, () => window.__state().tries === 1, null, 30000);
    s = await st(h.page); assert.equal(s.skipVisible, true); assert.match(await text(h.page, '#hp-say-micmsg'), /Micro chưa nghe thấy con/);
    await h.page.click('#hp-say-skip'); await poll(h.page, () => window.__state().i === 1, null, 10000);
    ok('AC8 station 4, recognition erroring (hears nothing): the try is used, the message is Vietnamese, skip carries on'); await h.context.close(); }
  // say: partial speech = 2 stars; three tries cap
  { const h = await newPage(browser, base, makeSv(), { init: [SR_STUB] });
    await h.page.goto(url(base, 'T-FOX', '&play=say')); await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 30000);
    const s0 = await st(h.page);
    await h.page.evaluate(t => { window.__SAY = t.split(' ').slice(0, 3).join(' '); }, s0.text);
    for (let k = 1; k <= 3; k++) { await h.page.click('#hp-say-mic'); await poll(h.page, n => window.__state().tries >= n, k, 30000); }
    assert.equal((await st(h.page)).tries, 3); assert.equal(await h.page.locator('#hp-say-mic').isDisabled(), true, 'at most 3 tries a sentence');
    ok('station 4: at most 3 tries a sentence'); await h.context.close(); }
  // trạm tiếp: locked row is not a link; the video row links to the film flow; the film view has a way back to the path
  { const h = await newPage(browser, base, makeSv());
    await h.page.goto(url(base, 'T-FOX')); await h.page.waitForSelector('#hp-stations .hp-st');
    assert.equal(await h.page.locator('#hp-stations .hp-st.lock').count(), 3, 'stations 2, 3, 4 start locked');
    assert.equal(await h.page.locator('#hp-stations .hp-st.lock[href]').count(), 0);
    assert.equal(await h.page.locator('#hp-stations a.hp-st.vid').getAttribute('href'), `/read2lead/homework?code=${CODE}&task=T-FOX&film=1`);
    await h.page.goto(url(base, 'T-FOX', '&film=1')); await h.page.waitForSelector('#hw-watch:not([hidden])', { timeout: 20000 });
    assert.match(await h.page.locator('#hw-back').getAttribute('href'), /task=T-FOX/); assert.match(await text(h.page, '#hw-back-text'), /Đường truyện/);
    ok('path: locked stations are not links, video is always open (film flow works), film view has "← Đường truyện"');
    await h.page.goto(url(base, 'T-OWED', '&film=1')); await h.page.waitForSelector('#hw-watch:not([hidden])', { timeout: 20000 });
    ok('the film flow opens for an owed task');
    await h.page.goto(url(base, 'T-NOPE')); await h.page.waitForSelector('#hw-unavailable:not([hidden])', { timeout: 20000 });
    assert.equal(await h.page.locator('#hw-unavailable-home').isVisible(), true);
    ok('a task that is not the kid\'s: Vietnamese message + a way home'); await h.context.close(); }
  // week list + home card + celebration
  { const h = await newPage(browser, base, makeSv({ latest_mark: { sub_id: 's1', task_id: 'T-LOG1', title: 'What Colour Are Your Eyes?', diamonds: 20, note: 'Giỏi lắm!', marked_at: '2026-12-08T10:00:00Z' } }));
    await h.page.goto(`${base}/read2lead?code=${CODE}`); await h.page.waitForSelector('#home-hw:not([hidden])', { timeout: 20000 });
    assert.match(await text(h.page, '#home-hw'), /Bài về nhà tuần này/); assert.match(await text(h.page, '#hpc-due'), /Hạn: Chủ nhật 20\/12/);
    assert.match(await text(h.page, '#hpc-owe'), /1 bài nợ:.*Quibble Goes Sailing/s); assert.equal(await h.page.locator('#hpc-stories .hpc__st').count(), NSTORIES);
    assert.match(await text(h.page, '#hpc-listen-n'), /12\/20 lần nghe/);
    await h.page.waitForSelector('#hw-celebrate:not([hidden])', { timeout: 10000 });
    assert.match(await text(h.page, '#hwc-title'), /Thầy Felix đã chấm bài!/); assert.match(await text(h.page, '#hwc-gems'), /\+20/);
    await h.page.click('#hwc-close'); assert.equal(await h.page.locator('#hw-celebrate').isHidden(), true);
    await h.page.reload(); await h.page.waitForSelector('#home-hw:not([hidden])'); await sleep(800);
    assert.equal(await h.page.locator('#hw-celebrate').isHidden(), true, 'the celebration shows once per mark');
    ok('home card from homework_week (due, owed, both stories, listen bar); celebration keys on latest_mark and shows once');
    await h.page.goto(url(base, '')); await h.page.waitForSelector('#hp-stories .hp-story');
    assert.equal(await h.page.locator('#hp-owed .hp-card--owe').count(), 1); assert.equal(await h.page.locator('#hp-stories .hp-story').count(), NSTORIES);
    assert.match(await text(h.page, '#hp-sub'), /Tuần 14\/12 – 20\/12/); assert.match(await text(h.page, '#hp-listen-n'), /12\/20/);
    await h.page.waitForSelector('#hw-log-rows .hw__row'); assert.match(await h.page.locator('#hw-log-rows a.hw__row').first().getAttribute('href'), /task=T-/);
    ok('week list: owed first, two story cards, listen bar, "Các tuần trước" rows link to ?task='); await noErrors(h, 'home/list'); await h.context.close(); }
  // empty week: no card on home
  { const h = await newPage(browser, base, makeSv({ tweak: sv => { sv.tasks = {}; } }));
    await h.page.goto(`${base}/read2lead?code=${CODE}`); await sleep(2500);
    assert.equal(await h.page.locator('#home-hw').isHidden(), true); ok('home: the card is hidden when there are no stories and no owed'); await h.context.close(); }
  // touch targets
  { const h = await newPage(browser, base, makeSv());
    await h.page.goto(url(base, 'T-FOX')); await h.page.waitForSelector('#hp-stations .hp-st');
    const small = await h.page.evaluate(() => [...document.querySelectorAll('.hp a, .hp button, .hp-st')].filter(e => e.offsetParent && !e.closest('[hidden]')).map(e => ({ t: (e.textContent || '').trim().slice(0, 20), h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width })).filter(x => x.h < 44 || x.w < 44));
    assert.deepEqual(small, [], 'every path control is >= 44px: ' + JSON.stringify(small));
    ok('path: every visible control is at least 44px'); await h.context.close(); }
  void T; void pk;
}

// ---------- AC10: the screenshots ----------
async function shots(browser, base, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const names = [];
  const save = async (page, name, opts = {}) => { await sleep(500); const f = `hp-kid-${name}-built.png`; await page.screenshot({ path: path.join(dir, f), ...opts }); names.push(f); };
  const T = BIRDS;
  const richSv = () => makeSv({ listens: { count: 12, goal: 20 }, tweak: sv => { const t = sv.tasks[T]; t.games = { pic: { best: 3, plays: 2, paid: 15 }, boss: { best: 3, plays: 1, paid: 15 }, fix_mem: { best: 0, plays: 0, paid: 0 } }; sv.diamonds = 355; sv.tasks['T-FOX'].title = 'Yellow'; } });
  // home 390
  { const h = await newPage(browser, base, richSv(), { size: { width: 390, height: 844 } });
    await h.page.goto(`${base}/read2lead?code=${CODE}`); await h.page.waitForSelector('#home-hw:not([hidden])'); await sleep(900); await save(h.page, 'home-390', { fullPage: true }); await h.context.close(); }
  // week / path at 390 / 768 / 1024
  for (const w of [390, 768, 1024]) {
    const h = await newPage(browser, base, richSv(), { size: { width: w, height: 900 } });
    await h.page.goto(url(base, '')); await h.page.waitForSelector('#hp-stories .hp-story'); await h.page.waitForSelector('#hw-log-rows .hw__row'); await save(h.page, `week-${w}`, { fullPage: true });
    await h.page.goto(url(base, T)); await h.page.waitForSelector('#hp-stations .hp-st'); await save(h.page, `path-${w}`, { fullPage: true });
    await h.context.close();
  }
  // game 390 / 1024 (mid-game, pic)
  for (const w of [390, 1024]) {
    const h = await newPage(browser, base, richSv(), { size: { width: w, height: w === 390 ? 844 : 800 } });
    await openGame(h.page, base, T, 'pic');
    await poll(h.page, () => !window.__state().lock, null, 40000);
    let s = await st(h.page); await tap(h.page, `.hp-panel[data-p="${s.answer}"]`); await sleep(400);
    await save(h.page, `game-${w}`, { fullPage: w === 390 }); await h.context.close();
  }
  // every game at 390 (Addendum UA-2): the start card and the in-play screen, no clipped text
  for (const g of ['pic', 'order', 'boss', 'boss_hard', 'fix_mem', 'rain', 'train', 'ghost']) {
    const h = await newPage(browser, base, richSv(), { size: { width: 390, height: 844 } });
    await h.page.goto(url(base, T, '&play=' + g)); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    await save(h.page, `${g}-start-390`, { fullPage: true });
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000); await sleep(2500);
    await save(h.page, `${g}-390`, { fullPage: true }); await h.context.close();
  }
  // win 390: boss with one wrong answer, picture-5 style (2 stars, +10)
  { const sv = richSv(); sv.tasks[T].games.boss = { best: 0, plays: 0, paid: 0 }; sv.tasks[T].games.pic = { best: 3, plays: 1, paid: 15 };
    const h = await newPage(browser, base, sv, { size: { width: 390, height: 720 } });
    await playBoss(h, T, 'boss', { wrongFirst: true }); await sleep(900); await save(h.page, 'win-390'); await h.context.close(); }
  // say 390: a close-but-not-perfect try; and the mic-denied state
  { const h = await newPage(browser, base, richSv(), { size: { width: 390, height: 880 }, init: [SR_STUB] });
    await h.page.goto(url(base, T, '&play=say')); await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 40000);
    for (let i = 0; i < 9; i++) { const s = await st(h.page); if (/worms/i.test(s.text) || i >= 3) break; await h.page.click('#hp-say-skip').catch(async () => { await h.page.evaluate(t => { window.__SAY = t; }, s.text); await h.page.click('#hp-say-mic'); await poll(h.page, () => window.__state().tries >= 1, null, 30000); await h.page.click('#hp-say-next'); }); await sleep(300); }
    await save(h.page, 'say-start-390', { fullPage: true });
    const s = await st(h.page);
    await h.page.evaluate(t => { window.__SAY = t.replace(/(\w+)([.!?]?)$/, 'wolms$2'); }, s.text);
    await h.page.click('#hp-say-mic'); await poll(h.page, () => window.__state().tries >= 1, null, 30000); await sleep(300);
    await save(h.page, 'say-390', { fullPage: true }); await h.context.close(); }
  { const h = await newPage(browser, base, richSv(), { size: { width: 390, height: 880 }, init: [SR_ABSENT, MIC_DENIED] });
    await h.page.goto(url(base, T, '&play=say')); await poll(h.page, () => window.__state && window.__state().stage === 'play', null, 40000); await sleep(500);
    await save(h.page, 'say-micdenied-390', { fullPage: true }); await h.context.close(); }
  // game-not-ready path 390
  { const sv = richSv(); sv.tasks[T].ready = false; const h = await newPage(browser, base, sv, { size: { width: 390, height: 900 } });
    await h.page.goto(url(base, T)); await h.page.waitForSelector('#hp-stations .hp-st'); await save(h.page, 'path-notready-390', { fullPage: true }); await h.context.close(); }
  // December: the night look stays on home
  { const h = await newPage(browser, base, richSv(), { size: { width: 390, height: 844 }, season: '2026-12-09T05:00:00Z' });
    await h.page.goto(`${base}/read2lead?code=${CODE}`); await h.page.waitForSelector('#home-hw:not([hidden])'); await sleep(900); await save(h.page, 'home-xmas-390', { fullPage: true }); await h.context.close(); }
  console.log('Screenshots:\n' + names.map(n => '  ' + path.join(dir, n)).join('\n'));
}

// ---------- Christmas look of the story path: the "Đường truyện" line and the note stay readable at every width ----------
async function xmasPath(browser, base, dir) {
  const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  for (const w of [360, 390, 768, 1280]) {
    const h = await newPage(browser, base, makeSv(), { size: { width: w, height: w >= 768 ? 900 : 844 }, season: '2026-12-09T05:00:00Z' });
    await h.page.goto(url(base, BIRDS)); await h.page.waitForSelector('#hp-stations .hp-st'); await sleep(700);
    const cs = await h.page.evaluate(() => ['#hp-line .hp-d', '#hp-line-n', '#hp-pathnote'].map(s => { const e = document.querySelector(s); return { s, c: getComputedStyle(e).color, vis: !e.closest('[hidden]') }; }));
    for (const x of cs) { assert.ok(x.vis, x.s + ' visible at ' + w); assert.ok(lum(x.c) > 0.6, `${x.s} is light at ${w}: ${x.c}`); }
    if (dir && (w === 390 || w === 1280)) { fs.mkdirSync(dir, { recursive: true }); await h.page.screenshot({ path: path.join(dir, `sr-hw-xmas-${w}.png`), fullPage: true }); }
    await h.context.close();
  }
  ok('Christmas look: the "Đường truyện" line and the note are light at 360, 390, 768 and 1280');
}


// ---------- R2L-RETELL-LADDER: the film screen helps (drawings R1-R6) ----------
const launchCam = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
async function filmPage(browser, base, retell, size = { width: 390, height: 844 }) {
  const h = await newPage(browser, base, makeSv({ retell }), { size });
  await h.page.goto(url(base, BIRDS, '&film=1'));
  await h.page.waitForSelector('#hw-watch:not([hidden])', { timeout: 20000 });
  await h.page.waitForSelector('#wk-film .wk-pn', { timeout: 20000 });
  await sleep(400);
  return h;
}
const rtMode = page => page.evaluate(() => document.getElementById('rt-host') ? document.getElementById('rt-host').dataset.mode : null);
const rtWait = (page, mode, timeout = 30000) => poll(page, m => document.getElementById('rt-host') && document.getElementById('rt-host').dataset.mode === m, mode, timeout);
async function filmRetell(browser, base, dir) {
  const shot = async (h, name) => { if (dir) { fs.mkdirSync(dir, { recursive: true }); if (/^R[123]$/.test(name)) { await h.page.screenshot({ path: path.join(dir, name + '-page.png'), fullPage: true }); await h.page.locator('#hw-record').screenshot({ path: path.join(dir, name + '.png') }); } else await h.page.screenshot({ path: path.join(dir, name + '.png'), fullPage: true }); } };
  const noScroll = async h => assert.ok(await h.page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), 'the page does not scroll');
  const br = await launchCam();
  try {
  // 1. no retell.json (404, bad JSON, wrong count): the film screen is today's, nothing added, no audio asked
  for (const json of ['404', 'bad', 'wrong']) {
    const h = await filmPage(br, base, { json });
    await sleep(500);
    assert.equal(await h.page.locator('#rt-host').count(), 0, json + ': no helps');
    assert.equal(await h.page.evaluate(() => document.getElementById('main').dataset.retell || ''), '', json + ': page not in retell mode');
    assert.equal(await h.page.locator('.wk-pn .wk-ok').count(), RT_NP - 1, json + ': today\'s strip, ticks on every other picture');
    assert.equal(await h.page.locator('.wk-pn').count(), RT_NP);
    assert.ok(!(h.sv.assetHits || []).some(n => /^r\d+\.mp3$/.test(n)), json + ': no clips asked');
    await h.page.click('#hw-rec'); await poll(h.page, () => document.getElementById('hw-rec').dataset.recording === 'true', null, 10000);
    assert.equal(await h.page.locator('#rt-help').count(), 0, json + ': no chips while filming');
    assert.equal(await h.page.locator('#wk-next').isVisible(), true, json + ': Tranh tiếp as today');
    await h.page.click('#hw-rec'); await h.context.close();
  }
  ok('film screen: no retell.json (404 / bad JSON / wrong count) behaves exactly as today');
    // 2. R1: ready; listen to the end -> R3; Nghe lại; then film with the helps
    { const h = await filmPage(br, base, { json: 'ok' });
      await rtWait(h.page, 'idle');
      assert.equal(await h.page.locator('#rt-listen').textContent(), '🔊 Nghe kể mẫu');
      assert.equal(await h.page.locator('.rt-hint').innerText(), 'Nghe kể mẫu trước, rồi tới lượt con nhé!');
      assert.equal(await h.page.locator('.wk-pn .wk-ok').count(), 0, 'R1: no ticks');
      assert.ok((await h.page.locator('#rt-listen').boundingBox()).height >= 44);
      await shot(h, 'R1');
      await h.page.click('#rt-listen'); await rtWait(h.page, 'playing');
      const seen = [];
      for (let i = 0; i < RT_NP; i++) {
        await poll(h.page, n => { const sp = document.querySelector('.rt-dots span'); return sp && sp.textContent.startsWith((n + 1) + '/'); }, i, 15000);
        const info = await h.page.evaluate(() => ({ sent: document.getElementById('rt-sent').textContent, keys: [...document.querySelectorAll('#rt-sent b')].map(b => b.textContent), lang: document.getElementById('rt-sent').lang, big: [...document.querySelectorAll('#wk-film .wk-pn')].findIndex(n => n.getBoundingClientRect().width > 120), ticks: document.querySelectorAll('.wk-pn .wk-ok').length }));
        assert.equal(info.sent, RT_LINES[i].say); assert.deepEqual(info.keys, RT_LINES[i].keys.map(k => info.keys.find(x => x.toLowerCase() === k.toLowerCase()) || k)); assert.equal(info.lang, 'en'); assert.equal(info.big, i); assert.equal(info.ticks, 0);
        if (i === 2) await shot(h, 'R2');
        seen.push(i);
        if (i < RT_NP - 1) await poll(h.page, n => document.querySelector('.rt-dots span').textContent.startsWith((n + 2) + '/') || !document.getElementById('rt-sent'), i, 15000);
      }
      await rtWait(h.page, 'done');
      assert.deepEqual(seen, [...Array(RT_NP).keys()]);
      assert.equal(await h.page.locator('#rt-again').textContent(), '🔁 Nghe lại'); assert.equal(await h.page.locator('.rt-hint').count(), 0);
      const bx = await h.page.locator('#rt-again').boundingBox(), cam = await h.page.locator('.hw__camera').boundingBox(); assert.ok(bx.width > 300, 'Nghe lại is full width'); assert.ok(bx.height >= 44);
      await shot(h, 'R3');
      assert.deepEqual([...new Set((h.sv.assetHits || []).filter(n => /^r\d/.test(n)))], Array.from({ length: RT_NP }, (_, i) => `r${i + 1}.mp3`), 'every clip played');
      await h.page.click('#rt-again'); await rtWait(h.page, 'playing');
      ok('retell: R1 -> listen to the end (strip follows, key words marked, lang=en, no ticks) -> R3 "Nghe lại" -> plays again');
      // 3. stop mid-way
      await h.page.click('#rt-pause'); await rtWait(h.page, 'idle');
      assert.equal(await h.page.locator('#rt-sent').count(), 0); assert.notEqual(await h.page.evaluate(() => document.getElementById('hw-rec').dataset.recording), 'true'); assert.equal(await h.page.evaluate(() => window.__rtState().paused), true, 'voice stopped by Dừng');
      await sleep(1500); assert.equal(await rtMode(h.page), 'idle', 'stays stopped');
      ok('retell: "⏸ Dừng" stops and returns to R1');
      // 4. start filming while the example plays
      await h.page.click('#rt-listen'); await rtWait(h.page, 'playing');
      await h.page.click('#hw-rec'); await poll(h.page, () => document.getElementById('hw-rec').dataset.recording === 'true', null, 15000);
      await rtWait(h.page, 'rec');
      assert.equal(await h.page.locator('#rt-sent').count(), 0); assert.equal(await h.page.locator('#rt-listen').count(), 0);
      assert.equal(await h.page.evaluate(() => document.querySelector('.hw__liveel') && !document.querySelector('.hw__liveel').hidden), true, 'camera is live');
      await sleep(1500); assert.equal(await rtMode(h.page), 'rec', 'the voice does not move the screen on');
      assert.equal(await h.page.evaluate(() => window.__rtState().paused), true, 'voice stopped');
      ok('retell: pressing "Bắt đầu quay" while the example plays stops the voice, hides the sentence, and records');
      // 5. chips change with Tranh tiếp; last picture
      for (let i = 0; i < RT_NP; i++) {
        const c = await h.page.evaluate(() => ({ starter: document.querySelector('.rt-starter').textContent, starterLang: document.querySelector('.rt-starter').lang, kws: [...document.querySelectorAll('.rt-kw')].map(k => k.textContent), kwLang: [...document.querySelectorAll('.rt-kw')].every(k => k.lang === 'en'), ticks: document.querySelectorAll('.wk-pn .wk-ok').length, sentence: !!document.getElementById('rt-sent') }));
        const starters = RT_NP === 5 ? ['First', 'Then', 'After that', 'Next', 'In the end'] : ['First', 'Then', 'After that', 'In the end'];
        assert.equal(c.starter, starters[i] + ', …'); assert.deepEqual(c.kws, RT_LINES[i].keys); assert.equal(c.starterLang, 'en'); assert.ok(c.kwLang); assert.equal(c.ticks, i, 'ticks only on pictures filmed past'); assert.equal(c.sentence, false, 'never the sentence while filming');
        for (const b of await h.page.locator('.rt-starter, .rt-kw').all()) assert.ok((await b.boundingBox()).height >= 44);
        if (i === 1) await shot(h, 'R4');
        if (i < RT_NP - 1) { assert.equal(await h.page.locator('#wk-next').isVisible(), true); await h.page.click('#wk-next'); await poll(h.page, n => document.querySelectorAll('.wk-pn .wk-ok').length === n, i + 1, 5000); }
      }
      assert.equal(await h.page.locator('#wk-next').isVisible(), false, 'last picture: no Tranh tiếp');
      const xb = await h.page.locator('#hw-rec').boundingBox(); assert.ok(xb.width > 300, 'Xong takes the full width: ' + xb.width);
      assert.equal(await text(h.page, '#hw-rec-label'), 'Xong');
      await shot(h, 'R5'); await noScroll(h);
      ok('retell: chips (starter + key words, lang=en) change with "Tranh tiếp"; ticks only on filmed pictures; last picture has "Xong" full width');
      await h.page.click('#hw-rec'); await poll(h.page, () => !document.getElementById('hw-review').hidden, null, 15000).catch(() => {});
      assert.deepEqual(h.errors, []);
      await h.context.close(); }
    // 5b. the voice stops when the page is hidden, and when a ready-made video is picked
    { const h = await filmPage(br, base, { json: 'ok' });
      await rtWait(h.page, 'idle'); await h.page.click('#rt-listen'); await rtWait(h.page, 'playing');
      await h.page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
      assert.equal(await h.page.evaluate(() => window.__rtState().paused), true, 'voice stopped when hidden');
      await rtWait(h.page, 'idle');
      await h.page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); });
      const hitsBeforeListen = (h.sv.assetHits || []).filter(n => /^r\d/.test(n)).length;
      await h.page.click('#rt-listen'); await rtWait(h.page, 'playing');
      // the clip for this listen is asked a moment after the click: wait until it has arrived, so it is not mistaken for a clip asked after the pick
      for (let t = 0; (h.sv.assetHits || []).filter(n => /^r\d/.test(n)).length === hitsBeforeListen && t < 100; t++) await sleep(50);
      const clipsBefore = (h.sv.assetHits || []).filter(n => /^r\d/.test(n)).length;
      assert.ok(clipsBefore > hitsBeforeListen, 'the clip for this listen was asked before the pick');
      const vf = path.join(tmp, 'story.mp4');
      await h.page.setInputFiles('#hw-file', vf);
      await poll(h.page, () => !document.getElementById('hw-review').hidden, null, 15000);
      assert.equal(await h.page.evaluate(() => window.__rtState().paused), true, 'voice stopped after picking a video');
      await sleep(2500);
      assert.equal((h.sv.assetHits || []).filter(n => /^r\d/.test(n)).length, clipsBefore, 'no more clips asked after the review opened (no later clip, no repeat)');
      ok('retell: the voice stops when the page is hidden and when a ready-made video is picked');
      await h.context.close(); }
    // 6. a missing clip never stalls: the sentence shows ~4 s, then on
    { const h = await filmPage(br, base, { json: 'ok', missing: ['r2.mp3'] });
      await rtWait(h.page, 'idle'); await h.page.click('#rt-listen');
      await poll(h.page, () => document.querySelector('.rt-dots span') && document.querySelector('.rt-dots span').textContent.startsWith('2/'), null, 10000);
      const t0 = Date.now(); await poll(h.page, () => document.querySelector('.rt-dots span').textContent.startsWith('3/'), null, 15000);
      const dt = Date.now() - t0; assert.ok(dt >= 3000 && dt <= 7500, 'missing clip: sentence shown about 4 s: ' + dt);
      await rtWait(h.page, 'done'); ok('retell: a missing clip shows its sentence for ~4 s, then on; the end is reached (' + dt + ' ms)');
      await h.context.close(); }
    // 7. 360x640 while filming (R6): nothing is cut and the page does not scroll
    { const h = await filmPage(br, base, { json: 'ok' }, { width: 360, height: 640 });
      await rtWait(h.page, 'idle'); await h.page.click('#hw-rec'); await rtWait(h.page, 'rec'); await h.page.click('#wk-next'); await sleep(500);
      await shot(h, 'R6');
      for (const sel of ['#hw-rec', '#wk-next', '.rt-starter', '.hw__camera']) { const b = await h.page.locator(sel).first().boundingBox(); assert.ok(b.y + b.height <= 641 && b.x >= 0 && b.x + b.width <= 361, sel + ' inside the screen'); }
      for (const sel of ['#hw-rec', '#wk-next']) assert.ok((await h.page.locator(sel).boundingBox()).height >= 44);
      ok('retell: 360x640 while filming, buttons and chips inside the screen');
      await h.context.close(); }
  } finally { await br.close(); }
}

// ---------- main ----------
if (!fs.existsSync(path.join(DIST, 'read2lead/homework/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const { srv, base } = await serveDist();
const browser = await launch();
try {
  if (process.argv.includes('--xmas-only')) { await xmasPath(browser, base, shotsDir); console.log('xmas-only done'); }
  else if (process.argv.includes('--retell-only')) { await filmRetell(browser, base, args.includes('--retell-shots') ? args[args.indexOf('--retell-shots') + 1] : null); console.log(`retell-only: ${checks} checks passed`); }
  else if (shotsDir) await shots(browser, base, shotsDir);
  else {
    await xmasPath(browser, base, null);
    await robustness(browser, base);
    await filmRetell(browser, base, args.includes('--retell-shots') ? args[args.indexOf('--retell-shots') + 1] : null);
    await allGames(browser, base, 'T-FOX');
    if (hasReal) await allGames(browser, base, 'T-BIRDS');
    console.log(`\nHomework e2e: ${checks} checks passed${hasReal ? '' : ' (NP=4 fixture only: the real pack was not read)'}`);
  }
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await browser.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
