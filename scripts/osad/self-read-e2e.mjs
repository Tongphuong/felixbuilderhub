#!/usr/bin/env node
// R2L-SELF-READ + R2L-SELF-PATH lane U (screens), acceptance A8 and B5/B6/B9: the library story path in REAL Chrome, every API stubbed by route interception
// (the stub follows the contracts of spec 3 and 9.3).
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/self-read-e2e.mjs [--shots <dir>] [--quick] [--only <name>] [--skip-wake]
// Content is made up (invented titles, the made-up NP=4 fixture tests/fixtures/osad-games/hp-np4-pack.json, synthetic sound, picture and book page).
// Flow at 390 wide: list -> story page (first visit: picture, title, listen, book page, five stations) -> listen (the sound loads on tap only, speed keeps the
// place, the end claims the 10 itself, replay, limit, failed claim) -> locked direct link -> pic, boss, fix_mem with the win pop-up and the next station
// -> the retell with a fake microphone (whole run paid, second run, skipped picture then repaired, daily limit, scorer 503, microphone refused)
// -> failures (picture 404, both sounds failing, self-stories down, old server). Then at 360, 390, 768, 1100 and 1280: no sideways scroll and tap targets >= 44 px.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPictures, vanish, hintText } from '../../src/lib/osad-games/wake.mjs';
import { scoreSay, properWordsOf } from '../../functions/lib/read2lead/homework-say.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const quick = args.includes('--quick');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
const skipWake = args.includes('--skip-wake');
// --title-only runs just the Christmas story-title check; --css <file> serves that stylesheet instead of the source one (used to prove the check fails on the old CSS).
const titleOnly = args.includes('--title-only');
const cssOverride = args.includes('--css') ? path.resolve(args[args.indexOf('--css') + 1]) : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'self-read-e2e-'));
const CODE = 'R2L-PUBLIC1';
const XMAS = '2026-12-16T05:00:00Z';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let checks = 0;
const ok = m => { checks++; console.log('PASS ' + m); };
const want = name => !only || only === name;

// ---------- made-up content ----------
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
const f = n => path.join(tmp, n);
ff('-f', 'lavfi', '-i', 'sine=frequency=330:duration=14', '-ac', '1', '-ar', '44100', '-b:a', '64k', f('s100.mp3'));
ff('-i', f('s100.mp3'), '-filter:a', 'atempo=0.85', '-ac', '1', f('s85.mp3'));
ff(...['0xe8554e', '0xf5a623', '0x7ed321', '0x4a90e2'].flatMap(c => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x540:d=1`]), '-filter_complex', 'hstack=inputs=4', '-frames:v', '1', '-q:v', '5', f('spic.jpg'));
// the fake voices of the microphone: 4 s of a tone then 1.6 s of quiet, looping (the quiet lets the 1.2 s silence rule end a take); and a silent one
ff('-f', 'lavfi', '-i', 'sine=frequency=300:duration=4', '-ar', '16000', '-ac', '1', '-af', 'volume=4,apad=whole_dur=5.6', f('voice.wav'));
ff('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '6', f('quiet.wav'));
const A100 = fs.readFileSync(f('s100.mp3')), A85 = fs.readFileSync(f('s85.mp3')), PIC = fs.readFileSync(f('spic.jpg'));
const fox = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/osad-games/hp-np4-pack.json'), 'utf8'));
const MINI = fox.sentences.filter(s => s.si === 0);                 // a one-picture retell, so a whole run takes about a minute
const TITLES = ['Pip the Fox', 'Mina and the Moon', 'Tobo Builds a Boat', 'The Quiet Lantern', 'Zuzu Counts Clouds'];
const IDS = TITLES.map((_, i) => 'c1-b01-s0' + (i + 1));
const catalogue = {
  counts: { stories: 5, books: 1 },
  books: [{ id: 'c1-b01', collection: 1, month: 1, pdf: '/nope.pdf' }],
  stories: TITLES.map((title, i) => ({ id: IDS[i], bookId: 'c1-b01', number: i + 1, title, pages: i >= 2 ? [1, 2] : [], audio: ['/api/read2lead-library-media/a' + (i + 1) + '.mp3'] })),
};
const PS = IDS[3];   // the path story of most checks: it has book pages (the stubbed book draws made-up lines)
const PG = IDS[1];   // a path story without pages (games and the retell)

// ---------- a tiny model of the server (spec sections 3 and 9.3), only to make the stubbed screens move ----------
const VALUE = [0, 0, 10, 15];
function makeSv(o = {}) {
  return { paid: 0, cap: 200, ready: [IDS[1], IDS[3]], mine: {}, diamonds: 370, selfStories: 'ok', packOk: true, failPlay: 0, plays: [], completes: [], listened: new Set(), giftsOpen: false,
    oldServer: false, failComplete: 0, mini: false, wakeState: {}, says: [], say: null, assetFail: [], libAudioFail: false, wakeFail: 0, ...o };
}
const sayDay = sv => ({ paid: sv.paid, cap: sv.cap });
const mineOf = (sv, id) => sv.mine[id] || (sv.mine[id] = { listens: 0, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: false });
// made-up sentences of an exact length in letters (spaces and the full stop included), for the long-sentence matrix
const POOL = ['Pip', 'walks', 'under', 'the', 'silver', 'moon', 'and', 'hums', 'a', 'happy', 'song', 'about', 'tiny', 'brave', 'foxes', 'who', 'love', 'warm', 'golden', 'bread'];
const longText = (n, k) => { let t = '', i = k; while (n - 1 - t.length > 14) { t += (t ? ' ' : '') + POOL[i++ % POOL.length]; } const r = n - 1 - t.length - 1; return t + ' ' + 'moonlit'.slice(0, Math.max(1, r)).padEnd(Math.max(1, r), 'a') + '.'; };
const longMini = n => MINI.slice(0, 1).map((s, k) => { const text = longText(n, k * 7), w = text.split(' '); return { ...s, text, words: w.map((x, j) => [x, j * 0.2, j * 0.2 + 0.2]), chunks: [{ text, s: s.s, e: s.e }] }; });
const sentencesOf = sv => (sv.longN ? longMini(sv.longN) : sv.mini ? MINI : fox.sentences);
const PANELS = sv => [...new Set(sentencesOf(sv).map(s => s.si))].sort((a, b) => a - b);
function play(sv, body) {
  sv.plays.push(body);
  const m = mineOf(sv, body.story_id);
  m.plays = m.plays || { pic: 0, boss: 0, fix_mem: 0 };   // an old-server fixture is stored without plays; storiesBody strips them again
  m[body.game] = Math.max(m[body.game], body.stars); m.plays[body.game]++;
  const want = VALUE[body.stars] || 0, got = Math.max(0, Math.min(want, sv.cap - sv.paid));
  sv.paid += got; sv.diamonds += got;
  return { ok: true, game: { best: m[body.game], plays: m.plays[body.game] }, diamonds_awarded: got, diamonds: sv.diamonds, day: sayDay(sv), ...(want > 0 && got < want ? { daily_limit_reached: true } : {}) };
}
function wakePlay(sv, body) {
  sv.plays.push(body);
  const panels = PANELS(sv);
  if (!Number.isInteger(body.panel) || !panels.includes(body.panel) || typeof body.voiced !== 'boolean') return [400, { ok: false, error: 'panel_invalid', message: 'Bức tranh không hợp lệ.' }];
  const w = sv.wakeState[body.story_id] || (sv.wakeState[body.story_id] = { awake: [], voiced: [], np: panels.length, runs: 0, plays: 0 });
  w.plays++;
  if (!w.awake.includes(body.panel)) w.awake.push(body.panel);
  if (body.voiced && !w.voiced.includes(body.panel)) w.voiced.push(body.panel);
  const out = { awake: [...w.awake], voiced: [...w.voiced], np: panels.length, runs: w.runs, plays: w.plays, run_done: false };
  let awarded = 0, lim = false;
  if (panels.every(p => w.voiced.includes(p))) {
    awarded = Math.max(0, Math.min(10, sv.cap - sv.paid)); lim = awarded < 10; sv.paid += awarded; sv.diamonds += awarded;
    w.runs++; out.runs = w.runs; out.run_done = true; w.awake = []; w.voiced = [];
  }
  return [200, { ok: true, wake: out, diamonds_awarded: awarded, diamonds: sv.diamonds, day: sayDay(sv), ...(lim ? { daily_limit_reached: true, message: 'Hôm nay con đã nhận đủ 200 💎.' } : {}) }];
}
function complete(sv, id) {
  const first = !sv.listened.has(id); sv.listened.add(id);
  const got = Math.max(0, Math.min(10, sv.cap - sv.paid)); sv.paid += got; sv.diamonds += got; sv.completes.push(id);
  const m = mineOf(sv, id); m.listens++; m.listened = true;
  return { ok: true, diamonds_awarded: got, diamonds: sv.diamonds, ...(first ? { door_opened: 5 } : { already_completed: true }), ...(got < 10 ? { daily_limit_reached: true } : {}) };
}
function storiesBody(sv) {
  const mine = {};
  for (const [id, m] of Object.entries(sv.mine)) {
    if (sv.oldServer) { mine[id] = { listens: m.listens, pic: m.pic, boss: m.boss, fix_mem: m.fix_mem }; continue; }
    mine[id] = { ...m, ...(sv.wakeState[id] ? { wake: sv.wakeState[id] } : {}) };
  }
  if (!sv.oldServer) for (const [id, w] of Object.entries(sv.wakeState)) if (!mine[id]) mine[id] = { listens: 0, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: false, wake: w };
  return { ok: true, day: sayDay(sv), ready: sv.ready, mine };
}
const presetDone = (sv, id, extra = {}) => { sv.mine[id] = { listens: 1, pic: 3, boss: 3, fix_mem: 3, plays: { pic: 1, boss: 1, fix_mem: 1 }, listened: true, ...extra }; };
const PROPER = properWordsOf(fox.sentences);
const bare = w => w.replace(/[^A-Za-z'’-]/g, '');
const parseForm = buf => { const t = buf.toString('latin1'), o = {}; for (const k of ['code', 'task_id', 'story_id', 'panel', 'round', 'unit']) { const m = new RegExp('name="' + k + '"\\r\\n\\r\\n([^\\r]*)\\r\\n').exec(t); o[k] = m ? m[1] : undefined; } o.wavInside = /WAVEfmt/.test(t); return o; };
function sayBody(sv, form) {
  const pics = buildPictures(sentencesOf(sv)), pic = pics[Number(form.panel)], round = Number(form.round);
  const toks = (round === 3 ? pic.units.map(u => u.text).join(' ') : pic.units[Number(form.unit)].text).split(/\s+/).map(bare).filter(Boolean);
  return { ok: true, ...scoreSay({ round, units: pic.units, unit: Number(form.unit), transcript: toks.join(' '), properWords: PROPER }) };
}

// ---------- static server (dist + the standalone library files) ----------
function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
  const send = (res, file) => { res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res); };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    // The library is a standalone Worker asset, not part of dist: serve it from source.
    if (p === '/read2lead/library') return send(res, path.join(ROOT, 'src/pages/read2lead/library.html'));
    if (p === '/read2lead/library-assets/library.mjs') return send(res, path.join(ROOT, 'src/scripts/read2lead-book-library.mjs'));
    if (p === '/read2lead/library-assets/library.css') return send(res, cssOverride || path.join(ROOT, 'src/styles/read2lead-book-library.css'));
    // a made-up scanned book: every page is a few grey lines (no story text anywhere); counts how many times the book is opened
    if (p === '/read2lead/library-assets/pdfjs/pdf.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return res.end(`export const GlobalWorkerOptions={};export const getDocument=()=>{window.__pdfCalls=(window.__pdfCalls||0)+1;if(window.__pdfFail)return {promise:Promise.reject(new Error('x')),destroy:async()=>{}};const doc={getPage:async()=>({getViewport:({scale})=>({width:600*scale,height:760*scale}),render:({canvasContext:c,viewport:v})=>({cancel(){},promise:(async()=>{c.fillStyle='#fffdf6';c.fillRect(0,0,v.width,v.height);c.fillStyle='#d9d2c0';for(let i=0;i<8;i++){c.fillRect(v.width*.08,v.height*(.1+i*.1),v.width*(i===0?.4:i%3===2?.6:.84),v.height*.025);}})()})})};return {promise:Promise.resolve(doc),destroy:async()=>{}};};`);
    }
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file = file + '/index.html';
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    send(res, file);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}
// like the real asset routes: honours Range so seeking works in Chrome
function ranged(route, buf, type) {
  const rg = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
  if (!rg) return route.fulfill({ status: 200, headers: { 'Accept-Ranges': 'bytes', 'Content-Type': type }, body: buf }).catch(() => {});
  const a = Number(rg[1]), b = rg[2] ? Math.min(Number(rg[2]), buf.length - 1) : buf.length - 1;
  return route.fulfill({ status: 206, headers: { 'Accept-Ranges': 'bytes', 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${buf.length}` }, body: buf.subarray(a, b + 1) }).catch(() => {});
}
async function stubApi(context, sv) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname, q = u.searchParams, method = route.request().method();
    if (p === '/api/read2lead-library') return json(route, catalogue);
    if (p.startsWith('/api/read2lead-library-media/')) return sv.libAudioFail ? route.fulfill({ status: 404, body: 'nf' }) : ranged(route, A100, 'audio/mpeg');
    if (p === '/api/read2lead-progress') return json(route, { ok: true, progress: { student_name: sv.name || 'Minh', current_pack: null }, read2lead_state: { diamonds: sv.diamonds, streak_days: 2 }, ...(sv.giftsOpen === false ? { gifts_open: false } : {}) });
    if (p === '/api/read2lead-self-stories') {
      if (sv.selfStories === '404') return json(route, { ok: false, error: 'not_found' }, 404);
      if (sv.selfStories === '500') return route.fulfill({ status: 500, contentType: 'text/html', body: '<html>oops</html>' });
      if (sv.selfStories === 'garbage') return json(route, { hello: 1 });
      if (sv.selfStories === 'net') return route.abort();
      return json(route, storiesBody(sv));
    }
    if (p === '/api/read2lead-self-pack') {
      if (!sv.packOk || !sv.ready.includes(q.get('story'))) return json(route, { ok: false, error: 'game_not_ready' }, 404);
      return json(route, { ok: true, story_id: q.get('story'), story_key: 'X', title: 'Pip the Fox', sentences: sentencesOf(sv), extra: fox.extra });
    }
    if (p === '/api/read2lead-self-asset') {
      const n = q.get('name');
      if ((sv.assetHang || []).includes(n)) return new Promise(() => {});   // a sound that never answers and never errors
      if (sv.assetFail.includes(n)) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' });
      return ranged(route, n === 'a100.mp3' ? A100 : n === 'a85.mp3' ? A85 : PIC, n === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg');
    }
    if (p === '/api/read2lead-self-play' && method === 'POST') {
      const body = JSON.parse(route.request().postData() || '{}');
      if (sv.failPlay > 0) { sv.failPlay--; sv.plays.push({ failed: true, ...body }); return json(route, { ok: false, error: 'storage_error' }, 502); }
      if (body.event === 'wake') {
        if (sv.oldServer) { sv.plays.push(body); return json(route, { ok: false, error: 'game_invalid' }, 400); }
        if (sv.wakeFail > 0) { sv.wakeFail--; return json(route, { ok: false, error: 'storage_error' }, 502); }
        const [s, r] = wakePlay(sv, body); return json(route, r, s);
      }
      return json(route, play(sv, body));
    }
    if (p === '/api/read2lead-self-say' && method === 'POST') {
      if (sv.oldServer) return json(route, { ok: false }, 404);
      const form = parseForm(route.request().postDataBuffer() || Buffer.alloc(0)); form.ct = route.request().headers()['content-type'] || '';
      sv.says.push(form);
      const out = sv.say ? await sv.say(sv.says.length, form) : { body: sayBody(sv, form) };
      if (out.hang) return new Promise(() => {});
      return json(route, out.body, out.status || 200);
    }
    if (p === '/api/read2lead-library-complete' && method === 'POST') {
      if (sv.failComplete > 0) { sv.failComplete--; return json(route, { ok: false, error: 'storage_error' }, 502); }
      return json(route, complete(sv, JSON.parse(route.request().postData() || '{}').story_id));
    }
    if (p === '/api/read2lead-gifts-list') return json(route, { ok: false, error: 'gifts_not_open', message: 'Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé.' }, 403);
    if (p === '/api/read2lead-boards' || p === '/api/read2lead-leaderboard') return json(route, { ok: true, boards: {} });
    if (p.startsWith('/api/admin/classes') && p.endsWith('/osad-board')) return json(route, boardReply());
    if (p === '/api/admin/classes') return json(route, { ok: true, classes: [{ id: 'c1', name: 'Lớp Sao Mai', students: [] }] });
    if (p === '/api/admin/osad-catalogue') return json(route, { ok: true, stories: [] });
    return json(route, { ok: false }, 404);
  });
}
const boardReply = () => ({
  ok: true, week_start: '2026-12-14', due_date: '2026-12-20', weeks: ['2026-12-14'],
  stories: [{ task_id: 't1', story_key: 'L1_Feb_04', title: 'Pip the Fox', mode: 'retell', game_ready: true }],
  rows: [['Minh', 'AN-0', 4], ['An', 'AN-1', 0], ['Hà', 'HA-2', undefined]].map(([n, c, s], i) => ({ code: c, student_name: n, stories: { t1: { stations: { pic: { state: 'passed' }, boss: { state: 'tried' }, fix_mem: { state: 'open' }, say: { state: 'locked' } }, video: { status: 'todo' } } }, listens: 9 - i, owed: [], ...(s === undefined ? {} : { self_read: s }) })),
  missed: [], summary: { students: 3, passed_all: 0, submitted: 0, unmarked: 0 },
});

