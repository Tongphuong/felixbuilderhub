#!/usr/bin/env node
// R2L-OSAD-WAKE lane U, acceptance W1/W5-W11: "Wake the Story" in REAL Chrome, every API stubbed by route interception.
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/wake-e2e.mjs [scenario ...] [--shots <dir>]
// Scenarios (default: all): full resume denied nomic norecorder silent savefail off zalo doubletap hidden
// - The page is served WITH the site's real CSP and Permissions-Policy (the worker's strings, script hashes computed per page), because
//   header-free local runs missed the block that killed every game in a live class on 2026-12-10. Any securitypolicyviolation fails a run.
// - The fake child's voice = the first seconds of the real Birds a100.mp3 (read at run time from ~/work/onestory-data, never committed),
//   as a WAV through Chrome's fake microphone; "silent" runs use a silent WAV.
// - --shots <dir>: save s1..s9 at 390 and s2/s5/s8 at 360, 768, 1024 into <dir> (nothing else runs).
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const wanted = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--shots');
const DATA = path.join(os.homedir(), 'work/onestory-data');
const APPLY = path.join(DATA, 'packs-apply/L1_Jan_29'), NEWER = path.join(DATA, 'packs-2026-12-10/L1_Jan_29');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'osad-wake-e2e-'));
const CODE = 'R2L-TEST', TASK = 'T-BIRDS';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let checks = 0;
const ok = m => { checks++; console.log('PASS ' + m); };
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);

// ---------- the content: the real Birds pack, read at run time ----------
for (const f of [path.join(APPLY, 'a100.mp3'), path.join(APPLY, 'pic.jpg'), path.join(APPLY, 'draft.json')]) if (!fs.existsSync(f)) { console.error('missing ' + f); process.exit(2); }
const pack = JSON.parse(fs.readFileSync(path.join(fs.existsSync(path.join(NEWER, 'draft.json')) ? NEWER : APPLY, 'draft.json'), 'utf8'));
const ASSETS = { a100: fs.readFileSync(path.join(APPLY, 'a100.mp3')), a85: fs.readFileSync(path.join(APPLY, 'a85.mp3')), pic: fs.readFileSync(path.join(APPLY, 'pic.jpg')) };
const PANELS = [...new Set(pack.sentences.map(s => s.si))].sort((a, b) => a - b);
const NP = PANELS.length;
// the fake voice: 4 s of the real narration then 1.6 s of quiet, looping (the quiet lets the 1.2 s silence rule end a take)
const VOICE = path.join(tmp, 'voice.wav'), QUIET = path.join(tmp, 'quiet.wav');
ff('-i', path.join(APPLY, 'a100.mp3'), '-t', '4', '-ar', '16000', '-ac', '1', '-af', 'apad=whole_dur=5.6', VOICE);
ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '6', QUIET);
ff('-f', 'lavfi', '-i', 'color=c=0x4a90e2:s=320x180:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', path.join(tmp, 'story.mp4'));
const VIDEO = fs.readFileSync(path.join(tmp, 'story.mp4'));

// ---------- a tiny model of the server (spec 4.2 / 4.3, shapes of claude-bg/mark-osad-wake b5b333e) ----------
function makeSv(o = {}) {
  const sv = { diamonds: 355, week: ['2026-12-14', '2026-12-20'], failPlay: 0, plays: [], submits: [] };
  sv.failPlay = o.failPlay || 0;
  sv.wake = o.wake === null ? null : { awake: [], voiced: [], plays: 0, paid: 0, ...(o.wake || {}) };
  return sv;
}
const cover = (list, panels) => panels.every(p => list.includes(p));
function storyView(sv) {
  const done = { best: 3, plays: 1, paid: 10, state: 'passed' };
  const stations = { pic: done, boss: done, fix_mem: done, say: { best: 0, plays: 0, paid: 0, state: 'open' } };
  const v = { task_id: TASK, story_key: pack.key, title: pack.title, mode: 'retell', week_start: sv.week[0], due_date: sv.week[1], open: true, stations, bonus: {}, video: { status: 'todo' }, done: 3, pack: { ready: true, audio: true } };
  if (sv.wake) {
    const w = sv.wake, best = cover(w.voiced, PANELS) ? 3 : cover(w.awake, PANELS) ? 1 : 0;
    v.wake = { enabled: true, awake: w.awake, voiced: w.voiced, np: NP, paid: w.paid, done: cover(w.awake, PANELS) };
    stations.say = { best, plays: w.plays, paid: w.paid, state: best >= 2 ? 'passed' : w.plays >= 1 ? 'tried' : 'open' };
  }
  return v;
}
function applyWake(sv, b) {
  if (!sv.wake) return [400, { ok: false, error: 'game_invalid' }];
  if (!Number.isInteger(b.panel) || !PANELS.includes(b.panel) || typeof b.voiced !== 'boolean') return [400, { ok: false, error: 'panel_invalid', message: 'Bức tranh không hợp lệ.' }];
  const w = sv.wake; w.plays++;
  if (!w.awake.includes(b.panel)) w.awake.push(b.panel);
  if (b.voiced && !w.voiced.includes(b.panel)) w.voiced.push(b.panel);
  let awarded = 0;
  if (w.paid === 0 && cover(w.voiced, PANELS)) { awarded = 10; w.paid = 10; sv.diamonds += 10; }
  return [200, { ok: true, wake: { awake: w.awake, voiced: w.voiced, np: NP, paid: w.paid, done: cover(w.awake, PANELS) }, diamonds_awarded: awarded, diamonds: sv.diamonds, story: storyView(sv) }];
}

