#!/usr/bin/env node
// R2L-OSAD-WAKE lane U + R2L-OSAD-SAY-SCORE (C1): "Wake the Story" in REAL Chrome, every API stubbed by route interception.
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/wake-e2e.mjs [scenario ...] [--shots <dir>]
// Scenarios (default: all): full resume denied nomic norecorder silent savefail off zalo doubletap hidden
//   score lowgoon lowclosed s503 s429 s400 badjson hang abort offline late earned awakestrip hwrec hwsize
// - The page is served WITH the site's real CSP and Permissions-Policy (the worker's strings, script hashes computed per page), because
//   header-free local runs missed the block that killed every game in a live class on 2026-12-10. Any securitypolicyviolation fails a run.
// - The fake child's voice = the first seconds of the real Birds a100.mp3 (read at run time from ~/work/onestory-data, never committed),
//   as a WAV through Chrome's fake microphone; "silent" runs use a silent WAV.
// - The scorer (POST /api/read2lead-homework-say) is stubbed by ONE helper, sayBody(), whose answers come from the REAL server function
//   scoreSay (imported, made-up transcripts); only the broken-answer scenarios use hand-made bodies. Each scenario scripts what it
//   answers (sv.say). Only that endpoint ever receives audio.
// - --shots <dir>: save k1..k7 at 390 and k2, k4, k5, k6 at 360 and 768 into <dir> (nothing else runs).
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPictures, vanish, hintText } from '../../src/lib/osad-games/wake.mjs';
import { scoreSay, properWordsOf } from '../../functions/lib/read2lead/homework-say.mjs';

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
const PICS = buildPictures(pack.sentences);
const PANELS = [...new Set(pack.sentences.map(s => s.si))].sort((a, b) => a - b);
const NP = PANELS.length;
// the fake voice: 4 s of the real narration then 1.6 s of quiet, looping (the quiet lets the 1.2 s silence rule end a take)
const VOICE = path.join(tmp, 'voice.wav'), QUIET = path.join(tmp, 'quiet.wav');
ff('-i', path.join(APPLY, 'a100.mp3'), '-t', '4', '-ar', '16000', '-ac', '1', '-af', 'apad=whole_dur=5.6', VOICE);
ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '6', QUIET);
ff('-f', 'lavfi', '-i', 'color=c=0x4a90e2:s=320x180:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', path.join(tmp, 'story.mp4'));
const VIDEO = fs.readFileSync(path.join(tmp, 'story.mp4'));