// ---------- browser helpers ----------
const launch = (wav = f('voice.wav')) => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
// counts getUserMedia calls and can refuse them (window.__GUM_MODE = 'denied')
const PROBE = `(() => { window.__gum = []; const md = navigator.mediaDevices; if (md && md.getUserMedia) { const o = md.getUserMedia.bind(md); md.getUserMedia = function (c) { window.__gum.push(Object.keys(c || {}).join('+')); if (window.__GUM_MODE === 'denied') return Promise.reject(new DOMException('denied', 'NotAllowedError')); return o(c); }; } })();`;
async function newPage(browser, base, sv, { size = { width: 390, height: 844 }, session = true, season = '2026-06-15T05:00:00Z', gum = '', ua } = {}) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, ...(ua ? { userAgent: ua } : {}) });
  await context.addInitScript(({ s, code, session, gum }) => { window.MUTE = true; window.__GUM_MODE = gum; window.__R2L_SEASON_NOW__ = s; if (session) try { sessionStorage.setItem('r2l_access_code', code); } catch {} }, { s: season, code: CODE, session, gum });
  await context.addInitScript(PROBE);
  await stubApi(context, sv);
  const reqs = [];
  context.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) { const b = r.method() !== 'GET' ? r.postDataBuffer() : null; reqs.push({ method: r.method(), url: u.pathname, q: u.search, ct: r.headers()['content-type'] || '', len: b ? b.length : 0, riff: b ? b.subarray(0, 4).toString() === 'RIFF' : false }); } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource|status of 5|status of 4|ERR_ABORTED|net::ERR/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, base, sv, reqs };
}
const st = page => page.evaluate(() => window.__state && window.__state());
const poll = (page, fn, arg, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const tap = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return false; el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }, sel);
const shot = async (page, name, o = {}) => { if (shotsDir) { await sleep(350); await page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: true, ...o }); } };
const libUrl = (base, extra = '') => `${base}/read2lead/library${extra}`;
async function openLibrary(h, extra = '') {
  await h.page.goto(libUrl(h.base, extra));
  await h.page.waitForSelector('#stories-grid .story-card, #today:not([hidden])', { timeout: 15000 });
  await sleep(250);
}
async function openStoryPage(h, id) {
  await h.page.click(`[data-story="${id}"]:not(#today)`);
  try { await h.page.waitForSelector('#reader:not([hidden])', { timeout: 8000 }); } catch (e) { throw new Error('story page did not open; page errors: ' + h.errors.join(' | ')); }
  await sleep(200);
}
// the path page is ready when the five rows are drawn and the book page (if any) is on the canvas
async function openPath(h, id = PS) { await openLibrary(h); await openStoryPage(h, id); await h.page.waitForSelector('#path-rows .st'); await sleep(300); }
const noErrors = (h, what) => assert.deepEqual(h.errors, [], what + ': no console/page errors: ' + h.errors.join(' | '));
async function layoutOk(page, what, { tapSel = 'a, button, input, select, label, summary', ignore = '' } = {}) {
  const r = await page.evaluate(({ tapSel, ignore }) => {
    const vw = document.documentElement.clientWidth, over = document.documentElement.scrollWidth - vw;
    const small = [...document.querySelectorAll(tapSel)].filter(e => {
      if (e.matches('[class*="sr-only"]') || (ignore && e.matches(ignore))) return false;
      const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (!b.width || !b.height || cs.visibility === 'hidden' || cs.display === 'none' || e.closest('[hidden]')) return false;
      return b.height < 43.5 || b.width < 43.5;
    }).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
    return { over, small };
  }, { tapSel, ignore });
  assert.ok(r.over <= 1, what + ': no sideways scroll (over by ' + r.over + ')');
  assert.deepEqual(r.small, [], what + ': tap targets >= 44 px');
}
const bodyText = page => page.evaluate(() => document.body.innerText);
const HOMEWORDS = /bài tập|bài về nhà|homework|đường truyện|thầy felix|quay video|chưa sẵn sàng|nộp bài/i;
const rowsOf = page => page.$$eval('#path-rows .st', r => r.map(x => ({ id: x.dataset.station, state: x.dataset.state, tag: x.tagName, href: x.getAttribute('href'), btn: (x.querySelector('.btn') || {}).textContent || '', stars: x.querySelectorAll('.play-stars').length, gem: (x.querySelector('.st-gem') || {}).textContent || '' })));
const states = async page => (await rowsOf(page)).map(r => r.state).join(',');
const audioSrc = page => page.evaluate(() => (document.getElementById('story-audio').getAttribute('src') || ''));
// The button label follows the audio events a moment after the sound starts, so wait for both.
const playingLabel = page => page.waitForFunction(() => !document.getElementById('story-audio').paused && document.getElementById('path-listen-label').textContent === 'Dừng', null, { timeout: 5000 });
// a real listen to the end at 4x (so a whole story takes about 3.5 s and the page counts the played seconds the way it does for a child)
async function listenAll(page, rate = 4) {
  await page.evaluate(r => { const a = document.getElementById('story-audio'); a.playbackRate = r; }, rate);
  await page.click('#path-listen');
  await page.waitForFunction(() => { const a = document.getElementById('story-audio'); return a.ended || (a.duration > 0 && a.currentTime >= a.duration - 0.05); }, null, { timeout: 30000 });
}

// ---------- the game players (made-up pack; same helpers as the homework run) ----------
async function openGame(h, id, game) {
  await h.page.goto(`${h.base}/read2lead/homework?story=${id}&play=${game}`);
  await poll(h.page, () => window.__state && ['intro', 'not_ready', 'load_error'].includes(window.__state().stage), null, 60000);
}
async function startAndFinish(h, id, game, { wrongN = 0, early = null } = {}) {
  await openGame(h, id, game);
  await poll(h.page, () => window.__state().stage === 'intro', null, 5000);
  await h.page.click('[data-start="0"]');
  await poll(h.page, () => window.__state().stage === 'play', null, 20000);
  let last = '', wrongs = 0;
  for (let n = 0; n < 3000; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    if (game === 'pic') {
      if (!s.lock && s.answer != null && s.k !== last) { last = s.k; const bad = wrongs < wrongN; if (bad) wrongs++;
        const target = bad ? await h.page.evaluate(a => [...document.querySelectorAll('.hp-panel')].map(p => +p.dataset.p).find(x => x !== a), s.answer) : s.answer;
        await tap(h.page, `.hp-panel[data-p="${target}"]`); }
    } else if (game === 'boss') {
      const key = s.k + ':' + s.queue;
      if (!s.lock && s.answer != null && s.answer >= 0 && key !== last && (await h.page.locator('.hp-opt').count())) { last = key; await tap(h.page, `#hp-opts .hp-opt[data-k="${s.answer}"]`); }
    } else {
      const k = (s.errK || [])[0];
      if (k != null) {
        const word = await h.page.evaluate(({ k }) => document.querySelector(`.hp-fw[data-k="${k}"]`).textContent, { k });
        const set = fox.extra.fix[1], c = w => w.toLowerCase().replace(/[^a-z']/g, '');
        const entry = set.find(x => c(x.fake) === c(word));
        await tap(h.page, `.hp-fw[data-k="${k}"]`); await h.page.waitForSelector('#hp-picker:not([hidden])');
        await tap(h.page, `#hp-picker .hp-opt[data-o="${entry.word}"]`); await sleep(250); continue;
      }
    }
    await sleep(120);
  }
  if (early) { await poll(h.page, () => !document.getElementById('hp-win').hidden, null, 15000); await early(); }
  await poll(h.page, () => !document.getElementById('hp-win').hidden && /Đã lưu|Chưa gửi/.test(document.getElementById('hp-wsave').textContent), null, 15000);
  return st(h.page);
}
const winView = page => page.evaluate(() => {
  const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; }, sun = id => document.getElementById(id).classList.contains('hp-btn--sun');
  return {
    gem: vis('hp-wgem') ? document.getElementById('hp-wgem-n').textContent : '', hint: vis('hp-whint') ? document.getElementById('hp-whint').textContent : '',
    save: document.getElementById('hp-wsave').textContent, retry: vis('hp-wretry'),
    next: { show: vis('hp-wnext'), text: document.getElementById('hp-wnext').textContent.trim(), href: document.getElementById('hp-wnext').getAttribute('href'), sun: sun('hp-wnext') },
    again: { show: vis('hp-wagain'), sun: sun('hp-wagain') }, back: vis('hp-wback') ? document.getElementById('hp-wback').getAttribute('href') : '',
    stars: document.querySelectorAll('#hp-wstars svg path[fill="#FFC83D"]').length, text: document.getElementById('hp-win').innerText,
  };
});

// ---------- the retell player: acts on whatever screen is showing until a `stop` screen ----------
async function drive(h, { stop = ['all'], hooks = {}, onCant = 'retry', timeout = 600000 } = {}) {
  const t0 = Date.now(); let lastKey = '', lastAt = 0;
  for (;;) {
    if (Date.now() - t0 > timeout) throw new Error('drive timed out: ' + JSON.stringify(await st(h.page)));
    const s = await st(h.page);
    if (!s || !s.screen) { await sleep(150); continue; }
    if (stop.includes(s.screen)) return s;
    const key = [s.screen, s.round, s.panel, s.ui, s.fails, s.lows, s.result, h.sv.says.length].join(':');
    if (key === lastKey && Date.now() - lastAt < 4000) { await sleep(120); continue; }
    if (['listen', 'rec', 'think'].includes(s.screen)) { await sleep(120); continue; }
    lastKey = key; lastAt = Date.now();
    if (hooks[s.screen] && await hooks[s.screen](s)) continue;
    const click = sel => h.page.click(sel, { timeout: 5000 }).catch(() => {});
    if (s.screen === 'start') await click('[data-act=go]');
    else if (s.screen === 'ready') await click('[data-act=mic]');
    else if (s.screen === 'result') await click(await h.page.locator('[data-act=next]').count() ? '[data-act=next]' : await h.page.locator('[data-act=goon]').count() ? '[data-act=goon]' : '[data-act=again]');
    else if (s.screen === 'cant') await click(onCant === 'skip' && s.skipVisible ? '[data-act=skip]' : '[data-act=retry]');
    else if (s.screen === 'awake') await click('[data-act=nextpic], [data-act=toall]');
    await sleep(150);
  }
}
async function openWake(h, id = PG, qs = '') {
  await h.page.goto(`${h.base}/read2lead/homework?story=${id}&play=wake${qs}`);
  await poll(h.page, () => (window.__state && window.__state().screen === 'start') || document.querySelector('#hw-unavailable:not([hidden])') || location.pathname.endsWith('/library'), null, 40000);
}
const wakeRoutes = h => h.reqs.filter(r => /homework-(play|say|pack|asset)|read2lead-homework/.test(r.url));
const selfPosts = h => h.reqs.filter(r => r.url === '/api/read2lead-self-play' && r.method === 'POST');

// ---------- Christmas story page: the location line and the title must be readable (R2L-XMAS-STORY-TITLE) ----------
// Made-up titles only. For each width and each title: take the real text colour, hide the text, screenshot the exact line boxes, and measure what lies behind them.
// A PLAIN story page (not in the ready list): that page is today's page, with the heading on the sky/snow. A path story has its title in the white card (checked after).
const SHORT_TITLE = 'Pip the Fox', LONG_TITLE = 'The Very Quiet Lantern Who Counted Every Single Cloud Above the Sleepy Harbour on the Longest Winter Night of the Whole Year';
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
async function titleLook(browser, base) {
  const report = [];
  for (const w of [360, 390, 768, 1024, 1100, 1280, 1440]) {
    for (const [kind, title] of [['short', SHORT_TITLE], ['two-line', LONG_TITLE]]) {
      const h = await newPage(browser, base, makeSv(), { size: { width: w, height: w >= 768 ? 900 : 844 }, season: XMAS });
      await openLibrary(h); await openStoryPage(h, IDS[0]);
      await h.page.evaluate(t => { // two-line: add words until the title just wraps
        const el = document.getElementById('story-title'), words = t.split(' ');
        if (t.split(' ').length < 6) el.textContent = t;
        else { let n = 3; do { el.textContent = words.slice(0, ++n).join(' '); } while (el.getClientRects()[0] && el.getBoundingClientRect().height < 1.8 * (parseFloat(getComputedStyle(el).lineHeight) || 1.2 * parseFloat(getComputedStyle(el).fontSize)) && n < words.length); }
        window.scrollTo(0, 0); }, title); await sleep(100);
      const m = await h.page.evaluate(() => {
        const out = { season: document.documentElement.getAttribute('data-season'), lines: [] };
        for (const id of ['story-location', 'story-title']) {
          const el = document.getElementById(id), cs = getComputedStyle(el), r = document.createRange(); r.selectNodeContents(el);
          const rects = [...r.getClientRects()].filter(b => b.width > 1 && b.height > 1);
          const lines = []; for (const b of rects) { const l = lines.find(x => Math.abs(x.top - b.top) < 4); if (l) { l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right); l.bottom = Math.max(l.bottom, b.bottom); } else lines.push({ top: b.top, left: b.left, right: b.right, bottom: b.bottom }); }
          out.lines.push({ id, color: cs.color, boxes: lines });
        }
        const st = document.createElement('style'); st.id = 'probe-hide'; st.textContent = '#story-title,#story-location{color:transparent!important;text-shadow:none!important}'; document.head.appendChild(st);
        return out;
      });
      assert.equal(m.season, 'christmas', 'the Christmas date is on');
      const png = await h.page.screenshot({ type: 'png' });
      const px = await h.page.evaluate(async ({ b64, boxes }) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        return boxes.map(b => { const l = Math.max(0, Math.floor(b.left)), t = Math.max(0, Math.floor(b.top)), wd = Math.max(1, Math.ceil(b.right) - l), ht = Math.max(1, Math.ceil(b.bottom) - t); const d = x.getImageData(l, t, wd, ht).data, set = new Map(); for (let i = 0; i < d.length; i += 4) set.set(d[i] + ',' + d[i + 1] + ',' + d[i + 2], 1); return [...set.keys()].map(k => k.split(',').map(Number)); });
      }, { b64: png.toString('base64'), boxes: m.lines.flatMap(l => l.boxes) });
      let i = 0, worst = Infinity; const sides = new Set();
      for (const l of m.lines) {
        const col = l.color.match(/\d+/g).slice(0, 3).map(Number);
        assert.ok(l.boxes.length >= 1, `${l.id}: has text at ${w} (${kind})`);
        if (l.id === 'story-title') assert.ok(kind === 'short' ? l.boxes.length === 1 : l.boxes.length >= 2, `title is ${l.boxes.length} line(s) at ${w} (${kind})`);
        for (const box of l.boxes) {
          const colours = px[i++]; let sky = 0, snow = 0;
          for (const c of colours) { const L = lum(c); worst = Math.min(worst, ratio(col, c)); if (L < 0.2) sky++; else if (L > 0.7) snow++; else { sky++; snow++; } }
          assert.ok(!(sky && snow), `${l.id} at ${w} (${kind}) crosses the edge between sky and snow (line at y=${Math.round(box.top)}..${Math.round(box.bottom)})`);
          sides.add(sky ? 'sky' : 'snow');
        }
      }
      assert.equal(sides.size, 1, `both lines sit on the same side at ${w} (${kind}): ${[...sides]}`);
      assert.ok(worst >= 4.5, `text contrast at ${w} (${kind}) is ${worst.toFixed(2)}:1, needs 4.5:1`);
      report.push(`${w}/${kind}: ${[...sides][0]} ${worst.toFixed(1)}:1`);
      await h.page.evaluate(() => document.getElementById('probe-hide').remove());
      if (shotsDir && [390, 768, 1280].includes(w)) await shot(h.page, 'st-title-' + w + (kind === 'short' ? '' : '-twoline'));
      await h.context.close();
    }
  }
  // a path story: the title sits on the white card, never on the sky
  for (const w of [390, 1100]) {
    const h = await newPage(browser, base, makeSv(), { size: { width: w, height: 900 }, season: XMAS });
    await openPath(h);
    const r = await h.page.evaluate(() => { const t = document.getElementById('path-title'), card = document.getElementById('path-card'), b = t.getBoundingClientRect(), c = card.getBoundingClientRect(); return { inside: b.left >= c.left && b.right <= c.right && b.top >= c.top && b.bottom <= c.bottom, bg: getComputedStyle(card).backgroundColor, color: getComputedStyle(t).color, text: t.textContent }; });
    assert.ok(r.inside && r.bg === 'rgb(255, 255, 255)' && r.text === TITLES[3], `Christmas path story at ${w}: the title is inside the white card`);
    await h.context.close();
  }
  ok('Christmas story page: location line + title readable (>= 4.5:1) and wholly on sky or snow, 7 widths x short/two-line; a path story title sits in its white card  [' + report.join('; ') + ']');
}