// ---------- the page, served with the site's real security headers ----------
function headersFor(file, buf) {
  const h = { 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=()' };
  const inline = file.endsWith('.html') ? [...buf.toString('utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => "'sha256-" + crypto.createHash('sha256').update(m[1]).digest('base64') + "'") : [];
  h['Content-Security-Policy'] = `default-src 'self'; script-src 'self' ${inline.join(' ')}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
  return h;
}
function serveDist() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file = file + '/index.html';
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', ...headersFor(file, buf) });
    res.end(buf);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}
async function stubApi(context, sv) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname, q = u.searchParams, method = route.request().method();
    const weekBody = () => ({ ok: true, week_start: sv.week[0], due_date: sv.week[1], stories: [storyView(sv)], owed: [], owed_total: 0, listens: { count: 12, goal: 20 }, latest_mark: null });
    if (p === '/api/read2lead-progress') return json(route, { ok: true, progress: { student_name: 'Minh', homework_week: weekBody(), current_pack: null }, read2lead_state: { diamonds: sv.diamonds, streak_days: 3 }, original_pack_retired: false });
    if (p === '/api/read2lead-homework-week') { const body = weekBody(); if (q.get('task')) body.focus = storyView(sv); return json(route, body); }
    if (p === '/api/read2lead-homework-pack') return json(route, { ok: true, story_key: pack.key, title: pack.title, sentences: pack.sentences, extra: pack.extra });
    if (p === '/api/read2lead-homework-asset') {
      const name = q.get('name');
      return route.fulfill({ status: 200, contentType: name === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body: name === 'a100.mp3' ? ASSETS.a100 : name === 'a85.mp3' ? ASSETS.a85 : ASSETS.pic });
    }
    if (p === '/api/read2lead-homework-play' && method === 'POST') {
      const body = JSON.parse(route.request().postData() || '{}');
      sv.plays.push(body);
      if (sv.failPlay > 0) { sv.failPlay--; return json(route, { ok: false, error: 'account_transaction_unavailable' }, 503); }
      if (body.event === 'wake') { const [s, r] = applyWake(sv, body); return json(route, r, s); }
      return json(route, { ok: true, diamonds_awarded: 0, diamonds: sv.diamonds, story: storyView(sv) });
    }
    if (p === '/api/read2lead-homework-submit' && method === 'POST') { const b = route.request().postDataBuffer(); sv.submits.push({ ct: route.request().headers()['content-type'], len: b ? b.length : 0 }); return json(route, { ok: true, status: 'submitted' }); }
    if (p === '/api/read2lead-homework-log') return json(route, { ok: true, weeks: [], totals: { weeks: 0, submitted: 0, marked: 0, diamonds: 0 } });
    if (p === '/api/read2lead-osad-video') return route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO });
    return json(route, { ok: false }, 404);
  });
}

// ---------- browser helpers ----------
const launch = wav => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
// counts getUserMedia calls, optionally refuses them, and records CSP violations
const PROBE = `(() => { window.__gum = []; window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  const md = navigator.mediaDevices; if (md && md.getUserMedia) { const o = md.getUserMedia.bind(md); md.getUserMedia = function (c) { window.__gum.push(Object.keys(c || {}).join('+')); const m = window.__GUM_MODE;
    if (m === 'denied') return Promise.reject(new DOMException('denied', 'NotAllowedError')); if (m === 'nomic') return Promise.reject(new DOMException('none', 'NotFoundError')); return o(c); }; } })();`;
async function newPage(browser, base, sv, { size = { width: 390, height: 844 }, mode = '', ua, perms } = {}) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(ua ? { userAgent: ua } : {}), ...(perms ? { permissions: perms } : {}) });
  await context.addInitScript(({ m }) => { window.MUTE = true; window.__GUM_MODE = m; window.__R2L_SEASON_NOW__ = '2026-12-09T05:00:00Z'; }, { m: mode });
  await context.addInitScript(PROBE);
  await stubApi(context, sv);
  const reqs = [];
  context.on('request', r => { if (r.method() !== 'GET') { const b = r.postDataBuffer(); reqs.push({ url: new URL(r.url()).pathname, ct: r.headers()['content-type'] || '', len: b ? b.length : 0, riff: b ? b.subarray(0, 4).toString() === 'RIFF' : false, body: b && b.length < 2000 ? b.toString('utf8') : '' }); } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource|status of 5|status of 4/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, base, sv, reqs, size };
}
const gameUrl = (base, extra = '') => `${base}/read2lead/homework?code=${CODE}&task=${TASK}${extra}`;
const st = page => page.evaluate(() => window.__state && window.__state());
const poll = (page, fn, arg, timeout = 60000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const gum = h => h.page.evaluate(() => window.__gum.length);
async function clean(h, what) {
  assert.deepEqual(h.errors, [], what + ': no console/page errors: ' + h.errors.join(' | '));
  assert.deepEqual(await h.page.evaluate(() => window.__csp), [], what + ': no CSP violations');
}
async function shot(h, name, opts = {}) { if (!shotsDir) return; fs.mkdirSync(shotsDir, { recursive: true }); await sleep(450); await h.page.screenshot({ path: path.join(shotsDir, name + '.png'), ...opts }); }

// Plays the game like a child: acts on whatever screen is showing until a `stop` screen. hooks[screen](s) may take over (return true).
async function drive(h, { stop = ['all'], hooks = {}, stats = {}, timeout = 900000, onCant = 'retry' } = {}) {
  const t0 = Date.now(); let lastKey = '', lastAt = 0;
  for (;;) {
    if (Date.now() - t0 > timeout) throw new Error('drive timed out: ' + JSON.stringify(await st(h.page)));
    const s = await st(h.page);
    if (!s) { await sleep(150); continue; }
    if (stop.includes(s.screen)) return s;
    const key = [s.screen, s.round, s.panel, s.ui, s.fails].join(':');
    if (key === lastKey && Date.now() - lastAt < 4000) { await sleep(120); continue; }
    if (['listen', 'rec'].includes(s.screen)) { await sleep(120); continue; }
    lastKey = key; lastAt = Date.now();
    if (hooks[s.screen] && await hooks[s.screen](s)) continue;
    stats[s.screen] = (stats[s.screen] || 0) + 1;
    const click = sel => h.page.click(sel, { timeout: 5000 }).catch(() => {});
    if (s.screen === 'start') await click('[data-act=go]');
    else if (s.screen === 'ready') await click('[data-act=mic]');
    else if (s.screen === 'compare') await click('[data-act=same]');
    else if (s.screen === 'cant') await click(onCant === 'skip' && s.skipVisible ? '[data-act=skip]' : '[data-act=retry]');
    else if (s.screen === 'awake') await click('[data-act=nextpic], [data-act=toall]');
    await sleep(150);
  }
}
const open = async (h, extra = '&play=wake') => { await h.page.goto(gameUrl(h.base, extra)); await poll(h.page, () => (window.__state && window.__state().screen === 'start') || document.querySelector('#hw-unavailable:not([hidden])'), null, 30000); };
const posts = h => h.reqs.filter(r => r.url === '/api/read2lead-homework-play');
function assertNothingUploaded(h, what) {
  const bad = h.reqs.filter(r => r.url !== '/api/read2lead-homework-play' && r.url !== '/api/read2lead-homework-submit');
  assert.deepEqual(bad, [], what + ': only the play event is ever posted');
  for (const r of posts(h)) { assert.match(r.ct, /^application\/json/); assert.ok(r.len < 400 && !r.riff, what + ': a play event is a tiny JSON, no audio (' + r.len + ' bytes)'); }
  assert.equal(h.reqs.filter(r => /audio|octet|video/.test(r.ct) || r.riff).length, 0, what + ': no request carries audio');
}

// ---------- scenarios ----------
async function full(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  // the path: row 4 is Wake the Story
  await h.page.goto(`${base}/read2lead/homework?code=${CODE}&task=${TASK}`); await h.page.waitForSelector('#hp-stations .hp-st');
  const row = h.page.locator('#hp-stations [data-station="wake"]');
  assert.match(await row.innerText(), /4 · Wake the Story[\s\S]*Đánh thức truyện bằng giọng của con · đủ tranh \+10[\s\S]*Chơi/);
  assert.equal(await h.page.locator('#hp-stations [data-station="say"]').count(), 0, 'the Say it like the book row is replaced');
  ok('path: row 4 is "Wake the Story" with its sub-line and "Chơi"; the "Say it like the book" row is gone');
  await row.click(); await poll(h.page, () => window.__state && window.__state().screen === 'start');
  await shot(h, 's1-390-built');
  const stats = {}; let sawBook = false, sawMe = false, checked = false;
  const t0 = Date.now();
  await drive(h, { stats, hooks: { compare: async () => {
    // asserted ONCE (the first compare screen): book, then the child, then both buttons back to "play"
    if (!checked) { checked = true; const t = Date.now(); while (Date.now() - t < 20000) { const p = (await st(h.page)).playing; if (p === 'book') sawBook = true; if (p === 'me') { sawMe = true; break; } await sleep(80); } 
      if (sawMe) { await poll(h.page, () => window.__state().playing === null, null, 15000); assert.equal(await h.page.locator('.wk-pl svg path[d^="M8 5"]').count(), 2, 'both play buttons show "play" again'); } }
    return false; } } });
  assert.ok(sawBook && sawMe, 'compare plays the book, then the child, by itself');
  ok("the compare screen plays the book then the child's own take by itself (through the shared audio context)");
  const s = await st(h.page);
  assert.equal(s.awake.length, NP); assert.equal(s.voiced.length, NP); assert.equal(s.awarded, 10);
  assert.match(await h.page.locator('.wk-gem').innerText(), /\+10 kim cương!/);
  assert.equal(await gum(h), 1, 'ONE getUserMedia for the whole visit');
  const wakes = posts(h).map(r => JSON.parse(r.body)).filter(b => b.event === 'wake');
  assert.deepEqual(wakes.map(b => b.panel), PANELS); assert.ok(wakes.every(b => b.voiced === true && b.secs >= 1));
  ok(`W6 full run: all ${NP} pictures woke by themselves, ${wakes.length} saves with voiced:true, s7 shows "+10 kim cương!" from the server (${Math.round((Date.now() - t0) / 1000)} s, ${stats.cant || 0} retried take(s))`);
  assert.equal(await gum(h), 1); ok('W7: exactly one getUserMedia call for the whole visit');
  assertNothingUploaded(h, 'wake game'); ok('W9: nothing but tiny JSON play events posted before "Nộp bài", no audio in any request');
  assert.equal(sv.wake.paid, 10);
  await shot(h, 's7-390-built');
  // the film strip during a real recording
  const href = await h.page.locator('[data-act=film]').getAttribute('href'); assert.match(href, /film=1&from=wake/);
  await Promise.all([h.page.waitForNavigation(), h.page.click('[data-act=film]')]);
  await h.page.waitForSelector('#hw-record #hw-rec', { state: 'visible', timeout: 30000 }); await h.page.waitForSelector('#wk-film .wk-pn', { timeout: 20000 });
  assert.equal(await h.page.locator('#wk-film .wk-pn').count(), NP);
  await sleep(1200); // the scroll happens right after the strip is painted
  const inView = await h.page.evaluate(() => document.getElementById('hw-record').getBoundingClientRect().top < 200);
  assert.ok(inView, 'from=wake opens scrolled to the record card: top=' + await h.page.evaluate(() => [document.getElementById('hw-record').getBoundingClientRect().top, scrollY, document.documentElement.scrollHeight].join('/')));
  const words = pack.sentences.map(x => x.text.toLowerCase().slice(0, 18));
  const cardText = (await h.page.locator('#hw-record').innerText()).toLowerCase();
  assert.ok(!words.some(w => cardText.includes(w)), 'no words of the story anywhere in the record card');
  assert.equal(await h.page.locator('#hw-pick').isVisible(), true); assert.equal(await h.page.locator('#wk-next').isHidden(), true);
  await h.page.click('#hw-rec'); await poll(h.page, () => document.getElementById('hw-rec').dataset.recording === 'true', null, 20000);
  await sleep(400); await shot(h, 's8-390-built');
  const w0 = await h.page.evaluate(() => [...document.querySelectorAll('#wk-film .wk-pn')].map(p => p.style.width));
  assert.equal(await h.page.locator('#wk-next').isVisible(), true);
  await h.page.click('#wk-next'); await sleep(200);
  const w1 = await h.page.evaluate(() => [...document.querySelectorAll('#wk-film .wk-pn')].map(p => p.style.width));
  assert.notDeepEqual(w0, w1, 'Tranh tiếp → moves the wide picture on');
  for (let i = 0; i < NP - 2; i++) { await h.page.click('#wk-next'); await sleep(80); }
  assert.equal(await h.page.locator('#wk-next').isHidden(), true, 'last picture: Tranh tiếp is hidden');
  await sleep(1500); await h.page.click('#hw-rec');
  await h.page.waitForSelector('#hw-review:not([hidden])', { timeout: 20000 }); await h.page.click('#hw-submit');
  await poll(h.page, () => document.getElementById('hw-done') && !document.getElementById('hw-done').hidden, null, 20000);
  assert.equal(sv.submits.length, 1); assert.ok(sv.submits[0].len > 1000 && /video/.test(sv.submits[0].ct), 'the video is still sent: ' + JSON.stringify(sv.submits[0]));
  ok(`W10: film strip shows ${NP} pictures with the first wide, "Tranh tiếp →" moves on and hides on the last, no story words in the card, the video was recorded and sent (${sv.submits[0].len} bytes ${sv.submits[0].ct})`);
  await clean(h, 'full'); await h.context.close();
}

async function resume(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await drive(h, { stop: ['awake'] });
  await poll(h.page, () => window.__state().awake.length === 1); await poll(h.page, () => !window.__state().saving && window.__state().pending === 0);
  assert.deepEqual(sv.wake.awake, [PANELS[0]]);
  await h.page.goto(`${base}/read2lead/homework?code=${CODE}&task=${TASK}`); await h.page.waitForSelector('#hp-stations .hp-st');
  const row = await h.page.locator('#hp-stations [data-station="wake"]').innerText(); assert.match(row, /1\/5 tranh[\s\S]*Chơi tiếp/);
  await h.page.goto(gameUrl(base, '&play=wake')); await poll(h.page, () => window.__state && window.__state().screen === 'start');
  const s = await st(h.page); assert.deepEqual(s.awake, [PANELS[0]]); assert.equal(s.panel, PANELS[1]);
  assert.match(await h.page.locator('[data-act=go]').innerText(), /Chơi tiếp/); assert.match(await h.page.locator('.wk-lead').innerText(), /Còn 4 bức tranh đang ngủ/);
  ok('W6: after a reload the awake picture is kept, the path says "1/5 tranh" + "Chơi tiếp", the game resumes at picture 2');
  await clean(h, 'resume'); await h.context.close();
}

async function skipPath(vb, base, mode, expectText, label, { block = false } = {}) {
  const sv = makeSv(), h = await newPage(vb, base, sv, { mode });
  if (block) await h.context.route(/r2l-recorder\.js/, r => r.abort());
  await open(h); await h.page.click('[data-act=go]');
  await poll(h.page, () => window.__state().screen === 'cant', null, 20000);
  const s = await st(h.page); assert.equal(s.skipVisible, true, 'the skip button shows at once');
  assert.match(await h.page.locator('.wk-cant').innerText(), expectText);
  assert.ok(await h.page.locator('[data-act=skip]').isVisible());
  await shot(h, 's9-' + label + '-390-built');
  const stats = {}; const done = await drive(h, { onCant: 'skip', stats });
  assert.equal(done.awake.length, NP); assert.equal(done.voiced.length, 0); assert.equal(done.awarded, 0);
  assert.equal(await h.page.locator('.wk-gem').count(), 0, 'no diamond box');
  assert.match(await h.page.locator('.wk-again').innerText(), /Còn tranh 1, 2, 3, 4 và 5 chưa nghe thấy giọng con\. Nói lại để nhận 💎 nhé\./);
  assert.ok(await h.page.locator('[data-act=film]').isVisible()); assert.equal(sv.wake.paid, 0); assert.ok(posts(h).every(r => JSON.parse(r.body).voiced === false));
  ok(`W8 ${label}: s9 with its Vietnamese text and the skip button at once; every picture skipped to s7 with no diamonds, the "say picture again" line and "Quay video" working`);
  await clean(h, label); await h.context.close();
}

async function silent(sb, base) {
  const sv = makeSv({ wake: { awake: PANELS.slice(0, NP - 1), voiced: PANELS.slice(0, NP - 1), plays: NP - 1 } }), h = await newPage(sb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await poll(h.page, () => window.__state().screen === 'cant', null, 40000);
  const s = await st(h.page); assert.equal(s.fails, 1); assert.equal(s.skipVisible, false, 'one failed take: no skip yet');
  assert.match(await h.page.locator('.wk-cant').innerText(), /Chưa nghe thấy con[\s\S]*Con lại gần máy và nói to hơn nhé\./);
  await shot(h, 's9-silent-390-built');
  await h.page.click('[data-act=retry]'); await poll(h.page, () => window.__state().screen === 'cant' && window.__state().fails === 2, null, 40000);
  assert.equal((await st(h.page)).skipVisible, true, 'two failed takes in a row show the skip button');
  const done = await drive(h, { onCant: 'skip' });
  assert.equal(done.awake.length, NP); assert.equal(done.voiced.length, NP - 1); assert.equal(done.awarded, 0);
  assert.equal(await h.page.locator('.wk-gem').count(), 0);
  assert.match(await h.page.locator('.wk-again').innerText(), new RegExp(`Còn tranh ${PANELS[NP - 1] + 1} chưa nghe thấy giọng con`));
  assert.equal(await gum(h), 1);
  ok('W8 silent takes: s9 after each, skip button after two, skipping every step lands on s7 with no diamonds and "Còn tranh 5 chưa nghe thấy giọng con"');
  await clean(h, 'silent'); await h.context.close();
}

async function savefail(vb, base) {
  const sv = makeSv({ failPlay: 1, wake: { awake: PANELS.slice(0, NP - 1), voiced: PANELS.slice(0, NP - 1), plays: NP - 1 } }), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await drive(h);
  const s = await st(h.page);
  assert.equal(s.pending, 1); assert.equal(s.awarded, 0); assert.equal(await h.page.locator('.wk-gem').count(), 0);
  assert.match(await h.page.locator('.wk-save').innerText(), /Chưa lưu được[\s\S]*Lưu lại/);
  assert.ok(await h.page.locator('[data-act=film]').isVisible(), 'a failed save never blocks Quay video');
  await shot(h, 's7-savefail-390-built');
  await h.page.click('[data-act=save]'); await poll(h.page, () => window.__state().pending === 0 && window.__state().awarded === 10, null, 10000);
  assert.match(await h.page.locator('.wk-gem').innerText(), /\+10 kim cương!/); assert.equal(await h.page.locator('.wk-save').count(), 0);
  assert.equal(sv.wake.paid, 10); assert.equal(await gum(h), 1);
  ok('W8 save failing then recovering: s7 shows "Lưu lại", Quay video still works, one tap saves it and then "+10 kim cương!" appears (paid once)');
  await clean(h, 'savefail'); await h.context.close();
}

async function off(vb, base) {
  const sv = makeSv({ wake: null }), h = await newPage(vb, base, sv);
  await h.page.goto(`${base}/read2lead/homework?code=${CODE}&task=${TASK}`); await h.page.waitForSelector('#hp-stations .hp-st');
  assert.equal(await h.page.locator('#hp-stations [data-station="wake"]').count(), 0); assert.match(await h.page.locator('#hp-stations [data-station="say"]').innerText(), /Say it like the book/);
  await h.page.goto(gameUrl(base, '&play=wake')); await h.page.waitForSelector('#hw-unavailable:not([hidden])');
  assert.match(await h.page.locator('#hw-unavailable').innerText(), /Trò chơi này chưa có/);
  await h.page.goto(gameUrl(base, '&film=1&from=wake')); await h.page.waitForSelector('#hw-rec', { state: 'visible', timeout: 20000 }); await sleep(800);
  assert.equal(await h.page.locator('#wk-film').count(), 0, 'no strip when switched off'); assert.equal(await h.page.locator('#wk-next').isHidden(), true);
  assert.equal(h.reqs.length, 0);
  ok('W1/W11 switched off: row 4 is today\'s "Say it like the book", ?play=wake shows "Trò chơi này chưa có", the film screen has no strip');
  await clean(h, 'off'); await h.context.close();
}

async function zalo(vb, base) {
  const ua = 'Mozilla/5.0 (Linux; Android 12; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Zalo/22.1', sv = makeSv(), h = await newPage(vb, base, sv, { ua, perms: ['clipboard-read', 'clipboard-write'] });
  await open(h); await h.page.waitForSelector('.wk-notice', { timeout: 10000 });
  assert.match(await h.page.locator('.wk-notice').innerText(), /Con đang mở trong Zalo nên micro và camera có thể không chạy\. Ba mẹ bấm dấu ba chấm, chọn “Mở bằng trình duyệt” nhé\./);
  await h.page.click('[data-n=copy]'); await h.page.waitForFunction(() => /Đã chép link|Chưa chép/.test(document.querySelector('.wk-notice__ok').textContent));
  assert.match(await h.page.locator('.wk-notice__ok').innerText(), /Đã chép link!/);
  assert.equal(await h.page.evaluate(() => navigator.clipboard.readText()), h.page.url());
  await h.page.click('[data-act=go]'); await poll(h.page, () => ['listen', 'rec', 'cant'].includes(window.__state().screen)); ok('W8 Zalo: the notice shows on play=wake, "Chép link" copies the address, and the game still works under it');
  await h.page.click('[data-n=close]'); assert.equal(await h.page.locator('.wk-notice').count(), 0);
  await h.page.goto(gameUrl(h.base, '&film=1')); await h.page.waitForSelector('.wk-notice', { timeout: 10000 }); await h.page.waitForSelector('#hw-rec', { state: 'visible' });
  ok('the same notice shows on the film screen and never blocks it (Bắt đầu quay is still there)');
  const pu = await newPage(vb, base, makeSv()); await open(pu); assert.equal(await pu.page.locator('.wk-notice').count(), 0); ok('a normal browser sees no notice'); await pu.context.close();
  await clean(h, 'zalo'); await h.context.close();
}

// B2: double taps never lock the child out and never pass two steps
async function doubletap(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  const dbl = sel => h.page.evaluate(s => { const b = document.querySelector(s); b.click(); b.click(); }, sel);
  // round 1 -> 2 by the normal way; then two fast taps on the mic
  await drive(h, { stop: ['ready'] });
  let s = await st(h.page); assert.equal(s.round, 2);
  await dbl('[data-act=mic]');
  await poll(h.page, () => window.__state().screen === 'rec', null, 20000);
  s = await st(h.page); assert.equal(s.micIssue, null, 'two taps on the mic: never a mic problem');
  assert.equal(await gum(h), 1);
  ok('B2 double tap on the mic: one take starts, no "busy" lock-out, micIssue stays null');
  await poll(h.page, () => window.__state().screen === 'compare', null, 30000);
  await poll(h.page, () => window.__state().playing === null || window.__state().playing === 'me', null, 20000);
  const before = await st(h.page);
  await dbl('[data-act=same]'); await sleep(900);
  const after = await st(h.page);
  const step = x => (x.round - 1) * 100 + x.ui + x.panel * 1000;
  assert.equal(step(after) - step(before), 1, 'two taps on "Giống rồi" pass exactly one step: ' + JSON.stringify([before.round, before.ui, after.round, after.ui]));
  ok('B2 double tap on "Giống rồi →": exactly one step');
  // skip: the skip screen with a denied mic
  const sv2 = makeSv(), d = await newPage(vb, base, sv2, { mode: 'denied' });
  await open(d); await d.page.click('[data-act=go]'); await poll(d.page, () => window.__state().screen === 'cant', null, 20000);
  const dd = sel => d.page.evaluate(x => { const b = document.querySelector(x); b.click(); b.click(); }, sel);
  await dd('[data-act=skip]'); await sleep(900);
  const sk = await st(d.page); assert.equal(sk.awake.length, 1, 'two taps on skip wake exactly one picture');
  assert.equal(sv2.plays.length <= 1, true, 'and save once');
  await poll(d.page, () => window.__state().screen === 'awake'); await dd('[data-act=nextpic]'); await sleep(600);
  const nx = await st(d.page); assert.equal(nx.panel, PANELS[1], 'two taps on "Đánh thức tranh N" go to the next picture once');
  ok('B2 double tap on skip and on "Đánh thức tranh N": one step each');
  await clean(h, 'doubletap'); await clean(d, 'doubletap denied'); await h.context.close(); await d.context.close();
}

// B3: page hidden while the book speaks in round 1
async function hidden(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await poll(h.page, () => window.__state().screen === 'listen', null, 20000);
  const vis = hide => h.page.evaluate(x => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => x }); document.dispatchEvent(new Event('visibilitychange')); }, hide);
  await vis(true); await sleep(400);
  assert.equal((await st(h.page)).screen, 'listen'); assert.equal((await st(h.page)).playing, null);
  await sleep(1800);
  assert.equal((await st(h.page)).screen, 'listen', 'the mic is not opened while the page is hidden');
  assert.equal(await gum(h), 1, 'only the permission getUserMedia, no take while hidden');
  await vis(false);
  await poll(h.page, () => window.__state().playing === 'book', null, 10000);
  ok('B3 hidden then back on "listen": the book starts again');
  await poll(h.page, () => window.__state().screen === 'rec', null, 30000);
  ok('B3 ...and then the mic opens by itself');
  await h.page.click('[data-act=stoptake]'); await poll(h.page, () => ['compare', 'cant'].includes(window.__state().screen), null, 15000);
  // the mic tap on the listen screen
  const sv2 = makeSv(), g = await newPage(vb, base, sv2);
  await open(g); await g.page.click('[data-act=go]'); await poll(g.page, () => window.__state().screen === 'listen' && window.__state().playing === 'book', null, 20000);
  await g.page.click('.wk-micr'); await poll(g.page, () => window.__state().screen === 'rec', null, 15000);
  ok('B3 tapping the mic on "listen" stops the book and starts the take');
  // the watchdog: the audio never ends (onended swallowed)
  const sv3 = makeSv(), w = await newPage(vb, base, sv3);
  await w.context.addInitScript(() => { const P = window.AudioBufferSourceNode && window.AudioBufferSourceNode.prototype; if (P) Object.defineProperty(P, 'onended', { set() {}, get() { return null; }, configurable: true }); });
  await open(w); await w.page.click('[data-act=go]'); await poll(w.page, () => window.__state().screen === 'listen', null, 20000);
  const t0 = Date.now(); await poll(w.page, () => window.__state().screen === 'rec', null, 60000);
  ok(`B3 watchdog: the audio never ended, the step moved on by itself after ${Math.round((Date.now() - t0) / 1000)} s`);
  await clean(h, 'hidden'); await h.context.close(); await g.context.close(); await w.context.close();
}

// ---------- screenshots ----------
async function shotRun(vb, base, size, all) {
  const w = size.width, sv = makeSv(), h = await newPage(vb, base, sv, { size });
  await open(h); if (all) await shot(h, `s1-${w}-built`);
  const got = {};
  const hooks = {
    ready: async s => { if (s.round === 2 && !got.r2) { got.r2 = 1; await sleep(500); if (all) await shot(h, `s4-${w}-built`); } if (s.round === 3 && !got.r3) { got.r3 = 1; await sleep(500); await shot(h, `s5-${w}-built`); await h.page.click('[data-act=hint]'); await sleep(300); await shot(h, `s5hint-${w}-built`); await h.page.click('[data-act=hint]'); } return false; },
    compare: async () => { if (!got.cmp) { got.cmp = 1; await poll(h.page, () => window.__state().playing === 'me', null, 20000).catch(() => {}); if (all) await shot(h, `s3-${w}-built`); } return false; },
    awake: async () => { if (!got.aw) { got.aw = 1; await sleep(400); if (all) await shot(h, `s6-${w}-built`); } return false; },
  };
  await h.page.click('[data-act=go]');
  poll(h.page, () => window.__state().screen === 'rec', null, 60000).then(async () => { await sleep(900); await shot(h, `s2-${w}-built`); }).catch(() => {});
  await drive(h, { hooks });
  if (all) await shot(h, `s7-${w}-built`);
  await Promise.all([h.page.waitForNavigation(), h.page.click('[data-act=film]')]);
  await h.page.waitForSelector('#wk-film .wk-pn', { timeout: 20000 }); await sleep(600);
  if (all) await shot(h, `s8pre-${w}-built`);
  await h.page.click('#hw-rec'); await poll(h.page, () => document.getElementById('hw-rec').dataset.recording === 'true', null, 20000); await sleep(600);
  await shot(h, `s8-${w}-built`);
  await h.page.click('#hw-rec'); await clean(h, 'shots ' + w); await h.context.close();
}

// ---------- main ----------
if (!fs.existsSync(path.join(DIST, 'read2lead/homework/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const { srv, base } = await serveDist();
const vb = await launch(VOICE), sb = await launch(QUIET);
const all = {
  full, resume,
  denied: (b, u) => skipPath(b, u, 'denied', /Micro đang bị chặn\. Con nhờ ba mẹ bật micro nhé\./, 'denied'),
  nomic: (b, u) => skipPath(b, u, 'nomic', /Máy này chưa nghe được giọng con/, 'nomic'),
  norecorder: (b, u) => skipPath(b, u, '', /Micro chưa mở được trên máy này/, 'norecorder', { block: true }),
  silent: (_, u) => silent(sb, u), savefail, off, zalo, doubletap, hidden,
};
try {
  if (shotsDir) {
    await Promise.all([[390, 844, true], [360, 740, false], [768, 1024, false], [1024, 768, false]].map(([width, height, a]) => shotRun(vb, base, { width, height }, a)));
    const sv = makeSv(), h = await newPage(sb, base, sv); await open(h); await h.page.click('[data-act=go]'); await poll(h.page, () => window.__state().screen === 'cant', null, 40000); await shot(h, 's9-390-built'); await h.context.close();
    console.log('Screenshots in ' + shotsDir);
  } else {
    for (const name of wanted.length ? wanted : Object.keys(all)) { console.log('--- ' + name); await all[name](vb, base); }
    console.log(`\nWake e2e: ${checks} checks passed (NP=${NP}, real Birds pack, real CSP + Permissions-Policy headers)`);
  }
} catch (e) {
  console.error('FAIL', e); process.exitCode = 1;
} finally {
  await vb.close(); await sb.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
}