// ---------- the scorer stub: ONE helper, the exact shapes of spec 3.1 ----------
// mode: 'pass' (every word green, 3 stars) | 'weak' (the last word yellow, 2 stars) | 'low' (first word green, the rest unheard, 1 star)
//       | 'zero' (nothing right, 1 star). Round 3 answers with keys. Never carries a transcript.
const STOPW = new Set('a an the and or but to of in on at is are was were do does did has have had i he she it we they you my his her your our their this that not with for from so as be'.split(' '));
// The answers are made by the REAL scorer of the server (functions/lib/read2lead/homework-say.mjs, imported only): a made-up transcript
// of what a child might say is scored against the story's real sentence, and the endpoint adds `ok:true` (as the real one does).
const PROPER = properWordsOf(pack.sentences);
const bare = w => w.replace(/[^A-Za-z'’-]/g, '');
function transcriptFor(f, mode) {
  const pic = (f.pics || PICS)[Number(f.panel)];
  const toks = (Number(f.round) === 3 ? pic.units.map(u => u.text).join(' ') : pic.units[Number(f.unit)].text).split(/\s+/).map(bare).filter(Boolean);
  const content = Number(f.round) === 3 ? toks.filter(w => !STOPW.has(w.toLowerCase()) && w.length >= 2) : toks;
  if (mode === 'pass') return content.join(' ');
  if (mode === 'weak') {
    if (Number(f.round) === 3) return content.slice(0, -1).join(' '); // one content word left out
    // the last word said badly: the real scorer decides what is "close" (yellow), so try a few mispronunciations until it says so
    const last = content[content.length - 1], head = content.slice(0, -1).join(' ');
    const units = pic.units;
    for (const bad of [last.slice(0, -1) + 'k', 'm' + last.slice(1), last.slice(0, 2) + 'x', last.slice(0, 1) + 'ox', last + 'gets']) {
      const r = scoreSay({ round: 2, units, unit: Number(f.unit), transcript: `${head} ${bad}`, properWords: PROPER });
      if (r.words[r.words.length - 1].s === 'near') return `${head} ${bad}`;
    }
    return `${head} ${last.slice(0, 1)}ox`;
  }
  if (mode === 'low') return Number(f.round) === 3 ? '' : content.slice(0, 1).join(' ');
  return ''; // 'zero': nothing heard
}
function sayBody(f, mode = 'pass') {
  const pic = (f.pics || PICS)[Number(f.panel)];
  return { ok: true, ...scoreSay({ round: Number(f.round), units: pic.units, unit: Number(f.unit), transcript: transcriptFor(f, mode), properWords: PROPER }) };
}
const parseForm = buf => {
  const t = buf.toString('latin1'), f = {};
  for (const k of ['code', 'task_id', 'panel', 'round', 'unit']) { const m = new RegExp('name="' + k + '"\\r\\n\\r\\n([^\\r]*)\\r\\n').exec(t); f[k] = m ? m[1] : undefined; }
  f.wav = /name="audio"[\s\S]*RIFF[\s\S]*WAVE/.test(t); f.bytes = buf.length; f.multipart = /multipart\/form-data/.test(''); // content-type is read from the headers by the caller
  return f;
};

// ---------- a tiny model of the server (spec 4.2 / 4.3, shapes of claude-bg/mark-osad-wake b5b333e) ----------
function makeSv(o = {}) {
  const sv = { diamonds: 355, week: ['2026-12-14', '2026-12-20'], open: o.open !== false, failPlay: 0, plays: [], submits: [], says: [], say: o.say || ((n, f) => ({ body: sayBody(f, 'pass') })) };
  sv.failPlay = o.failPlay || 0;
  sv.wake = o.wake === null ? null : { awake: [], voiced: [], plays: 0, paid: 0, tries: { said: 0, low: 0, off: 0 }, ...(o.wake || {}) };
  return sv;
}
const cover = (list, panels) => panels.every(p => list.includes(p));
function storyView(sv) {
  const done = { best: 3, plays: 1, paid: 10, state: 'passed' };
  const stations = { pic: done, boss: done, fix_mem: done, say: { best: 0, plays: 0, paid: 0, state: 'open' } };
  const v = { task_id: TASK, story_key: pack.key, title: pack.title, mode: 'retell', week_start: sv.week[0], due_date: sv.week[1], open: sv.open, stations, bonus: {}, video: { status: 'todo' }, done: 3, pack: { ready: true, audio: true } };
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
  for (const k of ['said', 'low', 'off']) if (Number.isInteger(b[k]) && b[k] >= 0 && b[k] <= 60) w.tries[k] += b[k];
  if (!w.awake.includes(b.panel)) w.awake.push(b.panel);
  if (b.voiced && !w.voiced.includes(b.panel)) w.voiced.push(b.panel);
  let awarded = 0;
  if (sv.open && w.paid === 0 && cover(w.voiced, PANELS)) { awarded = 10; w.paid = 10; sv.diamonds += 10; }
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
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname, q = u.searchParams, method = route.request().method();
    const weekBody = () => ({ ok: true, week_start: sv.week[0], due_date: sv.week[1], stories: [storyView(sv)], owed: [], owed_total: 0, listens: { count: 12, goal: 20 }, latest_mark: null });
    if (p === '/api/read2lead-progress') return json(route, { ok: true, progress: { student_name: 'Minh', homework_week: weekBody(), current_pack: null }, read2lead_state: { diamonds: sv.diamonds, streak_days: 3 }, original_pack_retired: false });
    if (p === '/api/read2lead-homework-week') { const body = weekBody(); if (q.get('task')) body.focus = storyView(sv); return json(route, body); }
    if (p === '/api/read2lead-homework-pack') return json(route, { ok: true, story_key: pack.key, title: pack.title, sentences: sv.sentences || pack.sentences, extra: pack.extra });
    if (p === '/api/read2lead-homework-asset') {
      const name = q.get('name');
      return route.fulfill({ status: 200, contentType: name === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body: name === 'a100.mp3' ? ASSETS.a100 : name === 'a85.mp3' ? ASSETS.a85 : ASSETS.pic });
    }
    if (p === '/api/read2lead-homework-say' && method === 'POST') {
      const f = parseForm(route.request().postDataBuffer() || Buffer.alloc(0));
      f.ct = route.request().headers()['content-type'] || ''; f.at = Date.now(); f.pics = sv.pics;
      sv.says.push(f);
      const out = await sv.say(sv.says.length, f);
      if (out.hang) return new Promise(() => {});
      if (out.delay) await sleep(out.delay);
      if (out.abort) return route.abort('failed').catch(() => {});
      if (out.raw !== undefined) return route.fulfill({ status: out.status || 200, contentType: 'application/json', body: out.raw }).catch(() => {});
      return json(route, out.body, out.status || 200);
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
  context.on('request', r => { if (r.method() !== 'GET') { const b = r.postDataBuffer(); reqs.push({ url: new URL(r.url()).pathname, ct: r.headers()['content-type'] || '', len: b ? b.length : 0, riff: b ? b.subarray(0, 4).toString() === 'RIFF' : false, wavInside: b ? b.includes(Buffer.from('WAVEfmt')) : false, body: b && b.length < 2000 ? b.toString('utf8') : '' }); } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource|status of 5|status of 4|net::ERR/.test(m.text())) errors.push(m.text()); });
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
    const key = [s.screen, s.round, s.panel, s.ui, s.fails, s.lows, s.result, h.sv.says.length].join(':');
    if (key === lastKey && Date.now() - lastAt < 4000) { await sleep(120); continue; }
    if (['listen', 'rec', 'think'].includes(s.screen)) { await sleep(120); continue; }
    lastKey = key; lastAt = Date.now();
    if (hooks[s.screen] && await hooks[s.screen](s)) continue;
    stats[s.screen] = (stats[s.screen] || 0) + 1;
    const click = sel => h.page.click(sel, { timeout: 5000 }).catch(() => {});
    if (s.screen === 'start') await click('[data-act=go]');
    else if (s.screen === 'ready') await click('[data-act=mic]');
    else if (s.screen === 'result') await click(await h.page.locator('[data-act=next]').count() ? '[data-act=next]' : await h.page.locator('[data-act=goon]').count() ? '[data-act=goon]' : '[data-act=again]');
    else if (s.screen === 'cant') await click(onCant === 'skip' && s.skipVisible ? '[data-act=skip]' : '[data-act=retry]');
    else if (s.screen === 'awake') await click('[data-act=nextpic], [data-act=toall]');
    await sleep(150);
  }
}
const open = async (h, extra = '&play=wake') => { await h.page.goto(gameUrl(h.base, extra)); await poll(h.page, () => (window.__state && window.__state().screen === 'start') || document.querySelector('#hw-unavailable:not([hidden])'), null, 30000); };
const posts = h => h.reqs.filter(r => r.url === '/api/read2lead-homework-play');
const SAY = '/api/read2lead-homework-say';
// before "Nộp bài": the play events are tiny JSON; the ONLY request that carries audio is the scorer's, one per take that was sent
function assertNothingUploaded(h, what) {
  const bad = h.reqs.filter(r => ![SAY, '/api/read2lead-homework-play', '/api/read2lead-homework-submit'].includes(r.url));
  assert.deepEqual(bad, [], what + ': only play events and the scorer are ever posted');
  for (const r of posts(h)) { assert.match(r.ct, /^application\/json/); assert.ok(r.len < 400 && !r.riff, what + ': a play event is a tiny JSON, no audio (' + r.len + ' bytes)'); }
  const says = h.reqs.filter(r => r.url === SAY);
  assert.equal(says.length, h.sv.says.length, what + ': every scorer call is one request');
  for (const r of says) { assert.match(r.ct, /^multipart\/form-data/); assert.ok(r.wavInside, what + ': the scorer gets a WAV'); }
  assert.equal(h.reqs.filter(r => r.url !== SAY && (/audio|octet|video/.test(r.ct) || r.riff)).length, 0, what + ': no other request carries audio');
}
const say = h => h.sv.says;
const click = (h, sel) => h.page.click(sel, { timeout: 8000 });
const waitScreen = (h, name, t = 40000) => poll(h.page, n => window.__state().screen === n, name, t);
const text = (h, sel) => h.page.locator(sel).innerText();
// the first tap that reaches a take: round 1 speaks the book, then the mic opens by itself; rounds 2 and 3 wait for the mic tap
async function toResult(h, { t = 60000 } = {}) {
  for (const end = Date.now() + t; Date.now() < end;) {
    const s = await st(h.page);
    if (s.screen === 'result') return s;
    if (s.screen === 'ready') await h.page.click('[data-act=mic]').catch(() => {});
    await sleep(150);
  }
  throw new Error('no result screen: ' + JSON.stringify(await st(h.page)));
}
const btns = h => h.page.evaluate(() => [...document.querySelectorAll('.wk-screen [data-act]')].map(b => ({ act: b.dataset.act, label: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width), cls: b.className })));
// resume where only the first picture is left: its steps are the ones the scenario plays
const lastOne = (o = {}) => makeSv({ wake: { awake: PANELS.slice(1), voiced: PANELS.slice(1), plays: NP - 1 }, ...o });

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
  const stats = {}; let r3 = false, first = false;
  const t0 = Date.now();
  await drive(h, { stats, hooks: { result: async s => {
    if (!first) { first = true; assert.equal(await h.page.locator('[data-act=pbook]').isVisible(), true); assert.equal(await h.page.locator('[data-act=pme]').isVisible(), true); assert.equal((await st(h.page)).playing, null, 'nothing plays by itself on the result screen'); }
    if (s.round === 3 && !r3) { r3 = true; assert.match(await text(h, '.wk-ask'), /Con đã kể được/); assert.ok(await h.page.locator('.wk-keys span').count() >= 1); assert.match(await text(h, '.wk-res'), /Giỏi! \d+\/\d+ từ/); }
    return false; } } });
  assert.ok(first && r3, 'a result screen in rounds 1-2 and one in round 3 (chips) were seen');
  const s = await st(h.page);
  assert.equal(s.awake.length, NP); assert.equal(s.voiced.length, NP); assert.equal(s.awarded, 10);
  assert.match(await h.page.locator('.wk-gem').innerText(), /\+10 kim cương!/);
  assert.equal(await gum(h), 1, 'ONE getUserMedia for the whole visit');
  const wakes = posts(h).map(r => JSON.parse(r.body)).filter(b => b.event === 'wake');
  assert.deepEqual(wakes.map(b => b.panel), PANELS); assert.ok(wakes.every(b => b.voiced === true && b.secs >= 1));
  assert.ok(wakes.every(b => b.said >= 3 && b.low === 0 && b.off === 0), 'each wake event carries said/low/off: ' + JSON.stringify(wakes[0]));
  assert.equal(sv.wake.tries.said, say(h).length, 'said = the steps that ended with a score');
  ok(`W6 full run: all ${NP} pictures woke by themselves, ${wakes.length} saves with voiced:true and said/low/off, s7 shows "+10 kim cương!" from the server (${Math.round((Date.now() - t0) / 1000)} s, ${stats.cant || 0} retried take(s), ${say(h).length} scored takes)`);
  assert.equal(await gum(h), 1); ok('W7: exactly one getUserMedia call for the whole visit');
  assertNothingUploaded(h, 'wake game'); ok('W9: only /api/read2lead-homework-say received audio (one WAV per take); play events are tiny JSON');
  assert.equal(sv.wake.paid, 10);
  assert.equal(await h.page.locator('.wk-end').count(), 0, 'everything voiced: no "Còn tranh" card');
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
  assert.match(await text(h, '.wk-end'), /Còn 5 tranh nữa![\s\S]*Con nói lại các tranh này cho rõ là nhận 10 kim cương\.[\s\S]*Nói lại tranh 1/);
  assert.ok(await h.page.locator('[data-act=film]').isVisible()); assert.equal(sv.wake.paid, 0); assert.ok(posts(h).every(r => JSON.parse(r.body).voiced === false));
  assert.ok(posts(h).every(r => !('said' in JSON.parse(r.body))), 'a microphone skip sends no said/low/off');
  assert.equal(say(h).length, 0, 'nothing was scored');
  ok(`W8 ${label}: s9 with its Vietnamese text and the skip button at once; every picture skipped to the end with no diamonds, the "Còn 5 tranh nữa!" card and "Quay video" working`);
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
  assert.match(await text(h, '.wk-end'), new RegExp(`Còn tranh ${PANELS[NP - 1] + 1} thôi!`));
  assert.equal(await gum(h), 1); assert.equal(say(h).length, 0, 'a take the phone did not hear is never sent');
  ok('W8 silent takes: s9 after each, skip button after two, skipping every step lands on the end card "Còn tranh 5 thôi!" with no diamonds; nothing was sent to the scorer');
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