// ================================ the run ================================
if (!fs.existsSync(path.join(DIST, 'read2lead/homework/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const { srv, base } = await serve();
const browser = await launch();
let quietBrowser = null;
try {
  if (titleOnly) { await titleLook(browser, base); console.log(`\nALL GOOD: ${checks} checks passed`); await browser.close(); srv.close(); process.exit(0); }
  // ---- 1. list: ready stories first, tagged; the library works ----
  if (want('list')) {
    const h = await newPage(browser, base, makeSv());
    await openLibrary(h);
    const order = await h.page.$$eval('#stories-grid .story-card', cs => cs.map(c => ({ id: c.dataset.story, tag: [...c.querySelectorAll('.tag')].some(t => t.textContent === 'Có trò chơi') })));
    const today = await h.page.$eval('#today', e => e.dataset.story || '');
    const ids = order.map(o => o.id);
    const readyShown = order.filter(o => o.tag).map(o => o.id);
    assert.deepEqual(readyShown.sort(), [IDS[1], IDS[3]].filter(i => i !== today).sort(), 'the tag is on the ready stories');
    const firstPlain = order.findIndex(o => !o.tag), lastTag = order.map(o => o.tag).lastIndexOf(true);
    assert.ok(lastTag < firstPlain || firstPlain < 0, 'ready stories come first: ' + ids.join(','));
    const rest = order.filter(o => !o.tag).map(o => o.id); assert.deepEqual(rest, [...rest].sort(), 'book order kept inside each group');
    assert.equal(today, IDS[3], '"Truyện hôm nay" comes from the stories with games (s03 has pages but no games)');
    ok('library list: ready stories first, tagged "Có trò chơi", book order kept');
    await shot(h.page, 'sr-library-list-390');
    await layoutOk(h.page, 'list 390'); noErrors(h, 'list'); await h.context.close();
  }
  // ---- 2. self-stories failing: exactly today's library and today's story page ----
  if (want('plain')) for (const mode of ['404', '500', 'garbage', 'net']) {
    const h = await newPage(browser, base, makeSv({ selfStories: mode }));
    await openLibrary(h);
    const tags = await h.page.$$eval('.tag', ts => ts.map(t => t.textContent));
    assert.ok(!tags.includes('Có trò chơi'), mode + ': no game tag');
    const ids = await h.page.$$eval('#stories-grid .story-card', cs => cs.map(c => c.dataset.story));
    const today = await h.page.$eval('#today', e => e.dataset.story || '');
    assert.deepEqual(ids, IDS.filter(i => i !== today), mode + ': book order untouched');
    await openStoryPage(h, ids[1]);
    for (const id of ['path-card', 'path', 'path-top']) assert.ok(await h.page.$eval('#' + id, e => e.hidden), mode + ': no path ' + id);
    assert.ok(await h.page.$eval('.audio-panel', e => !e.hidden) && await h.page.$eval('#finish', e => !e.hidden) && await h.page.$eval('.reader-heading', e => !e.hidden), mode + ': the old audio panel, finish card and heading');
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    await h.page.click('#finish-btn'); await h.page.waitForFunction(() => /kim cương|Giỏi/.test(document.getElementById('finish-result').textContent));
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    assert.ok(await h.page.$eval('#finish-btn', b => b.disabled), mode + ': the old server keeps the finish button done after one listen (exactly as today)');
    noErrors(h, 'self-stories ' + mode); await h.context.close();
    ok('self-stories ' + mode + ': the library and the story page behave exactly as today');
  }
  if (want('plain')) {
    // a plain story (not in `ready`) and a ready story with NO code: today's page, old audio player and finish card
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    await openLibrary(h); await openStoryPage(h, IDS[2]);
    assert.ok(await h.page.$eval('#path-card', e => e.hidden) && await h.page.$eval('.audio-panel', e => !e.hidden) && await h.page.$eval('#finish', e => !e.hidden), 'a plain story keeps the old player and finish card');
    assert.ok(await h.page.$eval('#paper-panel', e => e.parentElement.id === 'reader-layout'), 'the book pages sit where they always did');
    await h.context.close();
    const h2 = await newPage(browser, base, makeSv(), { session: false });
    await openLibrary(h2); await openStoryPage(h2, PS);
    assert.ok(await h2.page.$eval('#path-card', e => e.hidden) && await h2.page.$eval('.audio-panel', e => !e.hidden), 'no code: today\'s story page, no path');
    await h2.context.close();
    ok('plain story and no-code visit: today\'s page unchanged (old audio player, finish card, book pages in place)');
  }
  // ---- 3. the path story: first visit ----
  if (want('path')) {
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    await openPath(h);
    const order = await h.page.evaluate(() => ['path-pic', 'path-title', 'path-listen', 'paper-panel', 'path-rows'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'order on the page: picture, title, listen, book pages, path: ' + order);
    assert.equal(await h.page.$eval('#path-title', e => e.textContent), TITLES[3]); assert.equal(await h.page.$eval('#path-pic', e => e.getAttribute('alt')), '');
    assert.deepEqual(await h.page.$eval('#path-pic', e => [e.getAttribute('width'), e.getAttribute('height')]), ['640', '360'], 'width and height set (no jump)');
    const rows = await rowsOf(h.page);
    assert.deepEqual(rows.map(r => [r.id, r.state]), [['listen', 'now'], ['pic', 'lock'], ['boss', 'lock'], ['fix_mem', 'lock'], ['wake', 'lock']], 'first visit: station 1 now, the rest locked');
    assert.equal(rows[0].btn, 'Nghe'); assert.ok(rows.slice(1).every(r => r.tag === 'DIV' && !r.href), 'locked rows have no link');
    assert.equal(await h.page.$eval('#path-count', e => e.textContent), '0/5 trạm');
    assert.equal(await h.page.$eval('#path-day', e => e.textContent), 'Hôm nay con đã nhận 0/200 💎');
    assert.match(await bodyText(h.page), /Thử 2 lần chưa qua thì trạm sau vẫn mở\. Trạm đã qua thì con chơi lại bao nhiêu lần cũng được\./);
    assert.equal(await h.page.$eval('#path-wallet-n', e => e.textContent), '370');
    for (const [sel, label] of [['.audio-panel', 'old audio panel'], ['#finish', 'finish card'], ['#play-card', 'games card']]) assert.ok(await h.page.$eval(sel, e => !e || e.hidden || getComputedStyle(e).display === 'none').catch(() => true), label + ' hidden');
    assert.equal(await h.page.$eval('#page-total', e => e.textContent), 'Trang 1 / 2', 'book pages with page buttons stay');
    assert.equal(await h.page.evaluate(() => window.__pdfCalls), 1, 'the scanned book is opened ONCE');
    assert.ok(!h.reqs.some(r => /a85|a100/.test(r.q)), 'the sound is not loaded before a tap: ' + h.reqs.map(r => r.url + r.q).join(' '));
    assert.ok(h.reqs.some(r => r.url === '/api/read2lead-self-asset' && /name=pic\.jpg/.test(r.q)), 'the picture is loaded with the page');
    ok('path story, first visit: order, five stations (1 now, 2-5 locked, no links), 0/5, day line, wallet, no sound/PDF loaded twice');
    await shot(h.page, 'sp-story-first-390'); await layoutOk(h.page, 'path first 390'); noErrors(h, 'path first');
    await h.context.close();
    for (const [w, season, tag] of [[1280, '2026-06-15T05:00:00Z', 'sp-story-first-1280'], [390, XMAS, 'sp-story-first-xmas-390'], [1280, XMAS, 'sp-story-first-xmas-1280']]) {
      const g = await newPage(browser, base, makeSv(), { size: { width: w, height: 900 }, season }); await openPath(g); await shot(g.page, tag); await layoutOk(g.page, tag); await g.context.close();
    }
  }
  // ---- 4. listening: the sound loads on tap, speed keeps the place, the end claims by itself ----
  if (want('listen')) {
    const sv = makeSv(); const h = await newPage(browser, base, sv, { season: XMAS });
    await openPath(h);
    const lab = () => h.page.$eval('#path-listen-label', e => e.textContent);
    await h.page.click('#path-listen'); await playingLabel(h.page);
    assert.match(await audioSrc(h.page), /name=a85\.mp3/, 'Chậm (a85) is the default'); assert.equal(await lab(), 'Dừng');
    assert.equal(h.reqs.filter(r => /a85/.test(r.q)).length, 1, 'the slow file is asked for once');
    await h.page.evaluate(() => { document.getElementById('story-audio').currentTime = 5; }); await sleep(500);
    await h.page.click('#path-listen'); await h.page.waitForFunction(() => document.getElementById('story-audio').paused && document.getElementById('path-listen-label').textContent === 'Nghe tiếp', null, { timeout: 5000 }).catch(() => {}); assert.equal(await lab(), 'Nghe tiếp', 'pause keeps the place: "Nghe tiếp"');
    const before = await h.page.evaluate(() => { const a = document.getElementById('story-audio'); return a.currentTime / a.duration; });
    await h.page.click('#path-speed [data-v="fast"]'); await h.page.waitForFunction(() => /a100/.test(document.getElementById('story-audio').getAttribute('src') || '') && document.getElementById('story-audio').readyState >= 1); await sleep(300);
    const after = await h.page.evaluate(() => { const a = document.getElementById('story-audio'); return a.currentTime / a.duration; });
    assert.ok(Math.abs(after - before) < 0.06, `changing speed keeps the same share of the story (${before.toFixed(2)} -> ${after.toFixed(2)})`);
    assert.equal(await h.page.$eval('#path-speed [data-v="fast"]', e => e.getAttribute('aria-pressed')), 'true');
    await shot(h.page, 'sp-story-half-390');
    ok('listen: the sound loads on tap (a85 default), pause = "Nghe tiếp", changing speed keeps the share of the story');
    // play to the end: the 10 claim themselves, station 2 opens, the wallet and the day line move, Christmas door message
    await h.page.evaluate(() => { const a = document.getElementById('story-audio'); a.playbackRate = 4; }); await h.page.click('#path-listen');
    await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 30000 });
    assert.equal(sv.completes.length, 1, 'one claim'); assert.match(await h.page.$eval('#path-say', e => e.textContent), /Mở cửa 5 của Lịch Giáng sinh!/);
    assert.equal(await states(h.page), 'done,now,lock,lock,lock'); assert.equal(await h.page.$eval('#path-count', e => e.textContent), '1/5 trạm');
    assert.equal(await h.page.$eval('#path-day', e => e.textContent), 'Hôm nay con đã nhận 10/200 💎'); assert.equal(await h.page.$eval('#path-wallet-n', e => e.textContent), '380');
    assert.ok(await h.page.$eval('#path-done', e => e.hidden), 'no extra button after a good claim');
    ok('listen to the end: the 10 diamonds are claimed by themselves, station 2 opens, 1/5, wallet 380, day 10/200, the Christmas door message shows');
    await shot(h.page, 'sp-story-done-390'); await layoutOk(h.page, 'path after listen 390');
    // replay: a short bit (seek to the end) pays nothing; a real playthrough (>= 70% played) claims again
    await h.page.evaluate(() => { const a = document.getElementById('story-audio'); a.playbackRate = 1; a.currentTime = a.duration - 0.6; });
    await h.page.waitForFunction(() => { const a = document.getElementById('story-audio'); if (a.currentTime < a.duration - 1) a.currentTime = a.duration - 0.6; return a.currentTime >= a.duration - 0.7 && !a.seeking; }, null, { timeout: 5000 });
    await h.page.click('#path-listen');
    await h.page.waitForFunction(() => document.getElementById('story-audio').ended, null, { timeout: 10000 }).catch(async e => { throw new Error('audio never ended: ' + JSON.stringify(await h.page.evaluate(() => { const a = document.getElementById('story-audio'); return { t: a.currentTime, d: a.duration, p: a.paused, e: a.ended, r: a.readyState, rate: a.playbackRate, err: a.error && a.error.code }; }))); }); await sleep(600);
    assert.equal(sv.completes.length, 1, 'ending without really playing 70% claims nothing');
    await h.page.evaluate(() => { document.getElementById('story-audio').currentTime = 0; }); await listenAll(h.page);
    await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent) && true); await sleep(300);
    assert.equal(sv.completes.length, 2, 'a real replay claims again'); assert.equal(sv.paid, 20);
    ok('replay: a short end pays nothing (70% rule); a real playthrough pays +10 again');
    sv.paid = 195; await h.page.evaluate(() => { const a = document.getElementById('story-audio'); a.currentTime = 0; }); await listenAll(h.page);
    await h.page.waitForFunction(() => /đủ 200/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
    assert.equal(await h.page.$eval('#path-say', e => e.textContent).then(t => t.split(' Mở cửa')[0]), 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!');
    assert.match(await h.page.$eval('#path-day', e => e.textContent), /đã nhận đủ 200/);
    await shot(h.page, 'sp-story-limit-390'); ok('listen over the limit: the exact limit sentence');
    noErrors(h, 'listen'); await h.context.close();
    // finished: all five done (1280, normal and Christmas)
    for (const [w, season, tag] of [[390, '2026-06-15T05:00:00Z', 'sp-story-finished-390'], [1280, '2026-06-15T05:00:00Z', 'sp-story-finished-1280'], [390, XMAS, 'sp-story-finished-xmas-390'], [1280, XMAS, 'sp-story-finished-xmas-1280']]) {
      const s2 = makeSv(); presetDone(s2, PS, { wake: { awake: [], voiced: [], np: 4, runs: 1, plays: 4 } });
      const g = await newPage(browser, base, s2, { size: { width: w, height: 900 }, season }); await openPath(g);
      assert.equal(await states(g.page), 'done,done,done,done,done'); assert.equal(await g.page.$eval('#path-count', e => e.textContent), '5/5 trạm'); await shot(g.page, tag); await g.context.close();
    }
    for (const [w, season, tag] of [[1280, '2026-06-15T05:00:00Z', 'sp-story-half-1280'], [390, XMAS, 'sp-story-half-xmas-390'], [1280, XMAS, 'sp-story-half-xmas-1280']]) {
      const s2 = makeSv(); s2.mine[PS] = { listens: 1, pic: 3, boss: 0, fix_mem: 0, plays: { pic: 1, boss: 0, fix_mem: 0 }, listened: true };
      const g = await newPage(browser, base, s2, { size: { width: w, height: 900 }, season }); await openPath(g); assert.equal(await states(g.page), 'done,done,now,lock,lock'); await shot(g.page, tag); await g.context.close();
    }
    { // station 5 done only because every picture woke (no voice, runs 0): a tick and "Kể lại", no +10💎; runs 1: +10💎
      const s3 = makeSv(); presetDone(s3, PS, { wake: { awake: [0, 1, 2, 3], voiced: [], np: 4, runs: 0, plays: 4 } });
      const g = await newPage(browser, base, s3); await openPath(g); let r5 = (await rowsOf(g.page))[4];
      assert.equal(r5.state, 'done'); assert.equal(r5.gem.trim(), '✓', 'no +10💎 when nothing was paid'); assert.equal(r5.btn.trim(), 'Kể lại');
      assert.equal(await g.page.$eval('#path-rows [data-station="wake"]', a => a.textContent.includes('Kể lại') && a.tagName === 'A' && !!a.getAttribute('href')), true, 'a way back in: "Kể lại"');
      await shot(g.page, 'sp-story-wake-unpaid-390'); await g.context.close();
      const s4 = makeSv(); presetDone(s4, PS, { wake: { awake: [], voiced: [], np: 4, runs: 1, plays: 4 } });
      const g2 = await newPage(browser, base, s4); await openPath(g2); r5 = (await rowsOf(g2.page))[4]; assert.equal(r5.gem.trim(), '+10💎 ✓'); await g2.context.close();
      ok('station 5 label: "✓" + "Kể lại" when the run was never paid (runs 0), "+10💎 ✓" when runs >= 1');
    }
    ok('finished (5/5) and half-way (2/5) story pages drawn at 390 and 1280, normal and Christmas');
  }
  // ---- 4b. a failed claim never blocks station 2; leaving the story stops the sound and drops a late answer ----
  if (want('claim')) {
    const sv = makeSv({ failComplete: 1 }); const h = await newPage(browser, base, sv);
    await openPath(h); await listenAll(h.page);
    await h.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 15000 });
    assert.equal(await h.page.$eval('#path-done', b => b.textContent), 'Thử lại'); assert.ok(await h.page.$eval('#path-done', b => !b.disabled && b.getBoundingClientRect().height >= 44));
    assert.equal(await states(h.page), 'done,now,lock,lock,lock', 'station 2 is open on this visit even though the claim failed');
    assert.ok(/Chưa gửi được|Con bấm thử lại/.test(await h.page.$eval('#path-say', e => e.textContent)), 'a Vietnamese message');
    assert.equal((await rowsOf(h.page))[0].gem.trim(), '✓', 'a failed claim shows no "+10💎" on station 1 (nothing was paid)');
    await h.page.click('#path-done'); await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
    assert.ok(await h.page.$eval('#path-done', b => b.hidden)); assert.equal(sv.completes.length, 1);
    assert.equal((await rowsOf(h.page))[0].gem.trim(), '+10💎 ✓', 'after the claim is paid, station 1 shows +10💎');
    ok('failed claim: "Thử lại" is visible and enabled, station 2 opens anyway, the retry pays');
    // leaving stops the sound
    await h.page.evaluate(() => { document.getElementById('story-audio').currentTime = 0; }); await h.page.click('#path-listen'); await playingLabel(h.page);
    await h.page.click('#path-back'); await h.page.waitForSelector('#catalogue:not([hidden])');
    assert.deepEqual(await h.page.evaluate(() => { const a = document.getElementById('story-audio'); return [a.paused, a.getAttribute('src')]; }), [true, null], 'leaving the story stops the sound');
    noErrors(h, 'claim'); await h.context.close();
    // a late claim answer after leaving writes nothing into the other story
    const sv2 = makeSv(); const g = await newPage(browser, base, sv2);
    await g.context.route('**/api/read2lead-library-complete', async route => { await sleep(1500); const b = JSON.parse(route.request().postData() || '{}'); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(complete(sv2, b.story_id)) }).catch(() => {}); });
    await openPath(g); await listenAll(g.page); await g.page.click('#path-back'); await g.page.waitForSelector('#catalogue:not([hidden])');
    await openStoryPage(g, IDS[1]); await g.page.waitForSelector('#path-rows .st'); await sleep(2200);
    assert.equal(await states(g.page), 'now,lock,lock,lock,lock', 'a late answer of the first story does not touch the second'); assert.equal(await g.page.$eval('#path-say', e => e.hidden), true);
    ok('leaving the story drops a late claim answer'); await g.context.close();
  }
  // ---- 5. locked direct link, one star twice, the next station ----
  if (want('unlock')) {
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    await h.page.goto(`${base}/read2lead/homework?story=${PG}&play=boss`); await h.page.waitForURL(/\/read2lead\/library\?story=c1-b01-s02/, { timeout: 20000 });
    await h.page.waitForSelector('#reader:not([hidden])'); assert.equal(await h.page.$eval('#path-title', e => e.textContent), TITLES[1], 'a locked station sends the child back to the story');
    await h.page.goto(`${base}/read2lead/homework?story=${PG}&play=wake`); await h.page.waitForURL(/\/read2lead\/library\?story=/, { timeout: 20000 });
    ok('a direct link to a locked station (boss, wake) goes back to the story page');
    // listened, pic once at 1 star: boss still locked; a second try (1 star again) opens it
    sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
    const w1 = await startAndFinish(h, PG, 'pic', { wrongN: 2 }); let wv = await winView(h.page);
    assert.equal(w1.stars, 1, '2 wrong taps leave 1 heart = 1 star');
    assert.deepEqual([wv.next.show, wv.again.sun, wv.again.show], [false, true, true], '1 star, first try: no next station, the yellow button is "Chơi lại"'); assert.match(wv.back, /^\/read2lead\/library\?story=c1-b01-s02/, '"Về truyện" stays');
    await shot(h.page, 'sp-win-first-try-390');
    const w2 = await startAndFinish(h, PG, 'pic', { wrongN: 2 }); wv = await winView(h.page);
    assert.equal(w2.stars, 1);
    assert.deepEqual([wv.next.show, wv.next.sun, wv.next.text], [true, true, 'Trạm tiếp →'], 'tried twice, not passed: the next station opens and the yellow button goes to it'); assert.match(wv.next.href, /play=boss/); assert.equal(wv.again.sun, false);
    assert.equal(wv.hint, '', 'no "Đạt 3★" hint'); assert.ok(!HOMEWORDS.test(wv.text), 'nothing about homework: ' + (wv.text.match(HOMEWORDS) || [])[0]);
    assert.match(await h.page.$eval('#hp-step', e => e.textContent), /^Trạm 2/);
    await shot(h.page, 'sp-win-next-390'); await layoutOk(h.page, 'win 390', { tapSel: '#hp-win a, #hp-win button' });
    ok('1 star twice: the second try opens station 3; the pop-up goes to it (yellow) or offers "Chơi lại"; "Trạm 2" in the game');
    await h.page.click('#hp-wnext'); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    assert.match(await h.page.$eval('#hp-step', e => e.textContent), /^Trạm 3/, 'boss is station 3');
    noErrors(h, 'unlock'); await h.context.close();
    // state call failing: the game opens
    const g = await newPage(browser, base, makeSv({ selfStories: '500' })); await openGame(g, PG, 'boss'); assert.equal((await st(g.page)).stage, 'intro', 'with no state the game opens (never a dead end)'); await g.context.close();
    ok('state call failing: the locked game opens instead of a dead end');
  }
  // ---- 6. the games, the win pop-up, back to the same story ----
  if (want('games')) {
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
    await openLibrary(h); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st');
    await h.page.click('#path-rows .st[data-station="pic"]');
    await h.page.waitForURL(/\/read2lead\/homework\?story=c1-b01-s02&play=pic/);
    await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    const t0 = await bodyText(h.page); assert.ok(!HOMEWORDS.test(t0), 'nothing about homework on the intro screen: ' + (t0.match(HOMEWORDS) || [])[0]);
    assert.ok(!/homework|bài tập/i.test(await h.page.title()), 'title: ' + await h.page.title());
    const exit = await h.page.$eval('#hp-exit', a => a.getAttribute('href')); assert.match(exit, /^\/read2lead\/library\?story=c1-b01-s02/);
    await shot(h.page, 'sr-game-intro-390'); await layoutOk(h.page, 'game intro 390');
    ok('a station row opens the game at /read2lead/homework?story=&play=, "Trạm 2", nothing about homework, exit goes to the library story');
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000); await shot(h.page, 'sr-game-play-390');
    const w1 = await startAndFinish(h, PG, 'pic', { wrongN: 1 }); let wv = await winView(h.page);
    assert.ok(w1.stars >= 2); assert.equal(sv.plays.at(-1).story_id, PG); assert.equal(sv.plays.at(-1).game, 'pic'); assert.ok(!('task_id' in sv.plays.at(-1)));
    assert.ok(/^\+?(10|15)$/.test(wv.gem), 'diamonds as the server says: ' + wv.gem); assert.equal(wv.hint, '', 'no hint');
    assert.deepEqual([wv.next.show, wv.next.sun, wv.next.text], [true, true, 'Trạm tiếp →']); assert.match(wv.next.href, /play=boss/);
    ok('win pop-up (passed): server diamonds, yellow next station, back to the story, no hint, no homework words');
    await startAndFinish(h, PG, 'boss'); wv = await winView(h.page); assert.match(wv.next.href, /play=fix_mem/); ok('boss plays; next is station 4');
    if (!quick) {
      await startAndFinish(h, PG, 'fix_mem'); wv = await winView(h.page);
      assert.match(wv.next.href, /play=wake/); assert.equal(wv.next.text, 'Trạm tiếp →'); assert.ok(wv.back, '"Về truyện" stays');
      ok('fix_mem passes: the pop-up goes on to Wake the Story (station 5)');
    }
    await h.page.goto(libUrl(base, `?story=${PG}`)); await h.page.waitForSelector('#reader:not([hidden])'); await h.page.waitForSelector('#path-rows .st'); await sleep(250);
    assert.equal(await h.page.$eval('#path-title', e => e.textContent), TITLES[1], 'back from a game opens the same story');
    const rows = await rowsOf(h.page); assert.ok(rows[1].state === 'done' && rows[1].stars === 1 && /✓/.test(rows[1].gem), 'after playing: stars and a tick on the row');
    ok('after playing: the same story, stars + tick on the passed rows, counter moved'); noErrors(h, 'games'); await h.context.close();
  }
  // ---- 7. code on the address: carried to the game and back ----
  if (want('code')) {
    const sv = makeSv(); const h = await newPage(browser, base, sv, { session: false });
    await openLibrary(h, `?code=${CODE}`); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st');
    const href = await h.page.$eval('#path-rows .st[data-station="listen"]', e => e.tagName); assert.equal(href, 'DIV');
    sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
    await openLibrary(h, `?code=${CODE}`); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st[data-station="pic"][href]');
    assert.match(await h.page.$eval('#path-rows .st[data-station="pic"]', a => a.getAttribute('href')), /code=R2L-PUBLIC1/);
    await h.page.click('#path-rows .st[data-station="pic"]'); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    const exit = await h.page.$eval('#hp-exit', a => a.getAttribute('href')); assert.match(exit, /story=c1-b01-s02/); assert.match(exit, /code=R2L-PUBLIC1/);
    await h.page.click('#hp-exit'); await h.page.waitForSelector('#reader:not([hidden])');
    assert.equal(await h.page.$eval('#path-title', e => e.textContent), TITLES[1]); assert.equal(await h.page.$eval('#path-card', e => e.hidden), false);
    ok('?code= in the address: carried to the game and back; the same story opens as a path story'); noErrors(h, 'code'); await h.context.close();
  }
  // ---- 8. failures: pack 404, send fails, daily limit at the end of a game ----
  if (want('fail')) {
    {
      const sv = makeSv({ packOk: false }); const h = await newPage(browser, base, sv);
      sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
      await openGame(h, PG, 'pic'); const t = await bodyText(h.page);
      assert.match(t, /Truyện này chưa có trò chơi/); assert.ok(!HOMEWORDS.test(t.replace(/Truyện này chưa có trò chơi/, '')), 'not-ready screen has no homework words');
      assert.equal(await h.page.$eval('#hp-gback', a => a.textContent), 'Về truyện'); assert.match(await h.page.$eval('#hp-gback', a => a.getAttribute('href')), /^\/read2lead\/library\?story=/);
      await shot(h.page, 'sr-game-notready-390'); await layoutOk(h.page, 'not ready 390'); ok('pack 404: Vietnamese, a way back to the story'); await h.context.close();
    }
    {
      const sv = makeSv({ failPlay: 1 }); const h = await newPage(browser, base, sv); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
      await startAndFinish(h, PG, 'pic'); let wv = await winView(h.page);
      const lay = await h.page.evaluate(() => { const r = document.getElementById('hp-wretry'), b = document.querySelector('.hp-win__btns'); return { before: !!(r.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), sun: r.classList.contains('hp-btn--sun'), nextSun: document.getElementById('hp-wnext').classList.contains('hp-btn--sun'), h: r.getBoundingClientRect().height }; });
      assert.deepEqual([lay.before, lay.sun, lay.nextSun], [true, true, false], 'failed send: "Thử lại" is the yellow button on top, the way out is plain'); assert.ok(lay.h >= 44);
      assert.ok(wv.retry, '"Thử lại" offered'); assert.equal(wv.again.show, false, '"Chơi lại" hidden while the send failed'); assert.match(wv.save, /Sao của con vẫn ở đây/); assert.ok(wv.stars >= 1, 'the stars stay on screen');
      assert.equal(await h.page.$eval('#hp-wretry', b => b.textContent), 'Thử lại'); await shot(h.page, 'sr-win-sendfail-390');
      await h.page.click('#hp-wretry'); await h.page.waitForFunction(() => /Đã lưu/.test(document.getElementById('hp-wsave').textContent));
      wv = await winView(h.page); assert.ok(!wv.retry && wv.stars >= 1); assert.ok(wv.gem, 'diamonds shown after the retry');
      assert.ok(wv.next.sun && wv.next.show, 'after a good retry the normal pop-up is back (yellow next station)');
      ok('sending fails at the end: stars stay, "Thử lại" works'); await h.context.close();
    }
    {
      const sv = makeSv({ paid: 200 }); const h = await newPage(browser, base, sv); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
      await startAndFinish(h, PG, 'pic'); const wv = await winView(h.page);
      assert.equal(wv.gem, ''); assert.equal(wv.hint, 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!'); assert.ok(wv.stars >= 1);
      await shot(h.page, 'sr-win-limit-390'); ok('daily limit at the end of a game: stars saved, the limit sentence, no diamonds'); await h.context.close();
    }
  }
  // ---- 9. the retell (Wake the Story) in self mode, with a fake microphone ----
  if (want('wake') && !skipWake) {
    // 9a. the whole path to the retell: listen, three games, then the four pictures, paid once, a fresh run
    {
      const sv = makeSv(); const h = await newPage(browser, base, sv, { size: { width: 390, height: 844 } });
      await openPath(h, PG); await listenAll(h.page);
      await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
      for (const g of quick ? ['pic'] : ['pic', 'boss', 'fix_mem']) await startAndFinish(h, PG, g);
      if (quick) { presetDone(sv, PG); }
      await openWake(h, PG);
      const inApp = await h.page.$$eval('.wk-notice', n => n.length); assert.equal(inApp, 0, 'no in-app notice in a normal browser');
      const start = await h.page.evaluate(() => document.getElementById('wk').innerText);
      assert.match(start, /Về truyện/); assert.ok(!HOMEWORDS.test(start.replace(/Về truyện/g, '')), 'the retell start screen has no homework words: ' + (start.match(HOMEWORDS) || [])[0]);
      assert.equal(await h.page.$eval('.wk-back', a => a.getAttribute('href')).then(x => x.startsWith('/read2lead/library?story=')), true, 'back goes to the story');
      await shot(h.page, 'sp-retell-start-390'); await layoutOk(h.page, 'retell start 390', { tapSel: '#wk a, #wk button' });
      await drive(h, { stop: ['all'] });
      const s = await st(h.page); assert.deepEqual([s.awake.length, s.voiced.length], [4, 4]);
      await poll(h.page, () => window.__state().pending === 0 && window.__state().awarded > 0, null, 15000);
      const endText = await h.page.evaluate(() => document.getElementById('wk').innerText);
      assert.match(endText, /Con đã kể lại cả truyện bằng giọng của con!/); assert.match(endText, /\+10 kim cương!/); assert.ok(!/Quay video|thầy Felix/i.test(endText), 'no video, no teacher: ' + endText);
      const btns = await h.page.$$eval('#wk .wk-screen a, #wk .wk-screen button', b => b.map(x => ({ t: x.textContent.trim(), sun: x.classList.contains('wk-btn--sun'), h: Math.round(x.getBoundingClientRect().height) })));
      assert.ok(btns.some(b => b.t === 'Về truyện' && b.sun && b.h >= 44) && btns.some(b => b.t === 'Kể lại lần nữa' && b.h >= 44), 'yellow "Về truyện" and a second button "Kể lại lần nữa": ' + JSON.stringify(btns));
      await shot(h.page, 'sp-retell-end-paid-390'); await layoutOk(h.page, 'retell end 390', { tapSel: '#wk a, #wk button' });
      const wk = selfPosts(h).filter(p => true); assert.equal(sv.plays.filter(p => p.event === 'wake').length, 4, 'four wake events');
      assert.ok(sv.plays.filter(p => p.event === 'wake').every(p => p.story_id === PG && !('task_id' in p) && p.voiced === true && p.code === CODE), 'events carry story_id');
      assert.ok(sv.says.length >= 12 && sv.says.every(x => x.story_id === PG && x.task_id === undefined && x.wavInside && /^multipart\/form-data/.test(x.ct)), 'the scorer gets story_id and a WAV: ' + sv.says.length);
      assert.equal(wakeRoutes(h).length, 0, 'no homework route is ever called');
      assert.equal(await h.page.evaluate(() => window.__gum.length), 1, 'ONE getUserMedia for the visit');
      const paidBefore = sv.paid; assert.equal(sv.wakeState[PG].runs, 1); assert.equal(sv.wakeState[PG].awake.length, 0, 'the server emptied the stored lists');
      ok('whole path to the retell: listen -> pic -> boss -> fix_mem -> wake (4 pictures) paid once; end screen "Con đã kể lại cả truyện bằng giọng của con!", +10, "Về truyện" yellow + "Kể lại lần nữa"; self routes only');
      await h.page.click('[data-act=newrun]'); await poll(h.page, () => window.__state().screen === 'start', null, 8000);
      const s2 = await st(h.page); assert.deepEqual([s2.awake.length, s2.voiced.length, s2.awarded], [0, 0, 0], '"Kể lại lần nữa" starts a fresh run locally');
      assert.match(await h.page.$eval('#wk', e => e.innerText), /4 bức tranh đang ngủ/); assert.equal(sv.paid, paidBefore);
      ok('"Kể lại lần nữa": a fresh run starts (all pictures asleep, nothing paid yet)');
      await h.page.goto(libUrl(base, `?story=${PG}`)); await h.page.waitForSelector('#path-rows .st'); await sleep(300);
      assert.equal(await states(h.page), 'done,done,done,done,done'); assert.equal(await h.page.$eval('#path-count', e => e.textContent), '5/5 trạm');
      noErrors(h, 'whole path'); await h.context.close();
    }
    // 9b. a one-picture retell: second run paid, daily limit, 195 pays 5, scorer 503, skipped picture repaired
    const mini = async (o, body) => { const sv = makeSv({ mini: true, ...o }); presetDone(sv, PG); const h = await newPage(browser, base, sv); try { await openWake(h); await body(h, sv); } finally { await h.context.close(); } };
    await mini({}, async (h, sv) => {
      await drive(h); await poll(h.page, () => window.__state().pending === 0 && window.__state().awarded > 0, null, 15000);
      assert.equal(sv.paid, 10); await h.page.click('[data-act=newrun]'); await poll(h.page, () => window.__state().screen === 'start', null, 8000);
      await drive(h); await poll(h.page, () => window.__state().pending === 0 && window.__state().awarded > 0, null, 15000);
      assert.equal(sv.paid, 20, 'a second run pays again'); assert.equal(sv.wakeState[PG].runs, 2);
      ok('second run: "Kể lại lần nữa" then a whole run pays 10 again');
    });
    await mini({ paid: 195 }, async (h, sv) => {
      await drive(h); await poll(h.page, () => window.__state().pending === 0, null, 15000);
      assert.equal(sv.paid, 200, '195 paid: the run pays 5'); const t = await h.page.$eval('#wk', e => e.innerText); assert.match(t, /\+5 kim cương!/);
    });
    await mini({ paid: 200 }, async (h, sv) => {
      assert.equal((await st(h.page)).canEarn, false, 'the day is full: no 💎 promised'); assert.ok(!/10 ?💎|10 kim cương/.test(await h.page.$eval('#wk', e => e.innerText)), 'the start screen promises no 💎');
      await drive(h); await poll(h.page, () => window.__state().pending === 0, null, 15000);
      const t = await h.page.$eval('#wk', e => e.innerText);
      assert.match(t, /Hôm nay con đã nhận đủ 200 💎\. Con vẫn chơi và nghe tiếp được nhé!/); assert.ok(!/\+\d+ kim cương!/.test(t) && !/kim cương\./.test(t.replace(/đủ 200 💎/, '')), 'no promise of 💎 at the limit: ' + t);
      assert.equal(sv.wakeState[PG].runs, 1, 'at the limit the run still counts'); assert.equal(sv.paid, 200);
      await shot(h.page, 'sp-retell-end-limit-390'); ok('195 pays 5; at the limit the run still counts, pays 0, the limit sentence shows and no 💎 is promised');
    });
    await mini({ say: async () => ({ status: 503, body: { ok: false, error: 'scorer_unavailable' } }) }, async (h, sv) => {
      let sawOff = false;
      await drive(h, { hooks: { result: async s => {
        if (!sawOff) { sawOff = true; const t = await h.page.$eval('#wk', e => e.innerText); assert.match(t, /Minny chưa nghe được/);
          const b = await h.page.$$eval('#wk [data-act]', bs => bs.map(x => ({ a: x.dataset.act, off: x.disabled, h: Math.round(x.getBoundingClientRect().height) }))); assert.ok(b.some(x => x.a === 'next' && !x.off && x.h >= 44), 'a visible, enabled button moves on: ' + JSON.stringify(b)); await shot(h.page, 'sp-retell-503-390'); } return false; } } });
      await poll(h.page, () => window.__state().pending === 0, null, 15000); assert.equal(sv.wakeState[PG].runs, 1, 'a scorer that is down never counts against the child');
      ok('scorer 503: "Minny chưa nghe được" with an enabled "Tiếp" button; the run still finishes and pays');
    });
    // microphone refused: a Vietnamese message, a retry and a skip; the picture is woken without a voice
    { const sv = makeSv({ mini: true }); presetDone(sv, PG); const h = await newPage(browser, base, sv, { gum: 'denied' }); await openWake(h);
      await drive(h, { stop: ['cant', 'all'] }); let s = await st(h.page); assert.equal(s.micIssue, 'denied');
      const t = await h.page.$eval('#wk', e => e.innerText); assert.match(t, /Micro đang bị chặn/);
      const b = await h.page.$$eval('#wk [data-act]', bs => bs.map(x => ({ a: x.dataset.act, off: x.disabled, h: Math.round(x.getBoundingClientRect().height) }))); assert.ok(b.some(x => x.a === 'retry' && !x.off && x.h >= 44) && b.some(x => x.a === 'skip' && !x.off && x.h >= 44), 'retry and skip are visible and enabled: ' + JSON.stringify(b));
      await shot(h.page, 'sp-retell-micoff-390');
      await h.page.click('[data-act=skip]'); await drive(h, { stop: ['all'], onCant: 'skip' }); await poll(h.page, () => window.__state().pending === 0, null, 15000);
      const t2 = await h.page.$eval('#wk', e => e.innerText); assert.match(t2, /Còn tranh 1 thôi!/); assert.match(t2, /Nói lại tranh 1/); assert.ok(/Về truyện/.test(t2));
      assert.equal(sv.paid, 0, 'a picture woken without a voice pays nothing'); assert.equal(sv.plays.filter(p => p.event === 'wake')[0].voiced, false);
      assert.equal(await h.page.$$eval('#wk a[href*="library"]', a => a.length), 1, '"Về truyện" is a link back to the story');
      await shot(h.page, 'sp-retell-end-missing-390'); await layoutOk(h.page, 'retell missing 390', { tapSel: '#wk a, #wk button' });
      ok('microphone refused: Vietnamese message, retry + skip enabled, the picture wakes without a voice, pays 0, the end card offers "Nói lại tranh 1" and "Về truyện"'); noErrors(h, 'mic denied'); await h.context.close(); }
    // a picture awake but never voiced (the server holds it): the end card, then repaired with the voice
    { const sv = makeSv({ mini: true, wakeState: { [PG]: { awake: [0], voiced: [], np: 1, runs: 0, plays: 1 } } }); presetDone(sv, PG); const h = await newPage(browser, base, sv);
      await h.page.goto(`${base}/read2lead/homework?story=${PG}&play=wake`); await poll(h.page, () => window.__state && window.__state().screen === 'all', null, 40000);
      const t = await h.page.$eval('#wk', e => e.innerText); assert.match(t, /Còn tranh 1 thôi!/); assert.match(t, /Nói lại tranh 1 · 10💎/);
      await h.page.click('[data-act=redo]'); await drive(h, { stop: ['all'] }); await poll(h.page, () => window.__state().pending === 0 && window.__state().awarded > 0, null, 15000);
      assert.equal(sv.paid, 10, 'repaired with the voice: the run pays'); assert.match(await h.page.$eval('#wk', e => e.innerText), /Con đã kể lại cả truyện bằng giọng của con!/);
      ok('skipped picture: the half-done run is picked up, "Nói lại tranh 1 · 10💎" repairs it, the run then pays'); noErrors(h, 'repair'); await h.context.close(); }
    // the in-app browser notice shows in self mode too
    { const sv = makeSv({ mini: true }); presetDone(sv, PG); const h = await newPage(browser, base, sv, { ua: 'Mozilla/5.0 (Linux; Android 12) Zalo/22.1' }); await openWake(h);
      assert.equal(await h.page.$$eval('.wk-notice', n => n.length), 1, 'the Zalo notice'); assert.match(await h.page.$eval('.wk-notice', e => e.innerText), /Zalo/); ok('the in-app browser notice (Zalo) shows on the retell in self mode'); await h.context.close(); }
    // a wake event refused / lost: "Lưu lại" and a way back
    { const sv = makeSv({ mini: true, wakeFail: 99 }); presetDone(sv, PG); const h = await newPage(browser, base, sv); await openWake(h);
      await drive(h, { stop: ['all'] }); await poll(h.page, () => window.__state().pending > 0 && !window.__state().saving, null, 15000);
      const t = await h.page.$eval('#wk', e => e.innerText); assert.match(t, /Chưa lưu được\. Con bấm “Lưu lại” nhé\./); assert.ok(/Về truyện/.test(t), 'a way on');
      sv.wakeFail = 0; await h.page.click('[data-act=save]'); await poll(h.page, () => window.__state().pending === 0, null, 15000); assert.equal(sv.paid, 10);
      ok('events not saved: "Lưu lại" retries and pays; "Về truyện" is always there'); await h.context.close(); }
    // the scorer hanging for ever: "Minny chưa nghe được" after the 8 s, still a button on
    // (covered by the 503 case above; the 8 s timer itself is asserted by tests/read2lead-osad-wake.test.mjs)
  }
  // ---- 10. failures on the story page: picture 404, both sounds failing, library recording as the second way ----
  if (want('assets')) {
    { const sv = makeSv({ assetFail: ['pic.jpg'] }); const h = await newPage(browser, base, sv); await openPath(h);
      assert.equal(await h.page.$eval('#path-pic', e => e.hidden), true, 'a missing picture: the frame disappears'); assert.equal(await states(h.page), 'now,lock,lock,lock,lock'); assert.ok(await h.page.$eval('#path-listen', b => !b.disabled));
      await shot(h.page, 'sp-story-nopic-390'); ok('picture 404: the frame disappears, the rest of the page works'); noErrors(h, 'picture 404'); await h.context.close(); }
    { const sv = makeSv({ assetFail: ['a85.mp3', 'a100.mp3'] }); const h = await newPage(browser, base, sv); await openPath(h);
      await h.page.click('#path-listen'); await h.page.waitForFunction(() => /library-media/.test(document.getElementById('story-audio').getAttribute('src') || ''), null, { timeout: 10000 });
      await h.page.waitForFunction(() => !document.getElementById('story-audio').paused || document.getElementById('story-audio').currentTime > 0, null, { timeout: 10000 });
      ok('the story\'s own sound failing: the library recording plays instead'); await h.context.close(); }
    { const sv = makeSv({ assetFail: ['a85.mp3', 'a100.mp3'], libAudioFail: true }); const h = await newPage(browser, base, sv);
      await h.page.clock.install(); await openPath(h);
      await h.page.click('#path-listen'); await h.page.waitForFunction(() => /Chưa nghe được truyện/.test(document.getElementById('path-note').textContent), null, { timeout: 10000 });
      assert.equal(await h.page.$eval('#path-done', e => e.hidden), true, 'not before 60 s');
      await h.page.clock.fastForward(61000); await h.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 5000 });
      assert.equal(await h.page.$eval('#path-done', e => e.textContent), 'Con nghe xong rồi!'.replace('nghe', 'đọc'));
      await h.page.click('#path-done'); await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 10000 });
      assert.equal(await states(h.page), 'done,now,lock,lock,lock'); await shot(h.page, 'sp-story-nosound-390');
      ok('both sounds failing: a Vietnamese note, after 60 s "Con đọc xong rồi!" claims the 10 and opens station 2'); noErrors(h, 'no sound'); await h.context.close(); }
    { const sv = makeSv({ assetFail: ['pic.jpg'] }); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true }; const h = await newPage(browser, base, sv);
      await openGame(h, PG, 'pic'); assert.equal((await st(h.page)).stage, 'load_error'); const b = await h.page.$$eval('#hp-gload button, #hp-gload a', e => e.filter(x => !x.hidden).map(x => x.textContent.trim()));
      assert.ok(b.includes('Thử lại') && b.includes('Về truyện'), 'the game load fails: Thử lại + Về truyện: ' + b); ok('picture 404 in a game: "Chưa tải được truyện" with "Thử lại" and "Về truyện"'); await h.context.close(); }
  }
  // ---- 11. an old server (no plays, no listened, no wake): the new page still works ----
  if (want('old')) {
    const sv = makeSv({ oldServer: true }); sv.mine[PG] = { listens: 1, pic: 2, boss: 0, fix_mem: 0 };
    const h = await newPage(browser, base, sv); await openPath(h, PG);
    assert.equal(await states(h.page), 'done,done,now,lock,lock', 'old record: listens>0 = listened, best 2 = passed');
    await startAndFinish(h, PG, 'boss'); const wv = await winView(h.page); assert.ok(wv.next.show || wv.again.sun, 'the pop-up has a way on');
    await h.page.goto(libUrl(base, `?story=${PG}`)); await h.page.waitForSelector('#path-rows .st'); noErrors(h, 'old server');
    ok('old server (no plays/listened/wake): the path reads best>0 as played and listens>0 as listened; games and pop-up work; no error page'); await h.context.close();
    const g = await newPage(browser, base, makeSv({ oldServer: true, mini: true })); presetDone(g.sv, PG); await openWake(g);
    await drive(g, { stop: ['all'] }); await poll(g.page, () => window.__state().pending > 0 && !window.__state().saving, null, 20000);
    const t = await g.page.$eval('#wk', e => e.innerText); assert.ok(/Lưu lại/.test(t) && /Về truyện/.test(t), 'the retell is unavailable on the old server: no error page, a way back: ' + t.slice(0, 200));
    ok('old server: the retell opens, says nothing English, and "Về truyện" is there ("Lưu lại" while the old server cannot take the events)'); await g.context.close();
  }
  // ---- 12. public page; gifts; board; home ----
  if (want('misc')) {
    {
      const h = await newPage(browser, base, makeSv());
      await h.page.goto(`${base}/read2lead/gifts?code=${CODE}`); await h.page.waitForSelector('#gifts-closed:not(.hidden)', { timeout: 15000 });
      assert.equal(await h.page.$eval('#gifts-closed-text', e => e.textContent), 'Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé.');
      assert.match(await h.page.$eval('#gifts-closed-home', a => a.getAttribute('href')), /^\/read2lead\?code=/);
      assert.ok(await h.page.$eval('#gifts-shell', e => e.classList.contains('hidden')), 'no shop shown'); await shot(h.page, 'sr-gifts-closed-390'); await layoutOk(h.page, 'gifts closed 390');
      ok('gifts page for a public child: the sentence and a button home'); noErrors(h, 'gifts'); await h.context.close();
    }
    for (const w of [390, 1280]) {
      const h = await newPage(browser, base, makeSv(), { session: false, size: { width: w, height: w > 600 ? 900 : 844 } });
      await h.page.goto(`${base}/read2lead`); await h.page.waitForSelector('#home-entry:not([hidden])', { timeout: 15000 });
      const t = await h.page.$eval('#home-entry', e => e.innerText);
      for (const s of ['Mỗi câu chuyện 3 bước:', 'Nghe truyện', 'Con đọc và nghe truyện tiếng Anh.', 'Vượt thử thách', 'Chọn tranh, đánh Boss, sửa truyện, rồi kể lại truyện.', 'Nhận kim cương', 'Con chơi lại bao nhiêu lần cũng được.', 'Khi con kể lại truyện, máy nghe để chấm sao. Read2Lead không lưu giọng nói của con.']) assert.ok(t.includes(s), s);
      assert.ok(!/Trả lời Minny|Kể qua tranh|luyện nói|Chơi 3 trò chơi/i.test(t), 'no old steps on the public page');
      const hasKey = await h.page.$('#signup-card') !== null, jumps = await h.page.$$eval('.ph-jump a, a.ph-jump', as => as.map(a => ({ t: a.textContent.trim(), href: a.getAttribute('href'), sun: a.classList.contains('r2l-btn-sun') })));
      if (hasKey) {
        assert.deepEqual(jumps, [{ t: 'Tạo mã miễn phí ↓', href: '#signup-card', sun: true }, { t: 'Nhập mã ↓', href: '#home-code', sun: false }], 'sign-up first and yellow, code second and plain');
        assert.ok(await h.page.$eval('#signup-card', e => !e.closest('[hidden]')));
      } else assert.deepEqual(jumps, [{ t: 'Nhập mã ↓', href: '#home-code', sun: true }], 'without the key: as today');
      if (w === 390) console.log('   (public hero built ' + (hasKey ? 'WITH' : 'WITHOUT') + ' the sign-up card)');
      await shot(h.page, 'sp-public-' + w); if (w === 390) await shot(h.page, 'sr-public-390' + (hasKey ? '-signup' : ''));
      await layoutOk(h.page, 'public ' + w, { ignore: '.ph-gender-opt input, #signup-turnstile *, label.r2l-lab' }); noErrors(h, 'public'); await h.context.close();
    }
    ok('public page at 390 and 1280: the new steps ("Vượt thử thách"), the parent line, the old promises gone');
    {
      const h = await newPage(browser, base, makeSv());
      await h.page.goto(`${base}/admin/osad-board?class=c1`); await h.page.waitForSelector('button.kid', { timeout: 15000 });
      const lines = await h.page.$$eval('td.nm .selfread', e => e.map(x => x.textContent)); assert.deepEqual(lines, ['Tự đọc: 4 truyện', 'Tự đọc: 0 truyện', 'Tự đọc: 0 truyện']);
      await shot(h.page, 'sr-board-390'); ok('class board: "Tự đọc: n truyện" on each kid row (a missing count reads 0)'); await h.context.close();
    }
  }
  // ---- 12b. the home of a child outside the class (gifts closed): the library is the one yellow button ----
  if (want('home')) {
    let lessonAsks = 0;
    for (const w of [360, 390, 414, 1280]) {
      const h = await newPage(browser, base, makeSv({ giftsOpen: false, name: 'Ngọc Anh' }), { size: { width: w, height: w >= 1024 ? 900 : 844 }, season: XMAS });
      await h.page.route('**/api/**lesson-assign**', r => { lessonAsks++; return r.abort(); });
      await h.page.goto(`${base}/read2lead`); await h.page.waitForSelector('#home-ready:not([hidden])', { timeout: 15000 }); await sleep(300);
      const v = await h.page.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none'; };
        const bubbles = ['home-bubble', 'home-bubble-phone'].map(id => document.getElementById(id)).filter(e => e && !e.hidden && getComputedStyle(e).display !== 'none');
        const name = document.getElementById('home-name').getBoundingClientRect(), b = bubbles[0] && bubbles[0].getBoundingClientRect();
        return { state: document.getElementById('home-ready').dataset.homeState, library: vis('home-library'), open: vis('home-open'), map: vis('home-map'), libA: vis('home-lib'), libB: vis('home-lib-b'), zz: vis('home-zz'),
          head: document.getElementById('home-heading').textContent, sub: document.getElementById('home-instruction').textContent, label: document.getElementById('home-library').textContent.trim(), bubble: bubbles.map(e => e.textContent), cal: document.getElementById('home-cal-lead').textContent,
          overlap: !!b && !(b.left >= name.right - 1 || b.right <= name.left + 1 || b.top >= name.bottom - 1 || b.bottom <= name.top + 1) };
      });
      assert.equal(await h.page.evaluate(() => [!document.getElementById('home-cover').hidden, document.getElementById('home-nostory-tile').hidden].join()), 'true,true', 'landscape picture, no dashed tile');
      assert.equal(v.state, 'public'); assert.ok(v.library && !v.open && !v.map && !v.libA && !v.libB, 'one library button, no old map, no duplicate link');
      assert.equal(v.head, 'Hôm nay mình nghe truyện nhé!'); assert.equal(v.sub, 'Nghe truyện, vượt thử thách và nhận kim cương.'); assert.ok(v.label.startsWith('Mở thư viện'));
      assert.ok(!v.zz, 'companion awake'); assert.ok(v.bubble.includes('Mình nghe truyện nhé!'), 'bubble ' + v.bubble);
      assert.equal(v.cal, 'Nghe hết'); if (w < 720) assert.ok(!v.overlap, 'the bubble must not cover the name at ' + w);
      await layoutOk(h.page, 'public home ' + w);
      if (w !== 414) await shot(h.page, w === 1280 ? 'sr-home-public-1280' : 'sr-home-public-' + w);
      noErrors(h, 'public home ' + w); await h.context.close();
    }
    assert.equal(lessonAsks, 0, 'a public child never asks for the old lesson');
    const c = await newPage(browser, base, makeSv({ name: 'Ngọc Anh', giftsOpen: true }), { size: { width: 390, height: 844 } });
    await c.page.goto(`${base}/read2lead`); await c.page.waitForSelector('#home-ready:not([hidden])', { timeout: 15000 });
    const cv = await c.page.evaluate(() => ({ state: document.getElementById('home-ready').dataset.homeState, open: !document.getElementById('home-open').hidden, map: !document.getElementById('home-map').hidden, lead: document.getElementById('home-cal-lead').textContent }));
    assert.deepEqual({ state: cv.state, open: cv.open, map: cv.map }, { state: 'first-visit', open: true, map: true }, 'a class child keeps today\'s home'); await c.context.close();
    ok('child home: public child gets the library button, class child keeps today\'s home, bubble clears "Ngọc Anh" at 360/390/414/1280');
  }
  // ---- 12c. review round 1 (Buffet): five fixes, every step really TAPS ----
  if (want('fix2')) {
    // (1) listen claim fails: station 2 is tapped and opens; coming back it is still open with "Thử lại"; the retry pays and drops the memory
    if (!process.env.E2E_SKIP_STEP1) {   // (the env switch exists only to run step 2 alone against the old code)
      const sv = makeSv({ failComplete: 1 }); const h = await newPage(browser, base, sv, { season: XMAS });
      await openPath(h, PG); await listenAll(h.page);
      await h.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 15000 });
      assert.equal(await states(h.page), 'done,now,lock,lock,lock'); assert.equal((await rowsOf(h.page))[0].gem.trim(), '✓');
      assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), CODE, 'the unclaimed listen is remembered for this tab, under this child\'s code');
      await h.page.click('#path-rows .st[data-station="pic"]');
      await h.page.waitForURL(/\/read2lead\/homework/); await poll(h.page, () => window.__state && ['intro', 'not_ready', 'load_error'].includes(window.__state().stage) || /\/library/.test(location.pathname), null, 30000);
      assert.equal(await h.page.evaluate(() => location.pathname), '/read2lead/homework', 'station 2 opens the game (it is not sent back to the story)');
      assert.equal((await st(h.page)).stage, 'intro');
      await h.page.goto(libUrl(base, `?story=${PG}`)); await h.page.waitForSelector('#path-rows .st'); await sleep(300);
      assert.equal(await states(h.page), 'done,now,lock,lock,lock', 'back from the game: station 2 is still open');
      assert.equal(await h.page.$eval('#path-done', b => b.hidden), false); assert.equal(await h.page.$eval('#path-done', b => b.textContent), 'Thử lại', '"Thử lại" for the unclaimed 10 is back');
      assert.equal((await rowsOf(h.page))[0].gem.trim(), '✓', 'station 1 still shows only a tick');
      await h.page.click('#path-done'); await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
      assert.equal(sv.completes.length, 1); assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), null, 'the memory is removed once paid');
      assert.equal((await rowsOf(h.page))[0].gem.trim(), '+10💎 ✓');
      ok('failed listen claim: tap station 2 -> the game opens; back -> still open with "Thử lại"; the retry pays (+10), the memory key goes');
      noErrors(h, 'fix2-1'); await h.context.close();
      // storage that throws breaks nothing
      const g = await newPage(browser, base, makeSv({ failComplete: 1 })); await g.context.addInitScript(() => { const orig = Storage.prototype.getItem, set = Storage.prototype.setItem; Storage.prototype.getItem = function (k) { if (/^r2l_vl:/.test(k)) throw new Error('no'); return orig.call(this, k); }; Storage.prototype.setItem = function (k, v) { if (/^r2l_vl:/.test(k)) throw new Error('no'); return set.call(this, k, v); }; });
      await openPath(g, PG); await listenAll(g.page); await g.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 15000 });
      assert.equal(await states(g.page), 'done,now,lock,lock,lock'); await g.context.close();
      ok('sessionStorage reading throws: the page still works');
    }
    // (1b) the note belongs to ONE child: A's failed claim, then B opens the same story in the same tab; A comes back (code typed in lower case) and still has it
    {
      const A = 'R2L-AAAA1', B = 'R2L-BBBB2'; const sv = makeSv({ failComplete: 1 }); const h = await newPage(browser, base, sv, { session: false });
      await openLibrary(h, `?code=${A}`); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st'); await listenAll(h.page);
      await h.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 15000 });
      assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), A, 'A\'s note holds A\'s code');
      await openLibrary(h, `?code=${B}`); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st'); await sleep(300);
      assert.equal(await states(h.page), 'now,lock,lock,lock,lock', 'B never heard it: station 1 now, station 2 locked');
      assert.equal(await h.page.$eval('#path-done', b => b.hidden), true, 'B gets no "Thử lại" for a story B never heard');
      assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), A, 'A\'s note survives B opening the story');
      await h.page.goto(`${base}/read2lead/homework?story=${PG}&play=pic&code=${B}`); await h.page.waitForURL(/\/read2lead\/library\?story=/, { timeout: 20000 });
      assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), A, 'A\'s note survives B\'s direct link');
      await openLibrary(h, `?code=${A.toLowerCase()}`); await openStoryPage(h, PG); await h.page.waitForSelector('#path-rows .st'); await sleep(300);
      assert.equal(await states(h.page), 'done,now,lock,lock,lock', 'A (code typed in lower case) still has station 2 open');
      assert.equal(await h.page.$eval('#path-done', b => b.textContent), 'Thử lại');
      await h.page.click('#path-done'); await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
      assert.equal(sv.completes.length, 1); assert.equal(await h.page.evaluate(id => sessionStorage.getItem('r2l_vl:' + id), PG), null, 'A\'s paid retry removes A\'s note');
      ok('the unclaimed-listen note is one child\'s: B in the same tab sees listen:now pic:lock and no "Thử lại", B\'s direct link goes back to the story, A (lower-case code) keeps station 2 and "Thử lại" and the retry pays A');
      noErrors(h, 'fix2-1b'); await h.context.close();
    }
    // (2) the save fails: no "Trạm tiếp →"; the retry works and brings it back; tapping it opens the next game
    {
      const sv = makeSv({ failPlay: 1 }); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
      const h = await newPage(browser, base, sv);
      await startAndFinish(h, PG, 'pic'); let wv = await winView(h.page);
      assert.ok(wv.retry, '"Thử lại" shown'); assert.equal(wv.next.show, false, 'a failed save offers no next station (it would bounce)'); assert.ok(wv.back, '"Về truyện" stays');
      await shot(h.page, 'sp-win-savefail-390');
      await h.page.click('#hp-wretry'); await h.page.waitForFunction(() => /Đã lưu/.test(document.getElementById('hp-wsave').textContent));
      wv = await winView(h.page); assert.deepEqual([wv.next.show, wv.next.text], [true, 'Trạm tiếp →'], 'after a good retry the next station is back');
      await h.page.click('#hp-wnext'); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 30000);
      assert.match(await h.page.$eval('#hp-step', e => e.textContent), /^Trạm 3/, 'tapping it opens the next game, not the story');
      ok('save fails: no next button; "Thử lại" succeeds, "Trạm tiếp →" returns and a tap opens Boss Battle'); noErrors(h, 'fix2-2'); await h.context.close();
    }
    // (2b) a slow reply (3 s): the pop-up offers "Về truyện" at once and never a next button that would bounce
    {
      const sv = makeSv(); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
      const h = await newPage(browser, base, sv);
      await h.context.route('**/api/read2lead-self-play', async r => { await sleep(3000); r.fallback(); });
      let early = null;
      await startAndFinish(h, PG, 'pic', { early: async () => { early = await winView(h.page); } });
      assert.ok(early.save.includes('Đang lưu'), 'the reply had not come: ' + early.save); assert.equal(early.next.show, false, 'no next button while the save is in flight'); assert.ok(early.back, '"Về truyện" is there on a slow network');
      assert.equal(early.again.show, false);
      const late = await winView(h.page); assert.equal(late.next.show, true, 'the reply brings the next station');
      ok('reply delayed 3 s: "Về truyện" at once, no next button until the reply, then "Trạm tiếp →"'); await h.context.close();
    }
    // (3) day full: no "+n💎" on any done station
    {
      const sv = makeSv({ paid: 200 }); presetDone(sv, PG, { wake: { awake: [], voiced: [], np: 4, runs: 1, plays: 4 } });
      const h = await newPage(browser, base, sv); await openPath(h, PG);
      const gems = (await rowsOf(h.page)).map(r => r.gem.trim()); assert.deepEqual(gems, ['✓', '✓', '✓', '✓', '✓'], 'day full: ticks only: ' + gems);
      assert.ok((await rowsOf(h.page))[1].stars === 1, 'the stars still show');
      await h.context.close();
      const s2 = makeSv({ paid: 200 }); const g = await newPage(browser, base, s2); await openPath(g, PG); await listenAll(g.page);
      await g.page.waitForFunction(() => /đủ 200/.test(document.getElementById('path-say').textContent), null, { timeout: 15000 });
      assert.equal((await rowsOf(g.page))[0].gem.trim(), '✓', 'a claim at 200/200 pays nothing: no +10'); await g.context.close();
      ok('day full (200/200): done stations show stars and "✓" without "+n💎"; a claim at the limit shows a tick only');
    }
    // (4) a sound that stalls without an error: 60 s later "Con đọc xong rồi!" (no claim by itself); pause / leaving clear the timer
    {
      const sv = makeSv({ assetHang: ['a85.mp3'] }); const h = await newPage(browser, base, sv);
      await h.page.clock.install(); await openPath(h, PG);
      await h.page.click('#path-listen'); await h.page.waitForFunction(() => document.getElementById('path-listen-label').textContent === 'Dừng'); await h.page.clock.fastForward(30000);
      assert.equal(await h.page.$eval('#path-done', e => e.hidden), true, 'not before 60 s'); await h.page.clock.fastForward(31000);
      await h.page.waitForFunction(() => !document.getElementById('path-done').hidden, null, { timeout: 5000 });
      assert.equal(await h.page.$eval('#path-done', e => e.textContent), 'Con đọc xong rồi!'); assert.equal(sv.completes.length, 0, 'no claim by itself');
      assert.ok(await h.page.$eval('#path-done', e => e.getBoundingClientRect().height >= 44));
      await h.page.click('#path-done'); await h.page.waitForFunction(() => /\+10 kim cương/.test(document.getElementById('path-say').textContent), null, { timeout: 10000 });
      assert.equal(await states(h.page), 'done,now,lock,lock,lock'); await h.context.close();
      const s2 = makeSv({ assetHang: ['a85.mp3'] }); const g = await newPage(browser, base, s2); await g.page.clock.install(); await openPath(g, PG);
      const playing = () => g.page.waitForFunction(() => document.getElementById('path-listen-label').textContent === 'Dừng');
      await g.page.click('#path-listen'); await playing(); await g.page.clock.fastForward(20000); await g.page.click('#path-listen'); await g.page.clock.fastForward(70000);
      assert.equal(await g.page.$eval('#path-done', e => e.hidden), true, 'pausing clears the timer');
      await g.page.click('#path-listen'); await playing(); await g.page.clock.fastForward(20000); await g.page.click('#path-back'); await g.page.clock.fastForward(70000);
      assert.equal(await g.page.$eval('#path-done', e => e.hidden), true, 'leaving the story clears the timer'); await g.context.close();
      ok('stalled sound (no error): after 60 s "Con đọc xong rồi!" with no claim by itself; pause and leaving clear the timer');
    }
    // (5) the status line: a path story never shows "Đang mở câu chuyện…" over the sky; a failed book shows its error inside the card; a plain story keeps today's line
    {
      const h = await newPage(browser, base, makeSv(), { season: XMAS });
      await h.page.addInitScript(() => { window.__seen = []; new MutationObserver(() => { const t = (document.getElementById('library-status') || {}).textContent; if (t) window.__seen.push(t); }).observe(document, { subtree: true, childList: true, characterData: true }); });
      await openLibrary(h); await h.page.evaluate(() => { window.__seen = []; });
      await openStoryPage(h, PS); await h.page.waitForSelector('#path-rows .st'); await sleep(400);
      assert.deepEqual(await h.page.evaluate(() => window.__seen.filter(t => /Đang mở/.test(t))), [], 'no loading line for a path story');
      assert.equal(await h.page.$eval('#library-status', e => getComputedStyle(e).display), 'none'); await shot(h.page, 'sp-story-first-xmas-390b'); await h.context.close();
      const g = await newPage(browser, base, makeSv(), { season: XMAS }); await g.context.addInitScript(() => { window.__pdfFail = true; });
      await openPath(g, PS); await g.page.waitForSelector('#paper-panel.perr', { timeout: 10000 }).catch(() => {});
      const e = await g.page.evaluate(() => { const s = document.getElementById('page-status'), b = s.getBoundingClientRect(), c = document.getElementById('path-card').getBoundingClientRect(); return { t: s.textContent, vis: getComputedStyle(s).display !== 'none', inside: b.top >= c.top && b.bottom <= c.bottom, lib: document.getElementById('library-status').textContent }; });
      assert.ok(/Chưa mở được câu chuyện/.test(e.t) && e.vis && e.inside && e.lib === '', 'a book error is readable inside the card: ' + JSON.stringify(e));
      assert.ok(await g.page.$eval('#retry-story', b => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height >= 44), '"Mở lại câu chuyện" is visible');
      await shot(g.page, 'sp-story-bookfail-xmas-390'); await g.context.close();
      const p = await newPage(browser, base, makeSv()); await p.page.addInitScript(() => { window.__seen = []; new MutationObserver(() => { const t = (document.getElementById('library-status') || {}).textContent; if (t) window.__seen.push(t); }).observe(document, { subtree: true, childList: true, characterData: true }); });
      await openLibrary(p); await openStoryPage(p, IDS[2]); await sleep(300);
      assert.ok((await p.page.evaluate(() => window.__seen)).some(t => /Đang mở câu chuyện/.test(t)), 'a plain story keeps today\'s loading line'); await p.context.close();
      ok('status line: none for a path story (Christmas 390), book error shown inside the card with "Mở lại câu chuyện", plain story unchanged');
    }
  }
  // ---- 12d. spec 9.8 (B10): while the child speaks, self mode shows no hidden word (round 2 = holes, round 3 = no story text); ring fully on screen ----
  if (want('rec') && !skipWake) {
    const units = buildPictures(MINI)[0].units.map(u => u.text);
    const bareWord = w => w.replace(/[^A-Za-z'’-]/g, '');
    const hiddenOf = t => vanish(t).filter(k => k.hidden).map(k => bareWord(k.w)).filter(Boolean);
    const has = (hay, w) => new RegExp('(^|[^A-Za-z])' + w + '([^A-Za-z]|$)', 'i').test(hay);
    const walk = async (size, hint, tag) => {
      const sv = makeSv({ mini: true }); presetDone(sv, PG); const h = await newPage(browser, base, sv, { size });
      await openWake(h, PG);
      await h.page.evaluate(() => {
        window.__recs = []; let last = '';
        const wk = document.getElementById('wk');
        new MutationObserver(() => {
          const sc = wk.querySelector('.wk-screen'), scr = sc ? sc.dataset.screen : '';
          if (scr === last) return; last = scr; if (scr !== 'rec') return;
          const ring = (wk.querySelector('.wk-micr') || { getBoundingClientRect: () => ({ top: -1, bottom: 1e9 }) }).getBoundingClientRect();
          window.__recs.push({ round: window.__state().round, text: wk.innerText, content: wk.textContent, aria: [...wk.querySelectorAll('[aria-label],[title],[alt]')].map(e => [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt')].filter(Boolean).join(' ')).join(' | '),
            holes: wk.querySelectorAll('.wk-hole').length, hint: !!wk.querySelector('.wk-hint'), sen: !!wk.querySelector('.wk-sen'), ringTop: ring.top, ringBottom: ring.bottom, vh: innerHeight });
        }).observe(wk, { childList: true, subtree: true });
      });
      let stop = false, shotDone = {};
      const sampler = (async () => { while (!stop) { const s = await st(h.page).catch(() => null); if (tag && s && s.screen === 'rec' && !shotDone[s.round]) { shotDone[s.round] = 1; await shot(h.page, `sp-wake-rec${s.round}-${size.width}`, { fullPage: false }).catch(() => {}); } await sleep(120); } })();
      let hinted = false;
      await drive(h, { stop: ['all'], hooks: { ready: async s => { if (hint && s.round === 3 && !hinted) { hinted = true; await h.page.click('[data-act=hint]'); return true; } return false; } } });
      stop = true; await sampler;
      const recs = await h.page.evaluate(() => window.__recs); await h.context.close();
      return recs;
    };
    const check = (recs, hint, what) => {
      for (const r of [1, 2, 3]) assert.ok(recs.some(x => x.round === r), what + ': a rec screen was seen in round ' + r);
      for (const x of recs) {
        const all = [x.text, x.content, x.aria].join(' \n ');
        if (x.round === 1) { assert.ok(units.some(u => x.text.includes(u)) && x.holes === 0, what + ' r1: today\'s screen, the full sentence'); assert.ok(x.text.includes('Đến lượt con! Nói giống sách nhé.'), what + ' r1 ask line'); }
        if (x.round === 2) {
          const u = units.find(t => vanish(t).filter(k => !k.hidden).every(k => has(x.text, bareWord(k.w))) && x.holes > 0);
          assert.ok(u, what + ' r2: a sentence with holes is shown: ' + x.text.slice(0, 160));
          for (const w of hiddenOf(u)) assert.ok(!has(all, w), `${what} r2: hidden word "${w}" must not be in the text, textContent or aria-labels: ${all.slice(0, 200)}`);
          assert.ok(!all.includes(u), what + ' r2: the full sentence is nowhere'); assert.ok(x.text.includes('Con nói cả câu nhé, cả chữ bị mất nữa!'), what + ' r2 ask line');
        }
        if (x.round === 3) {
          for (const u of units) { assert.ok(!all.includes(u), what + ' r3: no sentence: ' + u); for (const w of hiddenOf(u)) assert.ok(!has(all, w), `${what} r3: hidden word "${w}" leaks: ${all.slice(0, 200)}`); }
          assert.equal(x.sen, false, what + ' r3: no story text box'); assert.equal(x.hint, hint, what + ' r3: the hint is there only if it was open before the tap');
          if (hint) assert.ok(x.text.includes(hintText(buildPictures(MINI)[0].units)), what + ' r3: the open hint stays'); assert.ok(x.text.includes('Con nhìn tranh và kể nhé!'), what + ' r3 ask line');
        }
        assert.ok(x.ringTop >= 0 && x.ringBottom <= x.vh + 0.5, `${what} r${x.round}: the microphone ring is fully on screen (top ${Math.round(x.ringTop)}, bottom ${Math.round(x.ringBottom)}, screen ${x.vh})`);
      }
    };
    check(await walk({ width: 390, height: 844 }, false, true), false, 'self 390x844, hint closed'); ok('B10: self mode, 390x844, hint closed: rounds 1/2/3 recording screens - r1 full sentence, r2 holes only (no hidden word in text, textContent or aria-labels), r3 no story text; ring fully on screen');
    check(await walk({ width: 390, height: 844 }, true, false), true, 'self 390x844, hint open'); ok('B10: self mode, 390x844, hint opened before the tap: r3 shows only the hint, nothing else leaks; ring fully on screen');
    check(await walk({ width: 360, height: 640 }, false, true), false, 'self 360x640, hint closed'); ok('B10: self mode, 360x640: same, ring fully on screen');
    check(await walk({ width: 360, height: 640 }, true, false), true, 'self 360x640, hint open'); ok('B10: self mode, 360x640, hint open: ring fully on screen');
  }
  // ---- 12e. spec 9.8 (long sentences): the whole microphone ring is on screen on listen, ready and rec, rounds 1-3, at four window sizes, for 24/60/110/140 letters ----
  if (want('long') && !skipWake) {
    const sizes = [[360, 560], [360, 640], [390, 700], [390, 844]], lens = [24, 60, 110, 140], table = [];
    const walkLong = async (width, height, n) => {
      const sv = makeSv({ mini: true, longN: n }); presetDone(sv, PG); const h = await newPage(browser, base, sv, { size: { width, height } });
      await openWake(h, PG);
      await h.page.evaluate(() => {
        window.__lg = []; let last = '';
        const wk = document.getElementById('wk');
        new MutationObserver(() => {
          const sc = wk.querySelector('.wk-screen'), scr = sc ? sc.dataset.screen : '';
          const k = scr + ':' + (wk.querySelector('.wk-hint') ? 1 : 0) + ':' + (sc ? getComputedStyle(sc).getPropertyValue('--wk-sen-fz') : '');
          if (k === last) return; last = k; if (!['listen', 'ready', 'rec'].includes(scr)) return;
          const ring = (wk.querySelector('.wk-micr, button.wk-mic') || { getBoundingClientRect: () => ({ top: -1, bottom: 1e9 }) }).getBoundingClientRect(), sen = wk.querySelector('.wk-sen');
          window.__lg.push({ scr, round: window.__state().round, hint: !!wk.querySelector('.wk-hint'), top: ring.top, bottom: ring.bottom, vh: innerHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
            fz: sen ? parseFloat(getComputedStyle(sen).fontSize) : null, over: sc ? Math.round(sc.getBoundingClientRect().height - innerHeight) : 0, lab: (wk.querySelector('.wk-mlab') || { getBoundingClientRect: () => ({ bottom: 0 }) }).getBoundingClientRect().bottom, parts: sc ? [...sc.children].map(c => (c.className || c.tagName) + ':' + Math.round(c.getBoundingClientRect().height)).join(' ') : '', holes: wk.querySelectorAll('.wk-hole').length, strip: (wk.querySelector('.wk-strip') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height });
        }).observe(wk, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
      });
      let stop = false, shotDone = {};
      const sampler = (async () => { while (!stop) { const st2 = await st(h.page).catch(() => null); if (n === 140 && width === 360 && height === 560 && st2 && st2.screen === 'rec' && st2.round <= 2 && !shotDone[st2.round]) { shotDone[st2.round] = 1; await shot(h.page, `sp-wake-long-rec${st2.round}-360x560`, { fullPage: false }).catch(() => {}); } await sleep(120); } })();
      let hinted = false;
      await drive(h, { stop: ['all'], hooks: { ready: async s => { if (s.round === 3 && !hinted) { hinted = true; await h.page.click('[data-act=hint]'); return true; } return false; } } });
      stop = true; await sampler;
      const rows = await h.page.evaluate(() => window.__lg); await h.context.close();
      return rows;
    };
    const jobs = [];
    for (const [w, hh] of sizes) for (const n of lens) if (!process.env.LONG_ONLY || process.env.LONG_ONLY === `${w}x${hh}x${n}`) jobs.push([w, hh, n]);
    const results = [];
    for (let i = 0; i < jobs.length; i += 4) results.push(...await Promise.all(jobs.slice(i, i + 4).map(([w, hh, n]) => walkLong(w, hh, n).then(rows => ({ w, hh, n, rows })))));
    const bad = [];
    for (const { w, hh, n, rows } of results) {
      const worst = {};
      for (const r of [1, 2, 3]) for (const sc of ['listen', 'ready', 'rec']) {
        const hit = rows.filter(x => x.round === r && x.scr === sc);
        if (r === 1 && sc === 'ready' || !hit.length) continue;   // round 1 has no ready screen of its own in the walk
        const m = Math.max(...hit.map(x => x.bottom)); worst[r + sc.slice(0, 3)] = Math.round(m);
        for (const x of hit) if (x.top < 0 || x.bottom > x.vh + 0.5 || x.sw > x.cw || x.over > 0 || x.lab > x.vh + 0.5) bad.push(`${w}x${hh} ${n} letters r${r} ${sc}${x.hint ? '+hint' : ''}: ring ${Math.round(x.top)}..${Math.round(x.bottom)} of ${x.vh}, label bottom ${Math.round(x.lab)}, page over ${x.over}, sideways ${x.sw}/${x.cw}, sentence ${x.fz}px, strip ${Math.round(x.strip)}px [${x.parts}]`);
        for (const x of hit) if (x.fz !== null && x.fz < 18 - 0.01) bad.push(`${w}x${hh} ${n} letters: sentence ${x.fz}px is under 18`);
      }
      table.push(`${w}x${hh} ${String(n).padStart(3)} letters: worst ring bottom per screen ${JSON.stringify(worst)} (limit ${hh})`);
    }
    console.log(table.join('\n'));
    assert.equal(bad.length, 0, 'the ring is cut off or too small a sentence:\n' + bad.join('\n'));
    for (const { w, hh, n, rows } of results) for (const r of [1, 2, 3]) for (const sc of r === 1 ? ['listen', 'rec'] : ['ready', 'rec']) assert.ok(rows.some(x => x.round === r && x.scr === sc), `${w}x${hh} ${n}: the ${sc} screen of round ${r} was seen`);
    ok('long sentences: ring fully on screen on listen, ready and rec, rounds 1-3 (r3 with the hint open), 360x560, 360x640, 390x700, 390x844, 24/60/110/140 letters; sentence never under 18px');
  }
  // ---- 12f. rotate / resize: the fit is worked out again for the new window; a running recording is never re-rendered by a resize ----
  if (want('long') && !skipWake) {
    const sv = makeSv({ mini: true, longN: 140 }); presetDone(sv, PG); const h = await newPage(browser, base, sv, { size: { width: 360, height: 560 } });
    await openWake(h, PG);
    const s1 = await drive(h, { stop: ['ready'] });
    const geo = () => h.page.evaluate(() => { const wk = document.getElementById('wk'), m = wk.querySelector('button.wk-mic, .wk-micr').getBoundingClientRect(), sc = wk.querySelector('.wk-screen'), sen = wk.querySelector('.wk-sen'); return { strip: Math.round(wk.querySelector('.wk-strip .wk-pn').getBoundingClientRect().height), fz: sen ? parseFloat(getComputedStyle(sen).fontSize) : 0, bottom: m.bottom, vh: innerHeight, over: Math.round(sc.getBoundingClientRect().height - innerHeight) }; });
    const a = await geo();
    assert.ok(a.bottom <= a.vh + 0.5 && a.over <= 0 && a.fz < 31, `360x560 r${s1.round} ready, 140 letters: the sentence shrank and the ring fits: ${JSON.stringify(a)}`);
    await h.page.setViewportSize({ width: 390, height: 844 }); await sleep(500);
    const b = await geo();
    assert.ok(b.bottom <= b.vh + 0.5 && b.fz > a.fz && b.strip > a.strip, `rotated/resized to 390x844: the fit is worked out again (sentence and strip grow back): ${JSON.stringify({ a, b })}`);
    await h.page.setViewportSize({ width: 360, height: 560 }); await sleep(500);
    const c = await geo();
    assert.ok(c.bottom <= c.vh + 0.5 && c.fz === a.fz && c.strip === a.strip, `and back to 360x560: the same fit as the first time: ${JSON.stringify({ a, c })}`);
    // a running recording: resize must not re-render it
    await h.page.click('[data-act=mic]'); await poll(h.page, () => window.__state().screen === 'rec', null, 20000);
    await h.page.evaluate(() => { document.querySelector('#wk .wk-screen').__mark = 1; });
    await h.page.setViewportSize({ width: 390, height: 844 }); await sleep(600);
    assert.equal(await h.page.evaluate(() => (document.querySelector('#wk .wk-screen') || {}).__mark), 1, 'a resize during the recording does not re-render the screen');
    await h.context.close();
    ok('rotate/resize: the fit is worked out again for the new window (and back to the same numbers); a recording in progress is never re-rendered by a resize');
  }
  // ---- 13. every width: no sideways scroll, tap targets >= 44 px ----
  if (want('widths')) for (const w of [360, 390, 768, 1100, 1280]) {
    const sv = makeSv(); sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
    const h = await newPage(browser, base, sv, { size: { width: w, height: w >= 768 ? 900 : 844 } });
    await openLibrary(h); await layoutOk(h.page, 'list ' + w); if (w === 1280) await shot(h.page, 'sr-library-list-1280');
    await openStoryPage(h, PS); await h.page.waitForSelector('#path-rows .st'); await sleep(250); await layoutOk(h.page, 'path story ' + w);
    await h.page.goto(`${base}/read2lead/homework?story=${PG}&play=pic`); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    await layoutOk(h.page, 'game ' + w); if (w === 1280) await shot(h.page, 'sr-game-intro-1280');
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000); await layoutOk(h.page, 'game play ' + w, { tapSel: '#hp-game a, #hp-game button' });
    if (w === 1280) await shot(h.page, 'sr-game-play-1280');
    if (!skipWake) { presetDone(sv, PG); await openWake(h); await layoutOk(h.page, 'retell start ' + w, { tapSel: '#wk a, #wk button' }); if (w === 1280) await shot(h.page, 'sp-retell-start-1280'); }
    noErrors(h, 'width ' + w); await h.context.close(); ok(`width ${w}: library, path story page, game and retell start have no sideways scroll and tap targets >= 44 px`);
  }
  if (want('widths')) {
    const h = await newPage(browser, base, makeSv({ paid: 200 }), { size: { width: 1280, height: 900 } });
    await openPath(h); await shot(h.page, 'sr-story-limit-1280'); await h.context.close();
    const g = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } });
    await g.page.goto(`${base}/read2lead/gifts?code=${CODE}`); await g.page.waitForSelector('#gifts-closed:not(.hidden)'); await shot(g.page, 'sr-gifts-closed-1280'); await g.context.close();
    const b = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } });
    await b.page.goto(`${base}/admin/osad-board?class=c1`); await b.page.waitForSelector('button.kid'); await shot(b.page, 'sr-board-1280'); await b.context.close();
    const w = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } }); w.sv.mine[PG] = { listens: 1, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true };
    await startAndFinish(w, PG, 'pic'); await shot(w.page, 'sr-win-1280'); await w.context.close();
  }
  if (want('title')) await titleLook(browser, base);
  console.log(`\nALL GOOD: ${checks} checks passed`);
} catch (e) {
  console.error('FAIL', e && e.stack || e); process.exitCode = 1;
} finally { await browser.close(); if (quietBrowser) await quietBrowser.close(); srv.close(); }
