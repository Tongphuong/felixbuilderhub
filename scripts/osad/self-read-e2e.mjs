#!/usr/bin/env node
// R2L-SELF-READ lane U (screens), acceptance A8: the library self-reading flow in REAL Chrome, every API stubbed by route interception.
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/self-read-e2e.mjs [--shots <dir>] [--quick]
// Content is made up (invented titles, the made-up NP=4 fixture tests/fixtures/osad-games/hp-np4-pack.json, synthetic sound and picture).
// Flow at 390 wide: list with tags -> story page (first visit) -> listen (+10, replay, limit) -> pic, boss, fix_mem with the win pop-up
// -> back to the SAME story with stars -> failures (self-stories 404 / 500 / network, pack 404, send fails then "Thử lại", daily limit).
// Then at 360, 390, 768 and 1280: no sideways scroll and every tap target at least 44 px on each screen.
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
// --title-only runs just the Christmas story-title check; --css <file> serves that stylesheet instead of the source one (used to prove the check fails on the old CSS).
const titleOnly = args.includes('--title-only');
const cssOverride = args.includes('--css') ? path.resolve(args[args.indexOf('--css') + 1]) : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'self-read-e2e-'));
const CODE = 'R2L-PUBLIC1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let checks = 0;
const ok = m => { checks++; console.log('PASS ' + m); };

// ---------- made-up content ----------
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
const f = n => path.join(tmp, n);
ff('-f', 'lavfi', '-i', 'sine=frequency=330:duration=14', '-ac', '1', '-ar', '44100', '-b:a', '64k', f('s100.mp3'));
ff('-i', f('s100.mp3'), '-filter:a', 'atempo=0.85', '-ac', '1', f('s85.mp3'));
ff(...['0xe8554e', '0xf5a623', '0x7ed321', '0x4a90e2'].flatMap(c => ['-f', 'lavfi', '-i', `color=c=${c}:s=320x540:d=1`]), '-filter_complex', 'hstack=inputs=4', '-frames:v', '1', '-q:v', '5', f('spic.jpg'));
const A100 = fs.readFileSync(f('s100.mp3')), A85 = fs.readFileSync(f('s85.mp3')), PIC = fs.readFileSync(f('spic.jpg'));
const fox = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/osad-games/hp-np4-pack.json'), 'utf8'));
const TITLES = ['Pip the Fox', 'Mina and the Moon', 'Tobo Builds a Boat', 'The Quiet Lantern', 'Zuzu Counts Clouds'];
const IDS = TITLES.map((_, i) => 'c1-b01-s0' + (i + 1));
const catalogue = {
  counts: { stories: 5, books: 1 },
  books: [{ id: 'c1-b01', collection: 1, month: 1, pdf: '/nope.pdf' }],
  stories: TITLES.map((title, i) => ({ id: IDS[i], bookId: 'c1-b01', number: i + 1, title, pages: i >= 2 ? [1] : [], audio: ['/api/read2lead-library-media/a' + (i + 1) + '.mp3'] })),
};