// B2: double taps never lock the child out, never send two recordings and never pass two steps
async function doubletap(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  const dbl = sel => h.page.evaluate(s => { const b = document.querySelector(s); b.click(); b.click(); }, sel);
  // round 1 -> 2 by the normal way; then two fast taps on the mic
  await drive(h, { stop: ['ready'] });
  let s = await st(h.page); assert.equal(s.round, 2);
  const before0 = say(h).length;
  await dbl('[data-act=mic]');
  await poll(h.page, () => window.__state().screen === 'rec', null, 20000);
  // spec 9.9: homework follows 9.8 on listen/ready/rec: round 2 recording keeps the holes and says the round-2 ask line (the full B10 check is the scenario `hwrec`)
  const hwRec = await h.page.evaluate(() => ({ holes: document.querySelectorAll('#wk .wk-hole').length, t: document.getElementById('wk').innerText }));
  assert.ok(hwRec.holes > 0, 'homework rec screen, round 2: the holes stay'); assert.ok(hwRec.t.includes('Con nói cả câu nhé, cả chữ bị mất nữa!') && !hwRec.t.includes('Đến lượt con! Nói giống sách nhé.'), 'homework rec screen, round 2 ask line: ' + hwRec.t.slice(0, 120));
  s = await st(h.page); assert.equal(s.micIssue, null, 'two taps on the mic: never a mic problem');
  assert.equal(await gum(h), 1);
  ok('B2 double tap on the mic: one take starts, no "busy" lock-out, micIssue stays null');
  await poll(h.page, () => window.__state().screen === 'result', null, 30000);
  assert.equal(say(h).length - before0, 1, 'two taps on the mic send ONE recording');
  ok('B2 one take = one request to the scorer, even after a double tap on the mic');
  const before = await st(h.page);
  await dbl('[data-act=next]'); await sleep(900);
  const after = await st(h.page);
  const step = x => (x.round - 1) * 100 + x.ui + x.panel * 1000;
  assert.equal(step(after) - step(before), 1, 'two taps on "Tiếp →" pass exactly one step: ' + JSON.stringify([before.round, before.ui, after.round, after.ui]));
  assert.equal(after.stats.said, before.stats.said + 1, 'and count once');
  ok('B2 double tap on "Tiếp →": exactly one step, counted once');
  // Đi tiếp: two taps = one step
  const sv3 = lastOne({ say: (n, f) => ({ body: sayBody(f, Number(f.round) === 1 && Number(f.unit) === 0 ? 'low' : 'pass') }) }), g = await newPage(vb, base, sv3);
  await open(g); await g.page.click('[data-act=go]');
  for (let i = 0; i < 3; i++) { await toResult(g); if (i < 2) await g.page.click('[data-act=again]'); await sleep(300); }
  await poll(g.page, () => window.__state().goOnVisible === true, null, 5000);
  const b4 = await st(g.page);
  await g.page.evaluate(() => { const b = document.querySelector('[data-act=goon]'); b.click(); b.click(); }); await sleep(900);
  const af = await st(g.page);
  assert.equal((af.round - 1) * 100 + af.ui - ((b4.round - 1) * 100 + b4.ui), 1, 'two taps on "Đi tiếp" pass exactly one step');
  ok('B2 double tap on "Đi tiếp →": exactly one step');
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
  await clean(h, 'doubletap'); await clean(d, 'doubletap denied'); await clean(g, 'doubletap goon'); await h.context.close(); await d.context.close(); await g.context.close();
}

