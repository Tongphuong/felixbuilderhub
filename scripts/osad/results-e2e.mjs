#!/usr/bin/env node
// R2L-GAME-RESULTS (screens): the "Kết quả game" box on the marking screen and the kid dialog on the homework board,
// in REAL Chrome against the built dist/, the server stubbed by route interception (answer shape = spec 2.1 / 2.2).
// Launched by hand (not part of npm test):   npx astro build && node scripts/osad/results-e2e.mjs [--shots <dir>]
// Made-up kids, stories and codes only. Sizes 360, 390, 768, 1280.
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
const shotsDir = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
const SIZES = [360, 390, 768, 1280];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const ok = (m) => { checks++; console.log('PASS ' + m); };

// ---------- made-up data ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'results-e2e-'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x4a90e2:s=320x180:d=20', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=20', '-shortest', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', path.join(tmp, 'v.mp4')]);
const VIDEO = fs.readFileSync(path.join(tmp, 'v.mp4'));
const st = (id, title, best, plays, state) => ({ id, title, best, plays, state });
const story = (over = {}) => ({
  task_id: 't1', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', game_ready: true,
  stations: [st('pic', 'Which picture?', 3, 1, 'passed'), st('boss', 'Boss Battle', 2, 3, 'passed'), st('fix_mem', 'Fix the Story', 2, 2, 'passed'), st('say', 'Say it like the book', 3, 1, 'passed')],
  bonus: [{ id: 'rain', title: 'Word Rain', best: 2, plays: 1 }], listens: 12,
  missed: [{ item: 'quiz.0', text: 'What does the child wonder?', answer: 'how birds chew their food' }, { item: 'fix.1', text: '“wash” → “chew”', answer: 'How do they chew their food?' }],
  video: { status: 'submitted' }, ...over,
});
const DUC_1 = story({ listens: 4, stations: [st('pic', 'Which picture?', 2, 1, 'tried'), st('boss', 'Boss Battle', 1, 1, 'tried'), st('fix_mem', 'Fix the Story', 0, 0, 'open'), st('say', 'Say it like the book', 0, 0, 'locked')], bonus: [], missed: [{ item: 'q', text: 'Which food is NOT in the story?', answer: 'fish' }], video: { status: 'todo' } });
const DUC_2 = story({ task_id: 't2', story_key: 'L1_Jan_29', title: 'Yellow', listens: 0, stations: [st('pic', 'Which picture?', 0, 0, 'open'), st('boss', 'Boss Battle', 0, 0, 'locked'), st('fix_mem', 'Fix the Story', 0, 0, 'locked'), st('say', 'Say it like the book', 0, 0, 'locked')], bonus: [], missed: [], video: { status: 'todo' } });
const KIDS = {   // code -> what the marking box shows for that kid (distinct numbers, so a mix-up is visible)
  'AN-1': { name: 'An', story: story({ listens: 12 }) },
  'HA-2': { name: 'Hà', story: story({ listens: 3, stations: [st('pic', 'Which picture?', 3, 1, 'passed'), st('boss', 'Boss Battle', 2, 1, 'passed'), st('fix_mem', 'Fix the Story', 2, 2, 'passed'), st('say', 'Say it like the book', 0, 0, 'open')], bonus: [], missed: [] }) },
};
const kidNames = [['Minh', 'AN-0'], ['An', 'AN-1'], ['Bảo', 'BA-4'], ['Chi', 'CH-5'], ['Đức', 'DU-3'], ['Hà', 'HA-2'], ['Dũng', 'DU-6'], ['Lan', 'LA-7']];
const dots = ['passed', 'passed', 'tried', 'open'];
const cell = (v) => ({ stations: Object.fromEntries(['pic', 'boss', 'fix_mem', 'say'].map((k, i) => [k, { state: dots[i], best: 0, plays: 0 }])), video: { status: v } });
const classes = [{ id: 'c1', name: 'Lớp Sao Mai', students: kidNames.map(([n, c]) => ({ code: c, student_name: n })) }];
const boardReply = () => ({
  ok: true, week_start: '2026-12-14', due_date: '2026-12-20', weeks: ['2026-12-14'],
  stories: [{ task_id: 't1', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', mode: 'retell', game_ready: true }, { task_id: 't2', story_key: 'L1_Jan_29', title: 'Yellow', mode: 'retell', game_ready: true }],
  rows: kidNames.map(([n, c], i) => ({ code: c, student_name: n, stories: { t1: cell(i % 3 === 0 ? 'marked' : 'todo'), t2: cell('todo') }, listens: 12 - i, owed: [] })),
  missed: [], summary: { students: 8, passed_all: 2, submitted: 3, unmarked: 2 },
});
const submissions = {
  ok: true,
  submissions: [
    { code: 'AN-1', student_name: 'An', id: 's1', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', mode: 'retell', submitted_at: '2026-12-15T12:42:00Z', task_id: 't1', mark: null },
    { code: 'HA-2', student_name: 'Hà', id: 's2', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', mode: 'retell', submitted_at: '2026-12-15T13:10:00Z', task_id: 't1', mark: null },
    { code: 'AN-0', student_name: 'Minh', id: 's3', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', mode: 'retell', submitted_at: '2026-12-15T11:00:00Z', task_id: 't1', mark: { diamonds: 15, note: '', marked_at: '2026-12-15T15:00:00Z' } },
    { code: 'CH-5', student_name: 'Chi', id: 's4', story_key: 'L1_Feb_04', title: 'What Do Birds Eat?', mode: 'retell', submitted_at: '2026-12-15T10:00:00Z', task_id: 't1', mark: { diamonds: 20, note: '', marked_at: '2026-12-15T15:00:00Z' } },
  ],
  students: kidNames.map(([n, c]) => ({ code: c, student_name: n })),
  assignments: [{ task_id: 't1', story_key: 'L1_Feb_04', mode: 'retell', assigned_at: '2026-12-14T01:00:00Z', due_date: '2026-12-20', codes: kidNames.map(([, c]) => c) }],
};

// ---------- static server for dist ----------
function serveDist() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
  const srv = http.createServer((req, res) => {
    let file = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file = file + '/index.html';
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}

// ---------- the stubbed server; `mode[code]` decides how the results call behaves ----------
// 'ok' | 'fail' (500) | '404' | 'unreadable' | 'garbage' (200, not JSON) | 'hold' (waits for release(code))
async function newPage(browser, base, size, ctl) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: size.width < 600 ? 2 : 1 });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/fonts.g*/**', (r) => r.abort());
  await context.route('**/api/admin/**', async (route) => {
    const u = new URL(route.request().url()), p = u.pathname;
    ctl.log.push(route.request().method() + ' ' + p + u.search);
    if (p === '/api/admin/classes') return json(route, { ok: true, classes });
    if (p === '/api/admin/osad-catalogue') return json(route, { ok: true, stories: [{ key: 'L1_Feb_04', level: 1, month: 'Feb', num: 4, title: 'What Do Birds Eat?' }] });
    if (p === '/api/admin/classes/c1/osad-submissions') {
      if (u.searchParams.get('sub')) return route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO });
      if (ctl.two) {   // a Level 1 kid: An also handed in the week's second story
        return json(route, { ...submissions,
          submissions: [...submissions.submissions, { code: 'AN-1', student_name: 'An', id: 's5', story_key: 'L1_Jan_29', title: 'Yellow', mode: 'retell', submitted_at: '2026-12-15T12:50:00Z', task_id: 't2', mark: null }],
          assignments: [...submissions.assignments, { task_id: 't2', story_key: 'L1_Jan_29', mode: 'retell', assigned_at: '2026-12-14T01:00:00Z', due_date: '2026-12-20', codes: kidNames.map(([, c]) => c) }] });
      }
      return json(route, submissions);
    }
    if (p === '/api/admin/classes/c1/osad-grade') { ctl.grades.push(JSON.parse(route.request().postData())); const b = ctl.grades.at(-1); return json(route, { ok: true, mark: { diamonds: b.diamonds, note: b.note } }); }
    if (p === '/api/admin/classes/c1/osad-board') return json(route, boardReply());
    if (p === '/api/admin/classes/c1/osad-results') {
      const code = u.searchParams.get('code'), task = u.searchParams.get('task'), week = u.searchParams.get('week');
      const hk = ctl.mode[code + '|' + task] ? code + '|' + task : code;   // a mode can be set for one kid+story or for the whole kid
      const m = ctl.mode[hk] || 'ok';
      ctl.asked.push({ code, task, week });
      if (m === 'hold') await new Promise((res) => { (ctl.held[hk] ||= []).push(res); });
      if (m === 'fail') return json(route, { ok: false, error_vi: 'x' }, 500);
      if (m === '404') return json(route, { ok: false, error: 'not_found', error_vi: 'Không tìm thấy.' }, 404);
      if (m === 'unreadable') return json(route, { ok: true, unreadable: true, stories: [] });
      if (m === 'garbage') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>oops' });
      if (m === 'odd') return json(route, { ok: true, student_name: 'X', stories: [{ title: 5, stations: 'no' }, null] });
      if (week && code === 'DU-3') return json(route, { ok: true, student_name: 'Đức', week_start: week, due_date: '2026-12-20', stories: [ctl.longTitle ? { ...DUC_1, title: 'Supercalifragilisticexpialidocious'.repeat(3) } : DUC_1, DUC_2] });
      if (!week && task === 't2') return json(route, { ok: true, student_name: 'An', stories: [story({ task_id: 't2', story_key: 'L1_Jan_29', title: 'Yellow', listens: 7, bonus: [], missed: [] })] });
      if (week) return json(route, { ok: true, student_name: 'An', week_start: week, due_date: '2026-12-20', stories: [story(), story({ task_id: 't2', title: 'Yellow', video: { status: 'marked', mark: { diamonds: 20 } } })] });
      const k = KIDS[code] || KIDS['AN-1'];
      return json(route, { ok: true, student_name: k.name, stories: [k.story] });
    }
    return json(route, { ok: false }, 404);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { page, context, errors };
}
const release = (ctl, code) => { for (const r of ctl.held[code] || []) r(); ctl.held[code] = []; };
const newCtl = () => ({ mode: {}, held: {}, asked: [], grades: [], log: [] });
const noSideways = async (page, sel, what) => {
  const r = await page.evaluate((s) => { const e = document.querySelector(s); return { sw: e.scrollWidth, cw: e.clientWidth, doc: document.documentElement.scrollWidth, iw: innerWidth }; }, sel);
  assert.ok(r.sw <= r.cw + 1 && r.doc <= r.iw + 1, `${what}: nothing overflows sideways (${JSON.stringify(r)})`);
};

// ================= marking screen =================
async function openMarking(browser, base, size, ctl, query = '') {
  const env = await newPage(browser, base, size, ctl);
  await env.page.goto(`${base}/admin/classes?class=c1&mark=1${query}`);
  await env.page.waitForSelector('#hwm:not([hidden]) #hwm-name:not(:empty)');
  return env;
}
const boxText = (page) => page.locator('#hwm-results').innerText();

async function markingScenarios(browser, base) {
  for (const w of SIZES) {
    const size = { width: w, height: w >= 1000 ? 860 : 900 };
    // --- 1. a good answer: the box, the same stars, details open on a computer and closed on a phone
    let ctl = newCtl();
    let env = await openMarking(browser, base, size, ctl);
    let { page } = env;
    await page.waitForSelector('#hwm-results .gr-list');
    let t = await boxText(page);
    assert.match(t, /Kết quả game/); assert.match(t, /nghe 12 lần/); assert.match(t, /Which picture\?/); assert.match(t, /Chơi thêm: Word Rain/);
    assert.equal(await page.locator('#hwm-results .gr-row').count(), 4);
    assert.equal(await page.locator('#hwm-results .gr-row').first().locator('[role=img]').getAttribute('aria-label'), '3 trên 3 sao');
    assert.equal(await page.locator('#hwm-results details').evaluate((d) => d.open), w >= 1024, 'wrong-question list: open on a computer, closed on a phone');
    assert.deepEqual(ctl.asked[0], { code: 'AN-1', task: 't1', week: null });
    await noSideways(page, '#hwm', `marking ${w}`);
    ok(`marking ${w}: the box shows the answer (stars, 🎧, bonus, wrong-question list ${w >= 1024 ? 'open' : 'closed'}) and nothing overflows`);
    assert.ok((await page.locator('#hwm-results summary').first().boundingBox()).height >= 44, 'the wrong-question summary is at least 44px tall');
    // order on a phone: video, then the box, then Tặng kim cương
    if (w < 1000) {
      const y = async (s) => (await page.locator(s).first().boundingBox()).y;
      assert.ok((await y('#hwm-vid')) < (await y('#hwm-results')) && (await y('#hwm-results')) < (await y('#hwm-panel')), 'phone order: video, box, 💎');
      ok(`marking ${w}: order is video, then the box, then Tặng kim cương`);
    }
    assert.deepEqual(env.errors, []);
    await env.context.close();
  }

  const size = { width: 390, height: 900 };
  // --- 2. a SLOW answer: marking works in full; the video is not restarted; 💎 and note untouched; save moves on; a late answer never lands on the next kid
  let ctl = newCtl(); ctl.mode['AN-1'] = 'hold';
  let env = await openMarking(browser, base, size, ctl);
  let { page } = env;
  await page.waitForSelector('#hwm-results .gr-state');
  assert.match(await boxText(page), /Đang xem kết quả game…/);
  const src0 = await page.locator('#hwm-vid').getAttribute('src');
  assert.ok(src0 && /sub=s1/.test(src0), 'the video has its source while results are still loading');
  await page.evaluate(() => { const v = document.getElementById('hwm-vid'); window.__loads = 0; v.addEventListener('loadstart', () => window.__loads++); });
  await page.locator('.hwm__q', { hasText: /^30$/ }).click();
  await page.fill('#hwm-note', 'Kể đủ ý nhé');
  assert.match(await page.locator('#hwm-save').innerText(), /Lưu \+30💎/);
  assert.equal(await page.locator('#hwm-save').isEnabled(), true);
  ok('marking 390: while results are slow, 💎 can be chosen, the note typed and Lưu is enabled');
  // release An's answer WHILE An is still on screen: box fills in; video/💎/note untouched
  release(ctl, 'AN-1');
  await page.waitForSelector('#hwm-results .gr-list');
  assert.equal(await page.locator('#hwm-vid').getAttribute('src'), src0, 'the video source did not change');
  assert.equal(await page.evaluate(() => window.__loads), 0, 'the video did not restart (no new load)');
  assert.equal(await page.inputValue('#hwm-note'), 'Kể đủ ý nhé');
  assert.equal(await page.locator('.hwm__q', { hasText: /^30$/ }).getAttribute('aria-pressed'), 'true');
  ok('marking 390: a result that arrives later does not restart the video, nor touch the chosen 💎 or the note');
  await env.context.close();

  // late answer: An held, save An, Hà shows; release An -> Hà's box must still be Hà's
  ctl = newCtl(); ctl.mode['AN-1'] = 'hold';
  env = await openMarking(browser, base, size, ctl); page = env.page;
  await page.waitForSelector('#hwm-results .gr-state');
  await page.locator('.hwm__q', { hasText: /^10$/ }).click();
  await page.locator('#hwm-save').click();
  await page.waitForFunction(() => document.getElementById('hwm-name').textContent === 'Hà');
  await page.waitForSelector('#hwm-results .gr-list');
  assert.match(await boxText(page), /nghe 3 lần/);
  release(ctl, 'AN-1'); await sleep(400);
  const t = await boxText(page);
  assert.match(t, /nghe 3 lần/); assert.doesNotMatch(t, /nghe 12 lần/);
  assert.equal(await page.locator('#hwm-name').innerText(), 'Hà');
  assert.equal(ctl.grades.length, 1); assert.equal(ctl.grades[0].diamonds, 10);
  ok('marking 390: a late answer for An never shows on Hà (and Lưu still saved An and moved on)');
  await env.context.close();

  // both held, released in the "wrong" order
  ctl = newCtl(); ctl.mode['AN-1'] = 'hold'; ctl.mode['HA-2'] = 'hold';
  env = await openMarking(browser, base, size, ctl); page = env.page;
  await page.waitForSelector('#hwm-results .gr-state');
  await page.locator('.hwm__q', { hasText: /^5$/ }).click(); await page.locator('#hwm-save').click();
  await page.waitForFunction(() => document.getElementById('hwm-name').textContent === 'Hà');
  release(ctl, 'AN-1'); await sleep(300);
  assert.match(await boxText(page), /Đang xem kết quả game…/, "Hà's box is still loading after An's answer came");
  release(ctl, 'HA-2'); await page.waitForSelector('#hwm-results .gr-list');
  assert.match(await boxText(page), /nghe 3 lần/);
  ok("marking 390: An's answer first, Hà's later: Hà's box waits for Hà's own answer");
  await env.context.close();

  // --- 3. failure, 404 (older server), unreadable, garbage, odd shape: one line + Thử lại; marking intact; retry works
  for (const m of ['fail', '404', 'unreadable', 'garbage', 'odd']) {
    ctl = newCtl(); ctl.mode['AN-1'] = m;
    env = await openMarking(browser, base, size, ctl); page = env.page;
    await page.waitForSelector('#hwm-results .gr-retry');
    assert.match(await boxText(page), /Chưa đọc được kết quả game\./);
    assert.doesNotMatch(await boxText(page), /error|undefined|NaN|\[object|Failed|404|500/i);
    assert.ok((await page.locator('#hwm-results .gr-retry').boundingBox()).height >= 44);
    await page.locator('.hwm__q', { hasText: /^20$/ }).click();
    assert.match(await page.locator('#hwm-save').innerText(), /Lưu \+20💎/);
    assert.ok(await page.locator('#hwm-vid').getAttribute('src'));
    // a re-draw of the screen (resize) must not ask again or flip the line
    const asked = ctl.asked.length; await page.setViewportSize({ width: 392, height: 900 }); await sleep(150);
    assert.equal(ctl.asked.length, asked, 'no new request just from a re-draw');
    delete ctl.mode['AN-1'];
    await page.locator('#hwm-results .gr-retry').click();
    await page.waitForSelector('#hwm-results .gr-list');
    assert.match(await boxText(page), /nghe 12 lần/);
    await page.locator('#hwm-save').click();
    await page.waitForFunction(() => document.getElementById('hwm-name').textContent === 'Hà');
    assert.equal(ctl.grades.length, 1);
    assert.deepEqual(env.errors, [], m);
    ok(`marking 390: results ${m}: one line + Thử lại, marking works, Thử lại then shows the box`);
    await env.context.close();
  }

  // --- 4. kept for the session: go to Hà and back to An (from the "Tiếp theo" list): no second request
  ctl = newCtl();
  env = await openMarking(browser, base, size, ctl); page = env.page;
  await page.waitForSelector('#hwm-results .gr-list');
  await page.locator('.hwm__li', { hasText: 'Hà' }).click();
  await page.waitForFunction(() => document.getElementById('hwm-name').textContent === 'Hà');
  await page.waitForSelector('#hwm-results .gr-list');
  await page.locator('.hwm__li', { hasText: 'An' }).click();
  await page.waitForFunction(() => document.getElementById('hwm-name').textContent === 'An');
  assert.match(await boxText(page), /nghe 12 lần/);
  assert.equal(ctl.asked.filter((a) => a.code === 'AN-1').length, 1, 'An was asked once');
  ok('marking: answers are kept for the session per kid and week (An asked once)');
  await env.context.close();

  // --- 5. ONE kid, TWO stories (every Level 1 kid): each story shows its own results, also when story 1 answers late
  for (const late of [false, true]) {
    ctl = newCtl(); ctl.two = true; if (late) ctl.mode['AN-1|t1'] = 'hold';
    env = await openMarking(browser, base, size, ctl); page = env.page;
    assert.equal(await page.locator('#hwm-name').innerText(), 'An');
    if (late) { await page.waitForSelector('#hwm-results .gr-state'); } else { await page.waitForSelector('#hwm-results .gr-list'); assert.match(await boxText(page), /nghe 12 lần/); }
    await page.selectOption('#hwm-week', 't2');
    await page.waitForFunction(() => document.querySelector('#hwm-results .gr-list') !== null);
    assert.match(await boxText(page), /nghe 7 lần/, 'story 2 shows story 2');
    assert.equal(await page.locator('#hwm-name').innerText(), 'An');
    if (late) {
      release(ctl, 'AN-1|t1'); await sleep(400);
      assert.match(await boxText(page), /nghe 7 lần/, "story 1's late answer never shows on story 2");
      assert.doesNotMatch(await boxText(page), /nghe 12 lần/);
    }
    await page.selectOption('#hwm-week', 't1');
    await page.waitForFunction(() => /nghe 12 lần/.test(document.getElementById('hwm-results').innerText));
    assert.doesNotMatch(await boxText(page), /nghe 7 lần/);
    assert.equal(ctl.asked.filter((a) => a.code === 'AN-1' && a.task === 't1').length, 1, 'story 1 asked once');
    assert.equal(ctl.asked.filter((a) => a.code === 'AN-1' && a.task === 't2').length, 1, 'story 2 asked once');
    assert.deepEqual(env.errors, []);
    ok(`marking 390: one kid, two stories: story 1 and story 2 each show their own results${late ? ", also when story 1's answer arrives late" : ''}`);
    await env.context.close();
  }
}

// ================= board dialog =================
async function openBoard(browser, base, size, ctl) {
  const env = await newPage(browser, base, size, ctl);
  await env.page.goto(`${base}/admin/osad-board?class=c1`);
  await env.page.waitForSelector('button.kid');
  return env;
}
const kidBtn = (page, name) => page.locator('button.kid', { hasText: new RegExp('^' + name + '$') });
const dlgText = (page) => page.locator('.kv-c').innerText();

async function boardScenarios(browser, base) {
  for (const w of SIZES) {
    const size = { width: w, height: w >= 1000 ? 900 : 844 };
    let ctl = newCtl(), env = await openBoard(browser, base, size, ctl), page = env.page;
    assert.ok((await kidBtn(page, 'Đức').boundingBox()).height >= 44, 'the name is a 44px button');
    // opens at once with "Đang tải…" while the answer is held
    ctl.mode['DU-3'] = 'hold';
    await kidBtn(page, 'Đức').click();
    await page.waitForSelector('.kv-c');
    assert.match(await dlgText(page), /Đang tải…/);
    assert.equal(await page.locator('.kv-c').getAttribute('role'), 'dialog');
    assert.match(await page.locator('.kv-c').getAttribute('aria-label'), /Đức/);
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('.kv-c')), true, 'focus is inside the dialog on open');
    assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
    release(ctl, 'DU-3');
    await page.waitForSelector('.kv-c .gr-list');
    {
      const t = await dlgText(page);
      assert.match(t, /Đức/); assert.match(t, /Tuần 14\/12 – 20\/12/); assert.match(t, /What Do Birds Eat\?/); assert.match(t, /Yellow/);
      assert.match(t, /Chưa nộp/); assert.match(t, /Chưa chơi/); assert.match(t, /Chưa mở/); assert.match(t, /Câu con từng sai \(1\)/);
      assert.equal(await page.locator('.kv-c .gr').count(), 2);
    }
    assert.deepEqual(ctl.asked.at(-1), { code: 'DU-3', task: null, week: '2026-12-14' });
    const cols = await page.locator('.kv-g').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    assert.equal(cols, w >= 700 ? 2 : 1, 'two columns from 700px');
    const x = await page.locator('.kv-x').boundingBox(); assert.ok(x.width >= 52 && x.height >= 52);
    for (const b of await page.locator('.kv-c summary').all()) assert.ok((await b.boundingBox()).height >= 44);
    await noSideways(page, '.kv-c', `board dialog ${w}`);
    ok(`board ${w}: tap on a name opens the dialog at once, then shows both stories (${cols} column${cols > 1 ? 's' : ''}), ✕ is 52px, nothing overflows`);
    // Tab stays inside; Escape closes and focus returns to the name
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => !!document.activeElement.closest('.kv-c')), true, 'Tab stays inside'); }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.kv').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.className + '|' + document.activeElement.textContent), 'kid|Đức', 'focus is back on the name');
    assert.equal(await page.evaluate(() => document.body.style.overflow), '');
    ok(`board ${w}: Tab stays in the dialog; Escape closes it, focus goes back to the name, the page scrolls again`);
    assert.deepEqual(env.errors, []);
    await env.context.close();
  }
  const size = { width: 1280, height: 900 };
  // ✕, tap outside (inside taps do not close)
  let ctl = newCtl(), env = await openBoard(browser, base, size, ctl), page = env.page;
  await kidBtn(page, 'An').click(); await page.waitForSelector('.kv-c .gr-list');
  await page.locator('.kv-c h2').click(); assert.equal(await page.locator('.kv-c').count(), 1, 'a tap inside does not close');
  await page.mouse.click(20, 400); assert.equal(await page.locator('.kv').count(), 0, 'a tap outside closes');
  await kidBtn(page, 'An').click(); await page.waitForSelector('.kv-c .gr-list');
  await page.locator('.kv-x').click(); assert.equal(await page.locator('.kv').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'An');
  ok('board 1280: ✕ closes, tap outside closes, tap inside does not');
  // failures: line + Thử lại + retry
  for (const m of ['fail', '404', 'unreadable', 'garbage', 'odd']) {
    ctl.mode['DU-3'] = m;
    await kidBtn(page, 'Đức').click(); await page.waitForSelector('.kv-c .note-err');
    const t = await dlgText(page);
    assert.match(t, /Chưa đọc được kết quả của bạn này\./); assert.doesNotMatch(t, /error|undefined|NaN|\[object|Failed|404|500/i);
    assert.ok((await page.locator('[data-act=kidretry]').boundingBox()).height >= 44);
    delete ctl.mode['DU-3'];
    await page.locator('[data-act=kidretry]').click(); await page.waitForSelector('.kv-c .gr-list');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('.kv-c')), true);
    await page.keyboard.press('Escape');
    ok(`board: results ${m}: Vietnamese line + Thử lại, retry then shows the boxes`);
  }
  assert.deepEqual(env.errors, []);
  // late answer: Đức held, close, open An: An's dialog must stay An's
  ctl.mode['DU-3'] = 'hold';
  await kidBtn(page, 'Đức').click(); await page.waitForSelector('.kv-c');
  await page.keyboard.press('Escape');
  await kidBtn(page, 'An').click(); await page.waitForSelector('.kv-c .gr-list');
  release(ctl, 'DU-3'); await sleep(400);
  const t = await dlgText(page);
  assert.match(t, /^An/); assert.doesNotMatch(t, /NOT in the story|nghe 4 lần|nghe 0 lần/);
  ok("board: a late answer for Đức never shows in An's dialog");
  await env.context.close();

  // a call that hangs ends after 20 s in the failure line + Thử lại (the page clock is moved on, not waited for)
  ctl = newCtl(); ctl.mode['DU-3'] = 'hold';
  env = await newPage(browser, base, size, ctl); page = env.page;
  await page.clock.install();
  await page.goto(`${base}/admin/osad-board?class=c1`); await page.waitForSelector('button.kid');
  await kidBtn(page, 'Đức').click(); await page.waitForSelector('.kv-c');
  assert.match(await dlgText(page), /Đang tải…/);
  await page.clock.runFor(19000); assert.match(await dlgText(page), /Đang tải…/, 'still loading at 19 s');
  await page.clock.runFor(2000);
  await page.waitForSelector('.kv-c .note-err');
  assert.match(await dlgText(page), /Chưa đọc được kết quả của bạn này\./);
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.kv-c')), true, 'focus stays in the dialog');
  delete ctl.mode['DU-3']; release(ctl, 'DU-3');
  await page.locator('[data-act=kidretry]').click(); await page.waitForSelector('.kv-c .gr-list');
  ok('board 1280: a hanging call ends after 20 s in the failure line + Thử lại; retry then shows the boxes');
  await env.context.close();

  // one very long word in a story title: nothing scrolls sideways at 360
  ctl = newCtl(); ctl.longTitle = true;
  env = await openBoard(browser, base, { width: 360, height: 800 }, ctl); page = env.page;
  await kidBtn(page, 'Đức').click(); await page.waitForSelector('.kv-c .gr-list');
  assert.match(await dlgText(page), /Supercalifragilistic/);
  await noSideways(page, '.kv-c', 'board dialog, long title, 360');
  ok('board 360: a very long word in a story title does not make the dialog scroll sideways');
  await env.context.close();
}

// ================= pictures =================
async function shots(browser, base) {
  fs.mkdirSync(shotsDir, { recursive: true });
  for (const w of SIZES) {
    // the marking screen is a fixed full-screen view: a tall window shows it whole (as the approved pictures do)
    const size = { width: w, height: w >= 1000 ? 1130 : w === 768 ? 1500 : 1400 };
    let ctl = newCtl(), env = await openMarking(browser, base, size, ctl), page = env.page;
    await page.waitForSelector('#hwm-results .gr-list');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shotsDir, `${w === 1280 ? 'g3' : 'g2'}-${w}-built.png`) });
    await env.context.close();
    ctl = newCtl(); env = await openBoard(browser, base, { width: w, height: w >= 1000 ? 900 : 1000 }, ctl); page = env.page;
    await kidBtn(page, 'Đức').click(); await page.waitForSelector('.kv-c .gr-list'); await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(shotsDir, `${w === 1280 ? 'g4' : 'g5'}-${w}-built.png`) });
    await env.context.close();
  }
  console.log('pictures saved in ' + shotsDir);
}

if (!fs.existsSync(path.join(DIST, 'admin/osad-board/index.html'))) { console.error('dist/ is missing: run `npx astro build` first.'); process.exit(2); }
const { srv, base } = await serveDist();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let failed = false;
try {
  if (shotsDir) await shots(browser, base);
  await markingScenarios(browser, base);
  await boardScenarios(browser, base);
} catch (e) { failed = true; console.error('FAIL', e && e.stack || e); }
await browser.close(); srv.close();
console.log(`${failed ? 'FAILED' : 'ALL PASSED'}: ${checks} scenario checks`);
process.exit(failed ? 1 : 0);