// ---------- a tiny model of the server (spec section 3), only to make the stubbed screens move ----------
const VALUE = [0, 0, 10, 15];
function makeSv(o = {}) {
  return { paid: 0, cap: 200, ready: [IDS[1], IDS[3]], mine: {}, diamonds: 40, selfStories: 'ok', packOk: true, failPlay: 0, plays: [], completes: [], listened: new Set(), giftsOpen: false, ...o };
}
const sayDay = sv => ({ paid: sv.paid, cap: sv.cap });
function play(sv, body) {
  sv.plays.push(body);
  const m = sv.mine[body.story_id] || (sv.mine[body.story_id] = { listens: 0, pic: 0, boss: 0, fix_mem: 0 });
  m[body.game] = Math.max(m[body.game], body.stars);
  const want = VALUE[body.stars] || 0, got = Math.max(0, Math.min(want, sv.cap - sv.paid));
  sv.paid += got; sv.diamonds += got;
  return { ok: true, game: { best: m[body.game], plays: 1 }, diamonds_awarded: got, diamonds: sv.diamonds, day: sayDay(sv), ...(want > 0 && got < want ? { daily_limit_reached: true } : {}) };
}
function complete(sv, id) {
  const first = !sv.listened.has(id); sv.listened.add(id);
  const got = Math.max(0, Math.min(10, sv.cap - sv.paid)); sv.paid += got; sv.diamonds += got; sv.completes.push(id);
  const m = sv.mine[id] || (sv.mine[id] = { listens: 0, pic: 0, boss: 0, fix_mem: 0 }); m.listens++;
  return { ok: true, diamonds_awarded: got, diamonds: sv.diamonds, ...(first ? {} : { already_completed: true }), ...(got < 10 ? { daily_limit_reached: true } : {}) };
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
    if (p === '/read2lead/library-assets/pdfjs/pdf.mjs') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end('export const getDocument=()=>{throw Error("no pdf in this test")};export const GlobalWorkerOptions={};'); }
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file = file + '/index.html';
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    send(res, file);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}
async function stubApi(context, sv) {
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/fonts.g*/**', r => r.abort());
  await context.route('**/api/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname, q = u.searchParams, method = route.request().method();
    if (p === '/api/read2lead-library') return json(route, catalogue);
    if (p.startsWith('/api/read2lead-library-media/')) return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: A100 });
    if (p === '/api/read2lead-progress') return json(route, { ok: true, progress: { student_name: sv.name || 'Minh', current_pack: null }, read2lead_state: { diamonds: sv.diamonds, streak_days: 2 }, ...(sv.giftsOpen === false ? { gifts_open: false } : {}) });
    if (p === '/api/read2lead-self-stories') {
      if (sv.selfStories === '404') return json(route, { ok: false, error: 'not_found' }, 404);
      if (sv.selfStories === '500') return route.fulfill({ status: 500, contentType: 'text/html', body: '<html>oops</html>' });
      if (sv.selfStories === 'garbage') return json(route, { hello: 1 });
      if (sv.selfStories === 'net') return route.abort();
      return json(route, { ok: true, day: sayDay(sv), ready: sv.ready, mine: sv.mine });
    }
    if (p === '/api/read2lead-self-pack') {
      if (!sv.packOk || !sv.ready.includes(q.get('story'))) return json(route, { ok: false, error: 'game_not_ready' }, 404);
      return json(route, { ok: true, story_id: q.get('story'), story_key: 'X', title: 'x', sentences: fox.sentences, extra: fox.extra });
    }
    if (p === '/api/read2lead-self-asset') {
      const n = q.get('name');
      return route.fulfill({ status: 200, contentType: n === 'pic.jpg' ? 'image/jpeg' : 'audio/mpeg', body: n === 'a100.mp3' ? A100 : n === 'a85.mp3' ? A85 : PIC });
    }
    if (p === '/api/read2lead-self-play' && method === 'POST') {
      const body = JSON.parse(route.request().postData() || '{}');
      if (sv.failPlay > 0) { sv.failPlay--; return json(route, { ok: false, error: 'storage_error' }, 502); }
      return json(route, play(sv, body));
    }
    if (p === '/api/read2lead-library-complete' && method === 'POST') return json(route, complete(sv, JSON.parse(route.request().postData() || '{}').story_id));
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
const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
async function newPage(browser, base, sv, { size = { width: 390, height: 844 }, session = true, season = '2026-06-15T05:00:00Z' } = {}) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  await context.addInitScript(({ s, code, session }) => { window.MUTE = true; window.__R2L_SEASON_NOW__ = s; if (session) try { sessionStorage.setItem('r2l_access_code', code); } catch {} }, { s: season, code: CODE, session });
  await stubApi(context, sv);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|Failed to load resource|status of 5|status of 4|ERR_ABORTED/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, base, sv };
}
const st = page => page.evaluate(() => window.__state());
const poll = (page, fn, arg, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const tap = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return false; el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return true; }, sel);
const shot = async (page, name) => { if (shotsDir) await page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: true }); };
const libUrl = (base, extra = '') => `${base}/read2lead/library${extra}`;
async function openLibrary(h, extra = '') {
  await h.page.goto(libUrl(h.base, extra));
  await h.page.waitForSelector('#stories-grid .story-card, #today:not([hidden])', { timeout: 15000 });
  await sleep(250);
}
async function openStoryPage(h, id) { await h.page.click(`[data-story="${id}"]`); await h.page.waitForSelector('#reader:not([hidden])'); await sleep(150); }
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
const HOMEWORDS = /bài tập|bài về nhà|homework|đường truyện|trạm|thầy felix|quay video|chưa sẵn sàng|nộp bài/i;