// B3: page hidden while the book speaks in round 1
async function hidden(vb, base) {
  const sv = makeSv({ say: (n, f) => ({ delay: n === 1 ? 3500 : 0, body: sayBody(f, 'pass') }) }), h = await newPage(vb, base, sv);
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
  // the take ends by itself (the voice, then 1.2 s of quiet); an early tap would be "nothing heard"
  // the answer arrives while the page is hidden: the result still shows, nothing plays
  await poll(h.page, () => ['think', 'result', 'cant'].includes(window.__state().screen), null, 15000);
  assert.equal((await st(h.page)).screen, 'think', 'the answer is awaited on the think screen: ' + JSON.stringify(await st(h.page))); await vis(true);
  await poll(h.page, () => window.__state().screen === 'result', null, 15000);
  assert.equal((await st(h.page)).playing, null); await vis(false);
  ok('B3 an answer that comes while the page is hidden still shows its result and plays nothing');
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

// ---------- the scorer: C1 ----------

// k1 -> k2 / k3 and what each button does; the texts of 4.2 as they appear on the real page
async function score(vb, base) {
  const sv = lastOne({ say: (n, f) => ({ delay: n === 1 ? 1200 : 0, body: sayBody(f, n === 1 ? 'weak' : n === 2 ? 'pass' : n === 3 ? 'low' : n === 4 ? 'zero' : 'pass') }) }), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await waitScreen(h, 'think');
  assert.match(await text(h, '.wk-lis'), /Minny đang nghe…[\s\S]*Con chờ một chút nhé\./);
  assert.equal(await h.page.locator('.wk-screen [data-act]').evaluateAll(l => l.filter(b => ['again', 'next', 'goon'].includes(b.dataset.act)).length), 0, 'k1 has no result buttons yet');
  ok('k1: "Minny đang nghe…" / "Con chờ một chút nhé." while the scorer works');
  let s = await toResult(h);
  // k2: pass, one yellow word, 2 stars
  assert.match(await text(h, '.wk-res'), /Giỏi! (\d+)\/(\d+) từ[\s\S]*Nghe lại chữ “[A-Za-z'’-]+” rồi thử lần nữa nhé\./);
  assert.equal(await h.page.locator('.wk-w.near').count(), 1); assert.ok(await h.page.locator('.wk-w.ok').count() >= 1);
  assert.match(await text(h, '.wk-leg'), /Xanh = con nói rõ · Vàng = gần đúng/);
  assert.equal(await h.page.locator('.wk-w .wk-sr').count(), await h.page.locator('.wk-w').count(), 'every word has a screen-reader text');
  assert.match(await h.page.locator('.wk-w.near .wk-sr').innerText(), /gần đúng/);
  assert.equal(await h.page.locator('.wk-stars path[fill="#FFC83D"]').count(), 2);
  let b = await btns(h); assert.deepEqual(b.filter(x => ['again', 'next', 'goon'].includes(x.act)).map(x => x.label), ['Nói lại', 'Tiếp →']);
  assert.ok(b.every(x => x.h >= 44 && x.w >= 44), 'every target is at least 44px: ' + JSON.stringify(b.map(x => [x.act, x.h, x.w])));
  assert.equal(s.stats.said, 0, 'a take that was only answered is not yet a finished step');
  ok('k2: green + yellow words with legend, 2 stars, the tip with the weak word, "Nói lại" + "Tiếp →", targets >= 44px');
  // Nghe sách / Nghe con toggle and never start by themselves
  assert.equal((await st(h.page)).playing, null);
  await click(h, '[data-act=pbook]'); await poll(h.page, () => window.__state().playing === 'book', null, 5000);
  assert.match(await text(h, '[data-act=pbook]'), /Dừng/); await click(h, '[data-act=pbook]'); await poll(h.page, () => window.__state().playing === null, null, 5000);
  await click(h, '[data-act=pme]'); await poll(h.page, () => window.__state().playing === 'me' || window.__state().playing === null, null, 5000);
  await click(h, '[data-act=pme]').catch(() => {}); await poll(h.page, () => window.__state().playing === null, null, 8000);
  ok('"Nghe sách" and "Nghe con" toggle to stop and never start by themselves');
  // Nói lại after a pass in round 1: the book speaks, then the mic opens, a second take (all green)
  await click(h, '[data-act=again]'); await poll(h.page, () => window.__state().screen === 'listen' || window.__state().screen === 'rec', null, 8000);
  s = await toResult(h);
  assert.match(await text(h, '.wk-res'), /Con nói rất rõ!/); assert.equal(await h.page.locator('.wk-stars path[fill="#FFC83D"]').count(), 3); assert.equal(await h.page.locator('.wk-w.near').count(), 0);
  ok('k2 clean: "Con nói rất rõ!" and 3 stars after "Nói lại"');
  // a low on a NEW step (4.2b: a low after a pass on the same step is a hint, see the `earned` scenario): one button only, the dots
  await click(h, '[data-act=next]'); s = await toResult(h);
  assert.match(await text(h, '.wk-res'), /Gần được rồi![\s\S]*Con nghe sách, rồi nói chậm cả câu nhé\./);
  b = (await btns(h)).filter(x => ['again', 'next', 'goon'].includes(x.act)); assert.deepEqual(b.map(x => x.label), ['Nói lại']); assert.match(b[0].cls, /wk-btn--sun/);
  assert.equal(await h.page.locator('.wk-tries span:not(.o)').count(), 1); assert.equal(await h.page.locator('.wk-stars path[fill="#FFC83D"]').count(), 1); assert.equal(s.lows, 1);
  ok('k3: low = "Gần được rồi!", one yellow button "Nói lại", one try dot, 1 star, no sound');
  // zero words right
  await click(h, '[data-act=again]'); s = await toResult(h);
  assert.match(await text(h, '.wk-res'), /Mình thử lại nhé!/); assert.equal(s.lows, 2); assert.equal(s.goOnVisible, false);
  ok('low with nothing right = "Mình thử lại nhé!", still only "Nói lại" on the 2nd try');
  assertNothingUploaded(h, 'score'); await clean(h, 'score'); await h.context.close();
}

// 3 lows -> Đi tiếp -> the picture wakes not voiced, no 💎 -> end card -> redo -> +10 (once)
async function lowgoon(vb, base, { closed = false } = {}) {
  const sv = lastOne({ open: !closed, say: (n, f) => ({ body: sayBody(f, !sv.redo && Number(f.round) === 1 && Number(f.unit) === 0 ? 'low' : 'pass') }) });
  const h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  for (let i = 1; i <= 3; i++) {
    const s = await toResult(h); assert.equal(s.lows, i); assert.equal(s.goOnVisible, i === 3);
    if (i < 3) { assert.equal(await h.page.locator('[data-act=goon]').count(), 0); await click(h, '[data-act=again]'); }
  }
  assert.match(await text(h, '.wk-res'), /Con cố gắng lắm!/);
  const line = await text(h, '.wk-res');
  if (closed) { assert.match(line, /Câu này khó\. Con đi tiếp nhé\./); assert.ok(!/💎/.test(line), 'week closed: 💎 is NOT promised'); }
  else assert.match(line, /Câu này khó\. Con đi tiếp, lát nữa quay lại để nhận 💎 nhé\./);
  const b = (await btns(h)).filter(x => ['again', 'next', 'goon'].includes(x.act)); assert.deepEqual(b.map(x => x.label), ['Nói lại', 'Đi tiếp →']); assert.match(b[1].cls, /wk-btn--sun/);
  assert.equal(await h.page.locator('.wk-tries span:not(.o)').count(), 3);
  await shot(h, 'k4-3rd-low');
  ok(`3rd low: "Con cố gắng lắm!", "Nói lại" + "Đi tiếp →", 3 dots, ${closed ? 'NO 💎 promise (week closed)' : 'the 💎 line (week open, nothing paid)'}`);
  await click(h, '[data-act=goon]');
  const done = await drive(h);
  assert.equal(done.awake.length, NP); assert.equal(done.awarded, 0, 'Đi tiếp = no 💎'); assert.deepEqual(done.voiced, PANELS.slice(1), 'the picture woke but is not voiced');
  const w = posts(h).map(r => JSON.parse(r.body)).filter(x => x.event === 'wake').pop();
  assert.equal(w.voiced, false); assert.equal(w.low, 1); assert.ok(w.said >= 3 && w.off === 0, 'the event carries the counts: ' + JSON.stringify(w));
  assert.equal(await h.page.locator('.wk-gem').count(), 0);
  // k6: the sand card replaces "Con thuộc truyện rồi đó!", the film button is white
  const first = PANELS[0] + 1, card = await text(h, '.wk-end');
  if (closed) { assert.match(card, new RegExp(`Còn tranh ${first} thôi!\\s*Con nói lại tranh ${first} cho rõ hơn nhé\\.\\s*Nói lại tranh ${first}\\s*$`)); assert.ok(!/💎|kim cương/.test(card), 'week closed: the end card does not promise 💎'); }
  else assert.match(card, new RegExp(`Còn tranh ${first} thôi!\\s*Con nói lại tranh ${first} cho rõ là nhận 10 kim cương\\.\\s*Nói lại tranh ${first} · 10💎`));
  assert.equal(await h.page.locator('.wk-done').count(), 0, '"Con thuộc truyện rồi đó!" is gone');
  assert.ok(!/wk-btn--sun/.test(await h.page.locator('[data-act=film]').getAttribute('class')), 'Quay video is no longer the first choice');
  assert.ok(await h.page.locator('.wk-end b').count() > 0);
  await shot(h, 'k6-end');
  ok(`k6: the sand card "Còn tranh ${first} thôi!" ${closed ? 'without 💎' : 'with the 10💎 button'}, Quay video is white, the old red line is gone`);
  // redo -> pass -> +10 once (week open) / nothing (week closed)
  sv.redo = true;
  await click(h, '[data-act=redo]');
  const after = await drive(h);
  assert.deepEqual(after.voiced.sort(), PANELS.slice().sort());
  if (closed) { assert.equal(after.awarded, 0); assert.equal(sv.wake.paid, 0, 'week closed: nothing is paid'); }
  else { assert.equal(after.awarded, 10); assert.equal(sv.wake.paid, 10); assert.equal(sv.diamonds, 365); assert.match(await h.page.locator('.wk-gem').innerText(), /\+10 kim cương!/); }
  assert.equal(await h.page.locator('.wk-end').count(), 0);
  assert.equal(await gum(h), 1);
  ok(closed ? 'redo and pass with the week closed: voiced, no 💎, no card' : 'redo and pass: the picture is voiced and +10 💎 arrives exactly once (355 -> 365)');
  assertNothingUploaded(h, closed ? 'lowclosed' : 'lowgoon'); await clean(h, closed ? 'lowclosed' : 'lowgoon'); await h.context.close();
}

// 4.2b: pass -> optional "Nói lại" -> low = a hint only: no dots, no Đi tiếp, no 💎 line; "Tiếp →" keeps the voice, 💎 paid once
async function earned(vb, base, { size, tag = 'earned' } = {}) {
  const sv = lastOne({ say: (n, f) => ({ body: sayBody(f, n === 1 ? 'pass' : n >= 2 && n <= 4 ? 'low' : 'pass') }) });
  const h = await newPage(vb, base, sv, size ? { size } : {});
  await open(h); await h.page.click('[data-act=go]');
  let s = await toResult(h);
  assert.match(await text(h, '.wk-res'), /Giỏi!/); assert.equal(s.lows, 0);
  await click(h, '[data-act=again]');
  for (let i = 1; i <= 3; i++) {                         // three lows after the pass: never Đi tiếp, never a dot
    s = await toResult(h);
    const t = await text(h, '.wk-res');
    assert.match(t, /(Gần được rồi!|Mình thử lại nhé!)[\s\S]*Con nghe sách, rồi nói chậm cả câu nhé\./);
    assert.ok(!/💎|khó|cố gắng/.test(t), 'no 💎 / "hard" line on an earned step: ' + t);
    assert.equal(await h.page.locator('.wk-tr').count(), 0, 'no try dots'); assert.equal(await h.page.locator('[data-act=goon]').count(), 0, 'no Đi tiếp');
    assert.equal(s.goOnVisible, false); assert.equal(s.lows, 0);
    const b = (await btns(h)).filter(x => ['again', 'next', 'goon'].includes(x.act));
    assert.deepEqual(b.map(x => x.label), ['Nói lại', 'Tiếp →']); assert.match(b[1].cls, /wk-btn--sun/);
    assert.ok(b.every(x => x.h >= 44 && x.w >= 44));
    if (i === 1) await shot(h, tag + '-low');
    if (i < 3) await click(h, '[data-act=again]');
  }
  ok('4.2b: pass, Nói lại, low x3 = "Nói lại" + "Tiếp →", no dots, no Đi tiếp, no 💎 line, 1 star');
  await click(h, '[data-act=next]');
  const done = await drive(h);
  assert.equal(done.awake.length, NP); assert.deepEqual(done.voiced.slice().sort(), PANELS.slice().sort(), 'the picture keeps its voice');
  const w = posts(h).map(r => JSON.parse(r.body)).filter(x => x.event === 'wake').pop();
  assert.equal(w.voiced, true); assert.equal(w.low, 0, 'the earned lows are not counted'); assert.ok(w.said >= 1);
  assert.equal(await h.page.locator('.wk-end').count(), 0, 'no end card');
  assert.equal(done.awarded, 10); assert.equal(sv.wake.paid, 10, '💎 paid once'); assert.equal(sv.diamonds, 365);
  assert.equal(await gum(h), 1);
  ok('4.2b: "Tiếp →" keeps the voice, 10💎 paid once (355 -> 365), no end card');
  assertNothingUploaded(h, tag); await clean(h, tag); await h.context.close();
}

// homework keeps its "Wide awake!" strip exactly as on be5ba9dc: no 80 px floor outside listen/ready/rec (spec 9.9)
const AWAKE_STRIP_360x560 = 69   // measured on be5ba9dc;
async function awakestrip(vb, base) {
  const sv = lastOne({ say: (n, f) => ({ body: sayBody(f, 'pass') }) });
  const h = await newPage(vb, base, sv, { size: { width: 360, height: 560 } });
  await open(h); await h.page.click('[data-act=go]');
  await drive(h, { stop: ['awake'] });
  const hh = await h.page.evaluate(() => [...document.querySelectorAll('#wk .wk-strip .wk-pn')].map(e => Math.round(e.getBoundingClientRect().height)));
  console.log('awake strip tile heights at 360x560: ' + hh.join(','));
  assert.ok(hh.length >= 1 && Math.max(...hh) < 80, 'homework: the "Wide awake!" strip has no 80 px floor (' + hh.join(',') + ')');
  assert.equal(Math.max(...hh), AWAKE_STRIP_360x560, 'homework: the "Wide awake!" strip height equals be5ba9dc');
  await clean(h, 'awakestrip'); await h.context.close();
  ok('homework: the "Wide awake!" strip at 360x560 is ' + Math.max(...hh) + ' px, the value on be5ba9dc (no floor)');
}

// ---- spec 9.9 (B10, B11): homework follows 9.8 on listen/ready/rec ----
const bareWord = w => w.replace(/[^A-Za-z'’-]/g, '');
const hasWord = (hay, w) => new RegExp('(^|[^A-Za-z])' + w + '([^A-Za-z]|$)', 'i').test(hay);
const hiddenOf = t => vanish(t).filter(k => k.hidden).map(k => bareWord(k.w)).filter(Boolean);
const OBSERVE = () => {
  window.__rows = []; let last = '';
  const wk = document.getElementById('wk');
  new MutationObserver(() => {
    const sc = wk.querySelector('.wk-screen'), scr = sc ? sc.dataset.screen : '';
    const k = scr + ':' + (wk.querySelector('.wk-hint') ? 1 : 0) + ':' + (sc ? getComputedStyle(sc).getPropertyValue('--wk-sen-fz') : '');
    if (k === last) return; last = k; if (!['listen', 'ready', 'rec'].includes(scr)) return;
    const ring = (wk.querySelector('.wk-micr, button.wk-mic') || { getBoundingClientRect: () => ({ top: -1, bottom: 1e9 }) }).getBoundingClientRect(), sen = wk.querySelector('.wk-sen');
    window.__rows.push({ scr, round: window.__state().round, panel: window.__state().panel, hint: !!wk.querySelector('.wk-hint'), text: wk.innerText, content: wk.textContent,
      aria: [...wk.querySelectorAll('[aria-label],[title],[alt]')].map(e => [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt')].filter(Boolean).join(' ')).join(' | '),
      holes: wk.querySelectorAll('.wk-hole').length, sen: !!sen, top: ring.top, bottom: ring.bottom, vh: innerHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      over: sc ? Math.round(sc.getBoundingClientRect().height - innerHeight) : 0, lab: (wk.querySelector('.wk-mlab') || { getBoundingClientRect: () => ({ bottom: 0 }) }).getBoundingClientRect().bottom,
      fz: sen ? parseFloat(getComputedStyle(sen).fontSize) : null, strip: (wk.querySelector('.wk-strip') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height });
  }).observe(wk, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
};
// B10: every recording screen of the whole story, hint closed on even pictures and opened on odd ones
async function hwrec(vb, base) {
  const sv = makeSv(), h = await newPage(vb, base, sv);
  await open(h); await h.page.evaluate(OBSERVE); await h.page.click('[data-act=go]');
  const opened = new Set();
  await drive(h, { stop: ['all'], hooks: { ready: async s => { if (s.round === 3 && s.panel % 2 === 1 && !opened.has(s.panel)) { opened.add(s.panel); await h.page.click('[data-act=hint]'); return true; } return false; } } });
  const rows = await h.page.evaluate(() => window.__rows);
  const recs = rows.filter(x => x.scr === 'rec');
  let n2 = 0, n3 = 0, nh = 0;
  for (const x of recs) {
    const pic = PICS[x.panel], hintTxt = x.hint ? hintText(pic.units) : '', all = [x.text, x.content, x.aria].join(' \n ').split(hintTxt || '\u0000').join(' ');   // the 💡 hint the child opened is allowed to show its own first words
    if (x.round === 1) { assert.ok(x.holes === 0 && pic.units.some(u => x.text.includes(u.text)), `r1 p${x.panel}: today's screen, the full sentence`); assert.ok(x.text.includes('Đến lượt con! Nói giống sách nhé.')); }
    if (x.round === 2) {
      n2++; const u = pic.units.find(t => x.holes > 0 && vanish(t.text).filter(k => !k.hidden).every(k => hasWord(x.text, bareWord(k.w))));
      assert.ok(u, `r2 p${x.panel}: a sentence with holes is shown: ` + x.text.slice(0, 140));
      for (const w of hiddenOf(u.text)) assert.ok(!hasWord(all, w), `r2 p${x.panel}: hidden word "${w}" leaks into text, textContent or aria-labels`);
      assert.ok(!all.includes(u.text), `r2 p${x.panel}: the full sentence is nowhere`); assert.ok(x.text.includes('Con nói cả câu nhé, cả chữ bị mất nữa!'));
    }
    if (x.round === 3) {
      n3++; for (const u of pic.units) { assert.ok(!all.includes(u.text), `r3 p${x.panel}: no sentence`); for (const w of hiddenOf(u.text)) assert.ok(!hasWord(all, w), `r3 p${x.panel}: hidden word "${w}" leaks`); }
      assert.equal(x.sen, false, 'r3: no story text box'); assert.equal(x.hint, opened.has(x.panel), `r3 p${x.panel}: the hint is there only if it was open before the tap`);
      if (x.hint) { nh++; assert.ok(x.text.includes(hintText(pic.units))); } assert.ok(x.text.includes('Con nhìn tranh và kể nhé!'));
    }
  }
  assert.ok(n2 >= NP && n3 >= NP && nh >= 1, `every picture was seen recording in rounds 2 and 3 (r2 ${n2}, r3 ${n3}, hint open ${nh})`);
  await clean(h, 'hwrec'); await h.context.close();
  ok(`B10 homework: ${NP} pictures, rounds 2 and 3 recording screens (${n2}+${n3}, hint open on ${nh}): no hidden word or sentence in the visible text, textContent or aria-labels; the ask lines match 9.8`);
}
// B11: the whole microphone circle and its label on screen, four window sizes x four lengths, rounds 1-3 (round 3 with the hint open)
const POOL = ['Pip', 'walks', 'under', 'the', 'silver', 'moon', 'and', 'hums', 'a', 'happy', 'song', 'about', 'tiny', 'brave', 'foxes', 'who', 'love', 'warm', 'golden', 'bread'];
const longText = n => { let t = '', i = 0; while (n - 1 - t.length > 14) { t += (t ? ' ' : '') + POOL[i++ % POOL.length]; } const r = n - 1 - t.length - 1; return t + ' ' + 'moonlit'.slice(0, Math.max(1, r)).padEnd(Math.max(1, r), 'a') + '.'; };
async function hwsize(vb, base) {
  const sizes = [[360, 560], [360, 640], [390, 700], [390, 844]], lens = [24, 60, 110, 140], jobs = [];
  for (const [w, hh] of sizes) for (const n of lens) if (!process.env.LONG_ONLY || process.env.LONG_ONLY === `${w}x${hh}x${n}`) jobs.push([w, hh, n]);
  const one = async (w, hh, n) => {
    const text = longText(n), first = pack.sentences.find(x => x.si === PANELS[0]), words = text.split(' ');
    const sentences = pack.sentences.map(x => x.si === PANELS[0] ? null : x).filter(Boolean);
    sentences.unshift({ ...first, text, words: words.map((x, j) => [x, first.s + j * 0.2, first.s + j * 0.2 + 0.2]), chunks: [{ text, s: first.s, e: first.e }], e: first.e });
    sentences.sort((a, b) => a.si - b.si || a.s - b.s);
    const sv = lastOne({}); sv.sentences = sentences; sv.pics = buildPictures(sentences);
    const h = await newPage(vb, base, sv, { size: { width: w, height: hh } });
    await open(h); await h.page.evaluate(OBSERVE); await h.page.click('[data-act=go]');
    let hinted = false;
    await drive(h, { stop: ['awake', 'all'], hooks: { ready: async s => { if (s.round === 3 && !hinted) { hinted = true; await h.page.click('[data-act=hint]'); return true; } return false; } } });
    const rows = await h.page.evaluate(() => window.__rows); await h.context.close();
    return { w, hh, n, rows };
  };
  const results = [];
  for (let i = 0; i < jobs.length; i += 4) results.push(...await Promise.all(jobs.slice(i, i + 4).map(j => one(...j))));
  const bad = [], table = [];
  for (const { w, hh, n, rows } of results) {
    const worst = {};
    for (const r of [1, 2, 3]) for (const sc of ['listen', 'ready', 'rec']) {
      const hit = rows.filter(x => x.round === r && x.scr === sc); if (!hit.length) continue;
      worst[r + sc.slice(0, 3)] = Math.round(Math.max(...hit.map(x => x.bottom)));
      for (const x of hit) {
        if (x.top < 0 || x.bottom > x.vh + 0.5 || x.sw > x.cw || x.over > 0 || x.lab > x.vh + 0.5) bad.push(`${w}x${hh} ${n} letters r${r} ${sc}${x.hint ? '+hint' : ''}: ring ${Math.round(x.top)}..${Math.round(x.bottom)} of ${x.vh}, label bottom ${Math.round(x.lab)}, page over ${x.over}, sideways ${x.sw}/${x.cw}, sentence ${x.fz}px, strip ${Math.round(x.strip)}px`);
        if (x.fz !== null && x.fz < 17.99) bad.push(`${w}x${hh} ${n}: sentence ${x.fz}px is under 18`);
      }
    }
    for (const r of [1, 2, 3]) for (const sc of r === 1 ? ['listen', 'rec'] : ['ready', 'rec']) if (!rows.some(x => x.round === r && x.scr === sc)) bad.push(`${w}x${hh} ${n}: the ${sc} screen of round ${r} was not seen`);
    table.push(`${w}x${hh} ${String(n).padStart(3)} letters: worst ring bottom ${JSON.stringify(worst)} (limit ${hh})`);
  }
  console.log(table.join('\n'));
  assert.equal(bad.length, 0, 'the ring or its label is cut off (homework):\n' + bad.join('\n'));
  ok('B11 homework: the whole microphone circle and its label are on screen on listen, ready and rec, rounds 1-3 (r3 with the hint open), 360x560, 360x640, 390x700, 390x844, 24/60/110/140 letters');
}

// pictures of the homework recording screens (round 2 and 3), 390x844, into HW_SHOTS (default: nothing is saved)
async function hwshots(vb, base) {
  const dir = process.env.HW_SHOTS; if (!dir) return;
  const sv = lastOne({}), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  let stop = false; const done = {};
  const sampler = (async () => { while (!stop) { const s = await st(h.page).catch(() => null); if (s && s.screen === 'rec' && s.round >= 2 && !done[s.round]) { done[s.round] = 1; await sleep(700); fs.mkdirSync(dir, { recursive: true }); await h.page.screenshot({ path: path.join(dir, `hw-wake-rec${s.round}.png`) }); } await sleep(100); } })();
  await drive(h, { stop: ['awake', 'all'] }); stop = true; await sampler;
  assert.ok(done[2] && done[3], 'both pictures taken'); await h.context.close(); ok('homework recording pictures saved');
}

// the scorer fails in every way: the child sees "Minny chưa nghe được" and "Tiếp →" moves on; it never counts against the child
async function failure(vb, base, name, say0, expectMs = [0, 6000]) {
  const sv = lastOne({ say: say0 }), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await poll(h.page, () => ['think', 'result'].includes(window.__state().screen), null, 40000);
  const t0 = Date.now();
  const s = await toResult(h, { t: 30000 }); const took = Date.now() - t0;
  assert.ok(took >= expectMs[0] && took <= expectMs[1], `${name}: result after ${took} ms, expected ${expectMs}`);
  assert.equal(s.result, 'off');
  assert.match(await text(h, '.wk-res'), /Minny chưa nghe được[\s\S]*Tại mạng chậm, không phải tại con\. Con đi tiếp nhé!/);
  assert.equal(await h.page.locator('.wk-tries').count(), 0, 'a failure of ours shows no try dots'); assert.equal(s.lows, 0);
  const b = (await btns(h)).filter(x => ['again', 'next', 'goon'].includes(x.act)); assert.deepEqual(b.map(x => x.label), ['Nói lại', 'Tiếp →']);
  assert.ok(b.every(x => x.h >= 44));
  const before = (s.round - 1) * 100 + s.ui; await click(h, '[data-act=next]'); await sleep(700);
  const a = await st(h.page); assert.equal((a.round - 1) * 100 + a.ui - before, 1, 'Tiếp → passes the step');
  await shot(h, 'k7-' + name);
  ok(`${name}: ${took} ms -> "Minny chưa nghe được", no try dots, "Tiếp →" moves on`);
  // keep going to the end: the whole picture can be finished on failures alone, with off counted
  const done = await drive(h);
  const w = posts(h).map(r => JSON.parse(r.body)).filter(x => x.event === 'wake').pop();
  assert.ok(w.off >= 1, 'off is counted: ' + JSON.stringify(w)); assert.equal(w.low, 0);
  assert.equal(w.voiced, true, 'a failure of ours never costs the voice (not "skipped")');
  await clean(h, name); await h.context.close();
}

async function offline(vb, base) {
  const sv = lastOne(), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await poll(h.page, () => window.__state().screen === 'listen', null, 20000);
  await h.context.setOffline(true);
  const s = await toResult(h);
  assert.equal(s.result, 'off'); assert.equal(say(h).length, 0, 'offline: nothing is sent');
  assert.match(await text(h, '.wk-res'), /Minny chưa nghe được/);
  await h.context.setOffline(false);
  ok('offline: the "Minny chưa nghe được" screen at once, no request was made');
  await click(h, '[data-act=next]'); await sleep(500); assert.equal((await st(h.page)).ui + (await st(h.page)).round * 10 > 10, true);
  await clean(h, 'offline'); await h.context.close();
}

// a late answer never lands on another screen
async function late(vb, base) {
  const sv = lastOne({ say: (n, f) => ({ delay: n === 1 ? 2500 : 0, body: sayBody(f, 'pass') }) }), h = await newPage(vb, base, sv);
  await open(h); await h.page.click('[data-act=go]');
  await waitScreen(h, 'think');
  await h.page.evaluate(() => window.__wakeLeave()); // the child left / the game closed while the scorer works
  await sleep(4000);
  const s = await st(h.page);
  assert.equal(s.screen, 'think', 'the late answer did not turn the screen into a result'); assert.equal(s.result, null);
  assert.equal(await h.page.locator('.wk-res').count(), 0); assert.deepEqual(s.stats, { said: 0, low: 0, off: 0 });
  ok('late answer after leaving: dropped (still "think", no result, nothing counted)');
  await clean(h, 'late'); await h.context.close();
  // the same through the page: leave by the "Ra ngoài" link while the scorer works
  const sv2 = lastOne({ say: (n, f) => ({ delay: 3000, body: sayBody(f, 'pass') }) }), g = await newPage(vb, base, sv2);
  await open(g); await g.page.click('[data-act=go]'); await waitScreen(g, 'think');
  await Promise.all([g.page.waitForNavigation(), g.page.click('.wk-back')]);
  await sleep(3500);
  assert.equal(posts(g).length, 0, 'nothing is saved by an answer that came after leaving');
  await clean(g, 'late leave'); await g.context.close();
  ok('late answer after "Ra ngoài": the page is gone, nothing saved, no errors');
  // a slow answer for take 1 (past 8 s) then the child retries: the late answer can never land on take 2
  const sv3 = lastOne({ say: (n, f) => (n === 1 ? { delay: 10500, body: sayBody(f, 'pass') } : { delay: 0, body: sayBody(f, 'low') }) }), k = await newPage(vb, base, sv3);
  await open(k); await k.page.click('[data-act=go]');
  let s3 = await toResult(k, { t: 30000 }); assert.equal(s3.result, 'off');
  await click(k, '[data-act=again]'); s3 = await toResult(k, { t: 30000 });
  assert.equal(s3.result, 'low', 'take 2 shows its own (low) answer');
  await sleep(3500);
  const s4 = await st(k.page); assert.equal(s4.result, 'low'); assert.equal(s4.screen, 'result');
  // 4.2b: take 1 timed out = "not scored" = the step is earned (off), so take 2's low is only a hint: no count, no dots, no Đi tiếp
  assert.equal(s4.lows, 0); assert.equal(s4.goOnVisible, false);
  assert.equal(await k.page.locator('.wk-tr').count(), 0, 'no try dots'); assert.equal(await k.page.locator('[data-act=goon]').count(), 0, 'no Đi tiếp');
  assert.deepEqual((await btns(k)).filter(x => ['again', 'next', 'goon'].includes(x.act)).map(x => x.label), ['Nói lại', 'Tiếp →']);
  ok('a first answer that arrives after the 8 s limit and after "Nói lại" never replaces take 2');
  await clean(k, 'late retry'); await k.context.close();
}

async function badjson(vb, base) { await failure(vb, base, 'badjson', () => ({ raw: '{"ok":tru' })); await failure(vb, base, 'oddshape', () => ({ body: { ok: true, pass: 'yes', stars: 9 } })); }

// ---------- screenshots (k1-k7 built to the approved pictures) ----------
// One picture (the 3rd) is played with the scorer scripted per take; pictures 1, 2, 4, 5 are already awake and voiced, so the end card is k6.
async function shotRun(vb, base, size, names) {
  const w = size.width, P = PANELS[2], others = PANELS.filter(p => p !== P);
  const plan = { weak: false };
  const sv = makeSv({ wake: { awake: [...others], voiced: [...others], plays: NP - 1 }, say: (n, f) => {
    if (plan.abort) { plan.abort = false; return { abort: true }; }
    const mode = plan.mode || (Number(f.round) === 3 ? 'weak' : 'pass'); const d = plan.delay || 0; plan.delay = 0;
    return { delay: d, body: sayBody(f, mode) };
  } });
  const h = await newPage(vb, base, sv, { size });
  const want = n => names.includes(n);
  const snap = async n => { if (want(n)) await shot(h, `${n}-${w}-built`); };
  await open(h); await h.page.click('[data-act=go]');
  // k1 + k2: the first take of round 1 (weak word)
  plan.delay = 4500; plan.mode = 'weak';
  await waitScreen(h, 'think'); await snap('k1');
  let s = await toResult(h); await snap('k2'); plan.mode = null;
  // k3 / k4: lows on the same step
  plan.mode = 'low';                                   // k2 earned its step (4.2b), so the lows start on the next step
  await click(h, '[data-act=next]'); s = await toResult(h); await snap('k3');
  await click(h, '[data-act=again]'); s = await toResult(h);
  await click(h, '[data-act=again]'); s = await toResult(h); assert.equal(s.goOnVisible, true); await snap('k4');
  plan.mode = null;
  await click(h, '[data-act=goon]');
  let got7 = true, got5 = false;
  plan.abort = true;                                   // k7: the first take after Đi tiếp gets no answer (the scorer is unreachable)
  await drive(h, { hooks: {
    result: async s2 => { if (s2.result === 'off' && got7 && !got7.done) { got7 = { done: true }; await snap('k7'); } if (s2.round === 3 && !got5) { got5 = true; await snap('k5'); } return false; },
    all: async () => false,
  } });
  await snap('k6');
  if (process.env.WAKE_DEBUG) console.log(w, JSON.stringify(sv.plays.map(p => [p.panel, p.voiced, p.said, p.low, p.off])), sv.wake.paid);
  await clean(h, 'shots ' + w); await h.context.close();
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
  score, lowgoon, lowclosed: (b, u) => lowgoon(b, u, { closed: true }),
  s503: (b, u) => failure(b, u, 's503', (n, f) => ({ status: 503, body: { ok: false, error: 'scorer_unavailable', message: 'Minny đang bận.' } })),
  s429: (b, u) => failure(b, u, 's429', () => ({ status: 429, body: { ok: false, error: 'too_many', message: 'Con thử lại sau nhé.' } })),
  s400: (b, u) => failure(b, u, 's400', () => ({ status: 400, body: { ok: false, error: 'panel_invalid' } })),
  badjson,
  hang: (b, u) => failure(b, u, 'hang', () => ({ hang: true }), [7000, 12000]),
  abort: (b, u) => failure(b, u, 'abort', () => ({ abort: true })),
  offline, late, earned, awakestrip, hwrec, hwsize, hwshots,
};
try {
  if (shotsDir) {
    const k = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'];
    await Promise.all([[390, 844, k], [360, 740, ['k2', 'k4', 'k5', 'k6']], [768, 1024, ['k2', 'k4', 'k5', 'k6']]].map(([width, height, names]) => shotRun(vb, base, { width, height }, names)));
    await earned(vb, base, { tag: 'k3b-earned-390' });
    await earned(vb, base, { size: { width: 360, height: 740 }, tag: 'k3b-earned-360' });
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