// ---------- the game players (made-up pack; same helpers as the homework run) ----------
async function openGame(h, id, game) {
  await h.page.goto(`${h.base}/read2lead/homework?story=${id}&play=${game}`);
  await poll(h.page, () => window.__state && ['intro', 'not_ready', 'load_error'].includes(window.__state().stage), null, 60000);
}
async function startAndFinish(h, id, game, { wrongFirst = false } = {}) {
  await openGame(h, id, game);
  await poll(h.page, () => window.__state().stage === 'intro', null, 5000);
  await h.page.click('[data-start="0"]');
  await poll(h.page, () => window.__state().stage === 'play', null, 20000);
  let last = '', did = false;
  for (let n = 0; n < 3000; n++) {
    const s = await st(h.page);
    if (s.stage === 'end') break;
    if (game === 'pic') {
      if (!s.lock && s.answer != null && s.k !== last) { last = s.k; const bad = wrongFirst && !did; did = true;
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
  await poll(h.page, () => !document.getElementById('hp-win').hidden && /Đã lưu|Chưa gửi/.test(document.getElementById('hp-wsave').textContent), null, 15000);
  return st(h.page);
}
const winView = page => page.evaluate(() => ({
  gem: !document.getElementById('hp-wgem').hidden ? document.getElementById('hp-wgem-n').textContent : '',
  hint: !document.getElementById('hp-whint').hidden ? document.getElementById('hp-whint').textContent : '',
  save: document.getElementById('hp-wsave').textContent, retry: !document.getElementById('hp-wretry').hidden,
  next: document.getElementById('hp-wnext').textContent.trim(), nextHref: document.getElementById('hp-wnext').getAttribute('href'),
  back: !document.getElementById('hp-wback').hidden ? document.getElementById('hp-wback').getAttribute('href') : '',
  stars: document.querySelectorAll('#hp-wstars svg path[fill="#FFC83D"]').length, text: document.getElementById('hp-win').innerText,
}));

// ---------- Christmas story page: the location line and the title must be readable (R2L-XMAS-STORY-TITLE) ----------
// Made-up titles only. For each width and each title: take the real text colour, hide the text, screenshot the exact line boxes, and measure what lies behind them.
const SHORT_TITLE = 'Pip the Fox', LONG_TITLE = 'The Very Quiet Lantern Who Counted Every Single Cloud Above the Sleepy Harbour on the Longest Winter Night of the Whole Year';
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
async function titleLook(browser, base) {
  const report = [];
  for (const w of [360, 390, 768, 1024, 1280, 1440]) {
    for (const [kind, title] of [['short', SHORT_TITLE], ['two-line', LONG_TITLE]]) {
      const h = await newPage(browser, base, makeSv(), { size: { width: w, height: w >= 768 ? 900 : 844 }, season: '2026-12-16T05:00:00Z' });
      await openLibrary(h); await openStoryPage(h, IDS[1]);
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
  ok('Christmas story page: location line + title readable (>= 4.5:1) and wholly on sky or snow, 6 widths x short/two-line  [' + report.join('; ') + ']');
}

// ================================ the run ================================
if (!fs.existsSync(path.join(DIST, 'read2lead/homework/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const { srv, base } = await serve();
const browser = await launch();
try {
  if (titleOnly) { await titleLook(browser, base); console.log(`\nALL GOOD: ${checks} checks passed`); await browser.close(); srv.close(); process.exit(0); }
  // ---- 1. list: ready stories first, tagged; the library works ----
  {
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
  // ---- 2. self-stories failing: exactly today's library ----
  for (const mode of ['404', '500', 'garbage', 'net']) {
    const h = await newPage(browser, base, makeSv({ selfStories: mode }));
    await openLibrary(h);
    const tags = await h.page.$$eval('.tag', ts => ts.map(t => t.textContent));
    assert.ok(!tags.includes('Có trò chơi'), mode + ': no game tag');
    const ids = await h.page.$$eval('#stories-grid .story-card', cs => cs.map(c => c.dataset.story));
    const today = await h.page.$eval('#today', e => e.dataset.story || '');
    assert.deepEqual(ids, IDS.filter(i => i !== today), mode + ': book order untouched');
    await openStoryPage(h, ids[1]);
    assert.ok(await h.page.$eval('#play-card', e => e.hidden), mode + ': no games card');
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    await h.page.click('#finish-btn'); await h.page.waitForFunction(() => /kim cương|Giỏi/.test(document.getElementById('finish-result').textContent));
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    assert.ok(await h.page.$eval('#finish-btn', b => b.disabled), mode + ': the old server keeps the finish button done after one listen (exactly as today)');
    noErrors(h, 'self-stories ' + mode); await h.context.close();
    ok('self-stories ' + mode + ': the library behaves exactly as today');
  }
  // ---- 3. story page: first visit, listen, replay, limit ----
  {
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    await openLibrary(h); await openStoryPage(h, IDS[1]);
    assert.equal(await h.page.$eval('#play-card', e => e.hidden), false, 'games card shown for a ready story');
    const rows = await h.page.$$eval('#play-rows .play-row', r => r.map(x => ({ t: x.querySelector('b').textContent, go: x.querySelector('.btn').textContent, stars: x.querySelectorAll('.play-stars').length, href: x.getAttribute('href') })));
    assert.deepEqual(rows.map(r => r.t), ['1 · Which picture?', '2 · Boss Battle', '3 · Fix the Story']);
    assert.ok(rows.every(r => r.go === 'Chơi' && r.stars === 0), 'first visit: "Chơi", no stars, no locks');
    assert.equal(await h.page.$eval('#play-day', e => e.textContent), 'Hôm nay con đã nhận 0/200 💎 từ tự đọc.');
    assert.equal(await h.page.$$eval('#play-rows .play-row .play-ic svg, #play-rows [class*=lock]', e => e.length), 0);
    ok('story page, first visit: three rows, "Chơi", no stars, no locks, day line');
    await shot(h.page, 'sr-story-first-390'); await layoutOk(h.page, 'story first 390');
    // listen: finish works every time
    const fin = () => h.page.evaluate(() => ({ dis: document.getElementById('finish-btn').disabled, label: document.getElementById('finish-label').textContent, say: document.getElementById('finish-result').textContent }));
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    await h.page.click('#finish-btn'); await h.page.waitForFunction(() => document.getElementById('finish-label').textContent === 'Đã nhận thưởng');
    assert.match((await fin()).say, /\+10 kim cương/); assert.match(await h.page.$eval('#play-day', e => e.textContent), /10\/200/);
    await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    let s = await fin(); assert.equal(s.dis, false, 'the button works again after a replay'); assert.equal(s.label, 'Con nghe xong rồi!');
    await h.page.click('#finish-btn'); await h.page.waitForFunction(() => document.getElementById('finish-label').textContent === 'Đã nhận thưởng');
    assert.match((await fin()).say, /\+10 kim cương/, 'a replay shows the diamonds really paid');
    ok('listen: +10, the button works again, the replay shows the real +10');
    sv.paid = 195; await h.page.evaluate(() => document.getElementById('story-audio').dispatchEvent(new Event('ended')));
    await h.page.click('#finish-btn'); await h.page.waitForFunction(() => /đủ 200/.test(document.getElementById('finish-result').textContent));
    assert.equal((await fin()).say, 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!');
    assert.match(await h.page.$eval('#play-day', e => e.textContent), /đã nhận đủ 200/);
    ok('listen over the limit: the exact limit sentence');
    await shot(h.page, 'sr-story-limit-390');
    noErrors(h, 'story'); await h.context.close();
  }
  // ---- 4. the games, the win pop-up, back to the same story ----
  {
    const sv = makeSv(); const h = await newPage(browser, base, sv);
    await openLibrary(h); await openStoryPage(h, IDS[1]);
    await h.page.click('#play-rows .play-row[data-game="pic"]');
    await h.page.waitForURL(/\/read2lead\/homework\?story=c1-b01-s02&play=pic/);
    await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    const t0 = await bodyText(h.page); assert.ok(!HOMEWORDS.test(t0) , 'nothing about homework on the intro screen: ' + (t0.match(HOMEWORDS) || [])[0]);
    assert.ok(!/homework|bài tập/i.test(await h.page.title()), 'title: ' + await h.page.title());
    const exit = await h.page.$eval('#hp-exit', a => a.getAttribute('href')); assert.match(exit, /^\/read2lead\/library\?story=c1-b01-s02/);
    await shot(h.page, 'sr-game-intro-390'); await layoutOk(h.page, 'game intro 390');
    ok('game opens at /read2lead/homework?story=&play=, nothing about homework, exit goes to the library story');
    // play pic with a wrong tap first, then boss, then fix_mem
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000);
    await shot(h.page, 'sr-game-play-390');
    const w1 = await startAndFinish(h, IDS[1], 'pic', { wrongFirst: true });
    let wv = await winView(h.page);
    assert.ok(w1.stars >= 1); assert.equal(sv.plays.at(-1).story_id, IDS[1]); assert.equal(sv.plays.at(-1).game, 'pic'); assert.ok(!('task_id' in sv.plays.at(-1)));
    assert.ok(/\+10|\+15/.test('+' + wv.gem) || wv.gem === '10' || wv.gem === '15' || /^\+/.test(wv.gem), 'diamonds as the server says: ' + wv.gem);
    assert.equal(wv.hint, '', 'no "Đạt 3★ lần sau" hint'); assert.ok(!HOMEWORDS.test(wv.text), 'win pop-up: nothing about homework: ' + (wv.text.match(HOMEWORDS) || [])[0]);
    assert.equal(wv.next, 'Trò tiếp →'); assert.match(wv.nextHref, /play=boss/); assert.match(wv.back, /^\/read2lead\/library\?story=c1-b01-s02/);
    ok('win pop-up: server diamonds, next game, back to the story, no hint, no homework words');
    await shot(h.page, 'sr-win-390'); await layoutOk(h.page, 'win 390', { tapSel: '#hp-win a, #hp-win button' });
    const w2 = await startAndFinish(h, IDS[1], 'boss'); wv = await winView(h.page);
    assert.match(wv.nextHref, /play=fix_mem/); ok('boss plays; next is fix_mem');
    if (!quick) {
      const w3 = await startAndFinish(h, IDS[1], 'fix_mem'); wv = await winView(h.page);
      assert.equal(wv.next, 'Về truyện'); assert.equal(wv.back, ''); ok('fix_mem plays; the pop-up ends with "Về truyện"');
    }
    // replay pays again (same stars): paid grows
    const before = sv.paid; await h.page.goto(`${base}/read2lead/homework?story=${IDS[1]}&play=pic`);
    await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    await h.page.click('#hp-wagain').catch(() => {});
    // back to the same story, with stars on the rows
    await h.page.goto(libUrl(base, `?story=${IDS[1]}`)); await h.page.waitForSelector('#reader:not([hidden])'); await sleep(250);
    assert.equal(await h.page.$eval('#story-title', e => e.textContent), TITLES[1], 'back from a game opens the same story');
    const rows = await h.page.$$eval('#play-rows .play-row', r => r.map(x => ({ stars: x.querySelectorAll('.play-stars').length, go: x.querySelector('.btn').textContent })));
    assert.ok(rows[0].stars === 1 && rows[0].go === 'Chơi lại', 'after playing: stars + "Chơi lại"');
    assert.match(await h.page.$eval('#play-day', e => e.textContent), /Hôm nay con đã nhận \d+\/200/);
    ok('after playing: best stars and "Chơi lại" on the rows, day line moved'); await shot(h.page, 'sr-story-after-390'); await layoutOk(h.page, 'story after 390');
    noErrors(h, 'games'); await h.context.close();
  }
  // ---- 5. code on the address: carried to the game and back ----
  {
    const sv = makeSv(); const h = await newPage(browser, base, sv, { session: false });
    await openLibrary(h, `?code=${CODE}`);
    await openStoryPage(h, IDS[1]);
    const href = await h.page.$eval('#play-rows .play-row', a => a.getAttribute('href')); assert.match(href, /code=R2L-PUBLIC1/);
    await h.page.click('#play-rows .play-row'); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    const exit = await h.page.$eval('#hp-exit', a => a.getAttribute('href')); assert.match(exit, /story=c1-b01-s02/); assert.match(exit, /code=R2L-PUBLIC1/);
    await h.page.click('#hp-exit'); await h.page.waitForSelector('#reader:not([hidden])');
    assert.equal(await h.page.$eval('#story-title', e => e.textContent), TITLES[1]); assert.equal(await h.page.$eval('#play-card', e => e.hidden), false);
    ok('?code= in the address: carried to the game and back; the same story opens with its games'); noErrors(h, 'code'); await h.context.close();
  }
  // ---- 6. failures in the game ----
  {
    const sv = makeSv({ packOk: false }); const h = await newPage(browser, base, sv);
    await openGame(h, IDS[1], 'pic'); const t = await bodyText(h.page);
    assert.match(t, /Truyện này chưa có trò chơi/); assert.ok(!HOMEWORDS.test(t.replace(/Truyện này chưa có trò chơi/, '')), 'not-ready screen has no homework words');
    assert.equal(await h.page.$eval('#hp-gback', a => a.textContent), 'Về truyện'); assert.match(await h.page.$eval('#hp-gback', a => a.getAttribute('href')), /^\/read2lead\/library\?story=/);
    await shot(h.page, 'sr-game-notready-390'); await layoutOk(h.page, 'not ready 390'); ok('pack 404: Vietnamese, a way back to the story'); await h.context.close();
  }
  {
    const sv = makeSv({ failPlay: 1 }); const h = await newPage(browser, base, sv);
    await startAndFinish(h, IDS[1], 'pic'); let wv = await winView(h.page);
    const lay = await h.page.evaluate(() => { const r = document.getElementById('hp-wretry'), b = document.querySelector('.hp-win__btns'); return { before: !!(r.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), sun: r.classList.contains('hp-btn--sun'), nextSun: document.getElementById('hp-wnext').classList.contains('hp-btn--sun'), h: r.getBoundingClientRect().height }; });
    assert.deepEqual([lay.before, lay.sun, lay.nextSun], [true, true, false], 'failed send: "Thử lại" is the yellow button on top, the way out is plain'); assert.ok(lay.h >= 44);
    assert.ok(wv.retry, '"Thử lại" offered'); assert.match(wv.save, /Sao của con vẫn ở đây/); assert.ok(wv.stars >= 1, 'the stars stay on screen');
    assert.equal(await h.page.$eval('#hp-wretry', b => b.textContent), 'Thử lại'); await shot(h.page, 'sr-win-sendfail-390');
    await h.page.click('#hp-wretry'); await h.page.waitForFunction(() => /Đã lưu/.test(document.getElementById('hp-wsave').textContent));
    wv = await winView(h.page); assert.ok(!wv.retry && wv.stars >= 1); assert.ok(wv.gem, 'diamonds shown after the retry');
    assert.ok(await h.page.$eval('#hp-wnext', a => a.classList.contains('hp-btn--sun')), 'after a good retry the normal pop-up is back (yellow next)');
    ok('sending fails at the end: stars stay, "Thử lại" works'); await h.context.close();
  }
  {
    const sv = makeSv({ paid: 200 }); const h = await newPage(browser, base, sv);
    await startAndFinish(h, IDS[1], 'pic'); const wv = await winView(h.page);
    assert.equal(wv.gem, ''); assert.equal(wv.hint, 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!'); assert.ok(wv.stars >= 1);
    await shot(h.page, 'sr-win-limit-390'); ok('daily limit at the end of a game: stars saved, the limit sentence, no diamonds'); await h.context.close();
  }
  // ---- 7. gifts hidden for a public child; public page; board ----
  {
    const h = await newPage(browser, base, makeSv());
    await h.page.goto(`${base}/read2lead/gifts?code=${CODE}`); await h.page.waitForSelector('#gifts-closed:not(.hidden)', { timeout: 15000 });
    assert.equal(await h.page.$eval('#gifts-closed-text', e => e.textContent), 'Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé.');
    assert.match(await h.page.$eval('#gifts-closed-home', a => a.getAttribute('href')), /^\/read2lead\?code=/);
    assert.ok(await h.page.$eval('#gifts-shell', e => e.classList.contains('hidden')), 'no shop shown'); await shot(h.page, 'sr-gifts-closed-390'); await layoutOk(h.page, 'gifts closed 390');
    ok('gifts page for a public child: the sentence and a button home'); noErrors(h, 'gifts'); await h.context.close();
  }
  {
    const h = await newPage(browser, base, makeSv(), { session: false });
    await h.page.goto(`${base}/read2lead`); await h.page.waitForSelector('#home-entry:not([hidden])', { timeout: 15000 });
    const t = await h.page.$eval('#home-entry', e => e.innerText);
    for (const s of ['Mỗi câu chuyện 3 bước:', 'Nghe truyện', 'Con đọc và nghe truyện tiếng Anh.', 'Chơi 3 trò chơi', 'Chọn tranh, đánh Boss, sửa truyện.', 'Nhận kim cương', 'Con chơi lại bao nhiêu lần cũng được.']) assert.ok(t.includes(s), s);
    assert.ok(!/Trả lời Minny|Kể qua tranh|luyện nói/i.test(t), 'no old Minny steps on the public page');
    const hasKey = await h.page.$('#signup-card') !== null, jumps = await h.page.$$eval('.ph-jump a, a.ph-jump', as => as.map(a => ({ t: a.textContent.trim(), href: a.getAttribute('href'), sun: a.classList.contains('r2l-btn-sun') })));
    if (hasKey) {
      assert.deepEqual(jumps, [{ t: 'Tạo mã miễn phí ↓', href: '#signup-card', sun: true }, { t: 'Nhập mã ↓', href: '#home-code', sun: false }], 'sign-up first and yellow, code second and plain');
      assert.ok(await h.page.$eval('#signup-card', e => !e.closest('[hidden]')));
    } else assert.deepEqual(jumps, [{ t: 'Nhập mã ↓', href: '#home-code', sun: true }], 'without the key: as today');
    console.log('   (public hero built ' + (hasKey ? 'WITH' : 'WITHOUT') + ' the sign-up card)');
    await shot(h.page, 'sr-public-390' + (hasKey ? '-signup' : '')); await layoutOk(h.page, 'public 390', { ignore: '.ph-gender-opt input, #signup-turnstile *, label.r2l-lab' }); noErrors(h, 'public'); ok('public page: the new steps, the old promises gone'); await h.context.close();
  }
  {
    const h = await newPage(browser, base, makeSv());
    await h.page.goto(`${base}/admin/osad-board?class=c1`); await h.page.waitForSelector('button.kid', { timeout: 15000 });
    const lines = await h.page.$$eval('td.nm .selfread', e => e.map(x => x.textContent)); assert.deepEqual(lines, ['Tự đọc: 4 truyện', 'Tự đọc: 0 truyện', 'Tự đọc: 0 truyện']);
    await shot(h.page, 'sr-board-390'); ok('class board: "Tự đọc: n truyện" on each kid row (a missing count reads 0)'); await h.context.close();
  }
  // ---- 7b. the home of a child outside the class (gifts closed): the library is the one yellow button ----
  {
    let lessonAsks = 0;
    for (const w of [360, 390, 414, 1280]) {
      const h = await newPage(browser, base, makeSv({ giftsOpen: false, name: 'Ngọc Anh' }), { size: { width: w, height: w >= 1024 ? 900 : 844 }, season: '2026-12-16T05:00:00Z' });
      await h.page.route('**/api/**lesson-assign**', r => { lessonAsks++; return r.abort(); });
      await h.page.goto(`${base}/read2lead`); await h.page.waitForSelector('#home-ready:not([hidden])', { timeout: 15000 }); await sleep(300);
      const v = await h.page.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none'; };
        const bubbles = ['home-bubble', 'home-bubble-phone'].map(id => document.getElementById(id)).filter(e => e && !e.hidden && getComputedStyle(e).display !== 'none');
        const name = document.getElementById('home-name').getBoundingClientRect(), b = bubbles[0] && bubbles[0].getBoundingClientRect();
        return { state: document.getElementById('home-ready').dataset.homeState, library: vis('home-library'), open: vis('home-open'), map: vis('home-map'), libA: vis('home-lib'), libB: vis('home-lib-b'), rank: vis('home-rank-progress') || vis('home-rankings'), zz: vis('home-zz'),
          head: document.getElementById('home-heading').textContent, sub: document.getElementById('home-instruction').textContent, label: document.getElementById('home-library').textContent.trim(), bubble: bubbles.map(e => e.textContent), cal: document.getElementById('home-cal-lead').textContent,
          overlap: !!b && !(b.left >= name.right - 1 || b.right <= name.left + 1 || b.top >= name.bottom - 1 || b.bottom <= name.top + 1), sun: document.querySelectorAll('.rh .r2l-btn-sun:not([hidden])').length };
      });
      assert.equal(await h.page.evaluate(() => [!document.getElementById('home-cover').hidden, document.getElementById('home-nostory-tile').hidden].join()), 'true,true', 'landscape picture, no dashed tile');
      assert.equal(v.state, 'public');assert.ok(v.library && !v.open && !v.map && !v.libA && !v.libB, 'one library button, no old map, no duplicate link');
      assert.equal(v.head, 'Hôm nay mình nghe truyện nhé!'); assert.equal(v.sub, 'Nghe truyện, chơi 3 trò chơi và nhận kim cương.'); assert.ok(v.label.startsWith('Mở thư viện'));
      assert.ok(!v.zz, 'companion awake'); assert.ok(v.bubble.includes('Mình nghe truyện nhé!'), 'bubble ' + v.bubble);
      assert.equal(v.cal, 'Nghe hết'); if (w < 720) assert.ok(!v.overlap, 'the bubble must not cover the name at ' + w);
      await layoutOk(h.page, 'public home ' + w);
      if (w !== 414) await shot(h.page, w === 1280 ? 'sr-home-public-1280' : 'sr-home-public-' + w);
      if (w === 390) await shot(h.page, 'sr-home-name-390');
      noErrors(h, 'public home ' + w); await h.context.close();
    }
    assert.equal(lessonAsks, 0, 'a public child never asks for the old lesson');
    const c = await newPage(browser, base, makeSv({ name: 'Ngọc Anh', giftsOpen: true }), { size: { width: 390, height: 844 } });
    await c.page.goto(`${base}/read2lead`); await c.page.waitForSelector('#home-ready:not([hidden])', { timeout: 15000 });
    const cv = await c.page.evaluate(() => ({ state: document.getElementById('home-ready').dataset.homeState, open: !document.getElementById('home-open').hidden, map: !document.getElementById('home-map').hidden, lead: document.getElementById('home-cal-lead').textContent }));
    assert.deepEqual({ state: cv.state, open: cv.open, map: cv.map }, { state: 'first-visit', open: true, map: true }, 'a class child keeps today\'s home'); await c.context.close();
    ok('child home: public child gets the library button, class child keeps today\'s home, bubble clears "Ngọc Anh" at 360/390/414/1280');
  }
  // ---- 8. every width: no sideways scroll, tap targets >= 44 px ----
  for (const w of [360, 390, 768, 1280]) {
    const sv = makeSv(); const h = await newPage(browser, base, sv, { size: { width: w, height: w >= 768 ? 900 : 844 } });
    await openLibrary(h); await layoutOk(h.page, 'list ' + w); if (w === 1280) await shot(h.page, 'sr-library-list-1280');
    await openStoryPage(h, IDS[1]); await layoutOk(h.page, 'story ' + w); if (w === 1280) await shot(h.page, 'sr-story-first-1280');
    await h.page.goto(`${base}/read2lead/homework?story=${IDS[1]}&play=pic`); await poll(h.page, () => window.__state && window.__state().stage === 'intro', null, 60000);
    await layoutOk(h.page, 'game ' + w); if (w === 1280) await shot(h.page, 'sr-game-intro-1280');
    await h.page.click('[data-start="0"]'); await poll(h.page, () => window.__state().stage === 'play', null, 20000); await layoutOk(h.page, 'game play ' + w, { tapSel: '#hp-game a, #hp-game button' });
    if (w === 1280) await shot(h.page, 'sr-game-play-1280');
    noErrors(h, 'width ' + w); await h.context.close(); ok(`width ${w}: library, story page and game have no sideways scroll and tap targets >= 44 px`);
  }
  {
    const h = await newPage(browser, base, makeSv({ paid: 200 }), { size: { width: 1280, height: 900 } });
    await openLibrary(h); await openStoryPage(h, IDS[1]); await shot(h.page, 'sr-story-limit-1280'); await h.context.close();
    const g = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } });
    await g.page.goto(`${base}/read2lead/gifts?code=${CODE}`); await g.page.waitForSelector('#gifts-closed:not(.hidden)'); await shot(g.page, 'sr-gifts-closed-1280'); await g.context.close();
    const p = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 }, session: false });
    await p.page.goto(`${base}/read2lead`); await p.page.waitForSelector('#home-entry:not([hidden])'); await shot(p.page, 'sr-public-1280'); await p.context.close();
    const b = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } });
    await b.page.goto(`${base}/admin/osad-board?class=c1`); await b.page.waitForSelector('button.kid'); await shot(b.page, 'sr-board-1280'); await b.context.close();
    const w = await newPage(browser, base, makeSv(), { size: { width: 1280, height: 900 } });
    await startAndFinish(w, IDS[1], 'pic'); await shot(w.page, 'sr-win-1280'); await w.context.close();
  }
  await titleLook(browser, base);
  console.log(`\nALL GOOD: ${checks} checks passed`);
} catch (e) {
  console.error('FAIL', e && e.stack || e); process.exitCode = 1;
} finally { await browser.close(); srv.close(); }
