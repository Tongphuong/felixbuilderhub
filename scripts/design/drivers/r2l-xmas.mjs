// Christmas 2026 state driver for the fidelity harness:  --state-driver scripts/design/drivers/r2l-xmas.mjs   (R2L-XMAS-OSAD, Mark)
//
// States (contract built.state): christmas-homework-todo, christmas-homework-submitted, christmas-prize (home);
// watch-and-record, review-before-submit, submitted, camera-denied (the homework page); story-heard-to-end (the library page).
// Any OTHER state is handed to ./r2l.mjs unchanged (the island screens), so ONE driver serves both; `--season-now <ISO>` sets the season
// seam for those too (out-of-season check: --season-now 2027-01-02T10:00:00+07:00 must leave the island look).
//
// REAL (through the Worker rehearsal, scripts/r2l-release/rehearse.mjs --serve): the logged-in synthetic child (THIRD), the page's own
// scripts and DOM, the real progress / leaderboard responses, and the camera path (Chrome's fake camera + MediaRecorder).
// FABRICATED, every one declared (the rehearsal fixture has no OSAD catalogue / video in R2, and the clock is not December):
//  1. Season: `window.__R2L_SEASON_NOW__` (the product's own test seam, src/lib/r2l-season.mjs) is set before any page script.
//  2. VALUES inside the REAL /api/read2lead-progress response: `christmas` {active, today_vn, doors_open, next_door, hat_unlocked} and
//     `progress.homework_today` {task_id, story_key, title, mode, status, due_date}, plus name / diamonds / streak / rank (as the island driver).
//  3. /api/read2lead-osad-video answers a 61 KB sample mp4 (fixtures/xmas-homework-sample.mp4, synthetic) with Range support.
//  4. /api/read2lead-homework-submit answers the real 201 shape {ok, submission, diamonds_awarded, door_opened, christmas} (submitted state).
//  5. camera-denied: navigator.mediaDevices.getUserMedia rejects with NotAllowedError (Chrome runs with --use-fake-ui-for-media-stream, which
//     auto-GRANTS, so a real permission denial is impossible in this harness). The page's own handler then shows the screen.
//  6. Library: /api/read2lead-library answers 3 books / 1 story in the real shape, the book PDF is a tiny generated PDF (drawn boxes, no text),
//     the story audio is a generated silent WAV of the sample's length, and the `ended` event is dispatched on #story-audio (as the product's
//     own 60 s fallback would eventually do).
//  7. contract `texts_mode` / `state_texts` (the other modes/states of the same screen) are PROBED in extra pages of the same context (dub task;
//     uploading; before the audio ends; daily limit) and a missing string THROWS. The main capture is never changed by them.
// A state that cannot be reached THROWS "wrong state: ..." (a throw is a FAIL in the harness).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import r2lDriver, { SAMPLE, loadSample, ALT_SAMPLE_PATH, sampleProgress, sampleBoards, installRoutes, previewHatOption2, bindingExpectations } from './r2l.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, '..', 'fixtures');
export const XMAS_SAMPLE_PATH = path.join(FIX, 'xmas-sample.json');
export const XMAS_ALT_SAMPLE_PATH = path.join(FIX, 'xmas-sample-alt.json');
export const XMAS_STATES = ['christmas-homework-todo', 'christmas-homework-submitted', 'christmas-prize', 'watch-and-record', 'review-before-submit', 'submitted', 'camera-denied', 'story-heard-to-end'];
const HOME_KIND = { 'christmas-homework-todo': 'todo', 'christmas-homework-submitted': 'submitted', 'christmas-prize': 'prize' };
const CODE = 'R2L-SYNTHETIC-THIRD', LOGIN = 'e'.repeat(32);
const DEFAULT_SEASON = '2026-12-05T10:00:00+07:00';

// ---- samples: the island sample with the Christmas values laid over it (`--sample <path>` is the ALT pair) ---------------------------
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
export function loadXmasSample(file) {
  const alt = !!file && path.resolve(file) !== path.resolve(XMAS_SAMPLE_PATH);
  return { ...(alt ? loadSample(ALT_SAMPLE_PATH) : SAMPLE), ...readJson(alt ? XMAS_ALT_SAMPLE_PATH : XMAS_SAMPLE_PATH) };
}
const calendar = (st, today) => ({ active: true, today_vn: today, doors_open: st.doors_open, next_door: st.next_door, hat_unlocked: st.hat_unlocked === true });

// ---- value replacement (pure, tested) ---------------------------------------------------------------------------------------------
// The REAL progress response keeps its shape; only values change. `kind` is a key of S.states (todo | submitted | prize).
export function xmasProgress(json, S, kind, { mode = S.task.mode, offSeason = false } = {}) {
  const st = S.states[kind];
  sampleProgress(json, 'xmas', { ...S, child: { ...S.child, ...st.child } });
  // The rehearsal fixture child has NO companion parts, so home.monster / prize.monster would render nothing. Put the sample companion
  // (the product's default parts, no hat: the Santa hat appears only once unlocked and equipped) into the real avatar shape.
  const state = json.read2lead_state || (json.read2lead_state = {});
  state.avatar = { ...(state.avatar || {}), monster: { ...S.monster } };
  state.equipped = state.equipped || {};
  json.christmas = calendar(st, S.today_vn);
  json.progress = json.progress || {};
  json.progress.homework_today = { task_id: 'task_1', ...S.task, mode, status: st.hw_status };
  json.homework_today = json.progress.homework_today;
  if (offSeason) delete json.christmas; // after 1 Jan the server omits it
  return json;
}
export function submitResponse(S, { offSeason = false } = {}) {
  const d = S.done;
  if (offSeason) return { ok: true, already_submitted: false, submission: { id: 'sub_fidelity' }, diamonds_awarded: d.awarded, diamonds: d.diamonds, door_opened: null };
  return { ok: true, already_submitted: false, submission: { id: 'sub_fidelity' }, diamonds_awarded: d.awarded, diamonds: d.diamonds, door_opened: d.door_opened, christmas: { active: true, today_vn: S.today_vn, doors_open: d.doors_open, next_door: d.next_door, hat_unlocked: false } };
}
export function libraryCatalogue(S, { audio = true } = {}) {
  const L = S.library;
  return { counts: { stories: 1, books: L.books.length }, books: L.books.map(b => ({ ...b, pages: 60, pdf: '/api/read2lead-library-media/fidelity.pdf' })), stories: [{ ...L.story, pageStatus: 'present', audio: audio ? ['/api/read2lead-library-media/fidelity.mp3'] : [] }] };
}

// ---- generated media ------------------------------------------------------------------------------------------------------------------
// A valid tiny PDF: `pages` pages of drawn boxes (no text, so pdf.js needs no font data). Offsets are computed, not typed.
export function tinyPdf(pages = 8) {
  const objs = [];
  const add = s => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages} >>`);
  for (let i = 0; i < pages; i++) {
    const stream = i % 2 === 0
      ? '0.80 0.90 0.97 rg 20 190 160 90 re f 0.79 0.83 0.87 rg 20 150 160 8 re f 20 130 120 8 re f 20 110 90 8 re f'
      : '0.79 0.83 0.87 rg 20 270 160 8 re f 20 250 120 8 re f 1 0.91 0.64 rg 20 90 160 130 re f';
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents ${4 + i * 2} 0 R >>`);
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
// 8-bit mono 8 kHz silent WAV of `seconds` seconds: audio.duration is exact, so the page's "Đã nghe hết · m:ss" is the sample's value.
export function silentWav(seconds) {
  const rate = 8000, n = Math.round(seconds * rate), b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}

// ---- data-binding expectations -----------------------------------------------------------------------------------------------------------
const vn = n => new Intl.NumberFormat('vi-VN').format(n);
const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const weekdayVi = iso => WEEKDAY[new Date(iso + 'T12:00:00Z').getUTCDay()];
const dm = iso => { const [, m, d] = iso.split('-').map(Number); return `${d}/${m}`; };
const tomorrow = iso => dm(new Date(Date.parse(iso + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10));
// `width`: the laptop home (1280) does not show the "N / 24 cửa" counter (the mock hides it), so it is only expected at narrower widths.
// The leaderboard rows' "1 · Hoang · 1.080" spoken forms are aria composites, never visible text: the contract declares them `unbound`.
export function xmasBinding(S, state, Base = null, width = 390) {
  const expect = [], absent = [];
  const both = (get, fmt = x => x) => {
    const v = get(S); if (v != null && v !== '') expect.push(fmt(v));
    if (Base) { const o = get(Base); if (o != null && String(o) !== String(v)) absent.push(fmt(o)); }
  };
  const kind = HOME_KIND[state];
  if (kind && kind !== 'prize') { // the prize screen shows no per-child value (its contract has no data_bound)
    const stars = r => '★'.repeat(r.stars);
    const doorsOf = s => s.states[kind].doors_open.length;
    both(s => s.child.name, n => `Chào ${n}!`);
    both(s => s.states[kind].child.diamonds, vn);
    both(s => s.states[kind].child.streak_days, n => `${n} ngày`);
    both(s => `${s.rank.label_vi} ${stars(s.rank)}`);
    both(s => s.task.title);
    if (width < 1024) both(doorsOf, n => `${n} / 24 cửa`);
    if (kind === 'todo') {
      both(s => `Hạn: ${weekdayVi(s.task.due_date)}`);
      both(s => dm(s.today_vn), d => `Hôm nay: ${d}`);
      expect.push('Kể lại', 'XP'); // the mode tag and the XP board's heading (constants: they must still show with another sample)
      both(s => `Sắp lên ${s.rank.next_label_vi}`);
      both(s => `${s.rank.stars} / ${s.rank.stars_per_division} ★`);
      for (const k of ['xp', 'diamonds']) S.leaderboard[k].forEach((row, i) => {
        expect.push(row.display_name, vn(row.total));
        if (Base) { const o = Base.leaderboard[k][i]; if (o.display_name !== row.display_name) absent.push(o.display_name); if (o.total !== row.total) absent.push(vn(o.total)); }
      });
    }
    if (kind === 'submitted') {
      both(s => s.child.name, n => `Giỏi lắm, ${n}!`);
      both(doorsOf, n => `Đã mở cửa ${n}`);
      both(s => `Cửa ${s.states.submitted.next_door} mở được từ ngày mai (${tomorrow(s.today_vn)}).`);
    }
  }
  if (state === 'watch-and-record') { both(s => s.task.title); expect.push('Kể lại'); }
  if (state === 'review-before-submit') both(s => s.child.name, n => `Video của ${n}`);
  if (state === 'submitted') {
    both(s => s.done.door_opened, n => `Mở cửa ${n}!`);
    both(s => s.done.doors_open.length, n => `Lịch Giáng sinh: ${n} / 24 cửa. Đủ 24 cửa được mũ Giáng sinh.`);
  }
  if (state === 'story-heard-to-end') {
    // the book chips (Tất cả / Bộ N) are hidden while a story is open (contract `unbound`); the reader shows the story label instead
    expect.push('Bộ 1 · Quyển 1 · Bài 1');
    both(s => s.library.story.title);
    both(s => s.library.audio_seconds, n => `Đã nghe hết · ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`);
  }
  return { expect, absent };
}

// ---- page setup -----------------------------------------------------------------------------------------------------------------------------
const valueRoute = (page, pattern, mutate) => page.route(pattern, async r => {
  try { const res = await r.fetch(); let j; try { j = await res.json(); } catch { return await r.fulfill({ response: res }); } await r.fulfill({ response: res, json: mutate(j) }); } catch { /* page closed mid-request */ }
});
const sampleMp4 = () => fs.readFileSync(path.join(FIX, 'xmas-homework-sample.mp4'));
export async function seam(page, opts) {
  await page.addInitScript(now => { window.__R2L_SEASON_NOW__ = now; }, opts['season-now'] || DEFAULT_SEASON);
}
export async function login(page, base, opts) {
  await page.goto(opts.loginUrl || `${base}/r2l/start/?t=${encodeURIComponent(opts.token || LOGIN)}`, { waitUntil: 'networkidle' }).catch(() => {});
}
export async function homeworkRoutes(page, S, { mode, delay, offSeason } = {}) {
  await valueRoute(page, '**/api/read2lead-progress*', j => xmasProgress(j, S, 'todo', { mode, offSeason }));
  const mp4 = sampleMp4();
  await page.route('**/api/read2lead-osad-video*', r => {
    const range = r.request().headers().range;
    if (range) { const m = /bytes=(\d+)-(\d*)/.exec(range); const a = +m[1], b = m[2] ? +m[2] : mp4.length - 1; return r.fulfill({ status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${mp4.length}` }, body: mp4.subarray(a, b + 1) }); }
    return r.fulfill({ status: 200, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' }, body: mp4 });
  });
  await page.route('**/api/read2lead-homework-submit', async r => {
    if (delay) await delay;
    return r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(submitResponse(S, { offSeason })) });
  });
}
const stateOf = page => page.evaluate(() => document.getElementById('main')?.dataset.state).catch(() => '?');
export async function openHomework(page, base) {
  await page.goto(`${base}/read2lead/homework?code=${CODE}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.getElementById('main')?.dataset.state === 'watch', null, { timeout: 12000 })
    .catch(async () => { throw new Error(`wrong state: the homework page did not reach "watch" (data-state=${await stateOf(page)})`); });
}
export async function record(page, ms = 3200) {
  await page.click('#hw-rec');
  await page.waitForTimeout(ms);
  await page.click('#hw-rec');
  await page.waitForFunction(() => document.getElementById('main')?.dataset.state === 'review', null, { timeout: 12000 })
    .catch(() => { throw new Error('wrong state: after recording with the fake camera the page never reached "review"'); });
  await page.waitForTimeout(400);
}
// Every string must be in a VISIBLE text node (same spirit as the harness's `texts` check; a hidden node does not count).
export async function expectVisible(page, texts, what) {
  const missing = await page.evaluate(ts => {
    const seen = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const e = n.parentElement; if (!e) continue;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none') seen.push(n.nodeValue.replace(/\s+/g, ' '));
    }
    // inline markup splits a sentence into several text nodes ("con <b>kể lại</b>, theo cách"): match the nodes joined with and without a space
    const joined = seen.join(''), spaced = seen.join(' ').replace(/\s+/g, ' ');
    return ts.filter(t => !joined.includes(t) && !spaced.includes(t));
  }, texts);
  if (missing.length) throw new Error(`wrong state: ${what} not visible: ${missing.map(t => `"${t}"`).join(', ')}`);
}
const plain = t => t.replace(/<[^>]*>/g, '');
// contract `texts_mode` + `state_texts`: probed in extra pages of the SAME context; the main capture is untouched.
async function probe(page, fn) { const p = await page.context().newPage(); try { await fn(p); } finally { await p.close().catch(() => {}); } }
async function homeworkProbes(page, contract, base, S, opts) {
  for (const [mode, text] of Object.entries(contract.texts_mode || {})) {
    await probe(page, async p => { await seam(p, opts); await homeworkRoutes(p, S, { mode }); await login(p, base, opts); await openHomework(p, base); await expectVisible(p, [plain(text)], `texts_mode.${mode}`); });
  }
  const up = (contract.state_texts || {}).uploading;
  if (up) await probe(page, async p => {
    let release; const gate = new Promise(r => { release = r; });
    await seam(p, opts); await homeworkRoutes(p, S, { delay: gate }); await login(p, base, opts); await openHomework(p, base); await record(p, 1500);
    await p.click('#hw-submit'); await p.waitForTimeout(400);
    try { await expectVisible(p, up, 'state_texts.uploading'); } finally { release(); }
  });
}

// ---- library page ---------------------------------------------------------------------------------------------------------------------------
export async function libraryRoutes(page, S, { complete, offSeason } = {}) {
  const pdf = tinyPdf(8), wav = silentWav(S.library.audio_seconds);
  await page.route('**/api/read2lead-library', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(libraryCatalogue(S)) }));
  await page.route('**/api/read2lead-library-media/fidelity.pdf*', r => r.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'Accept-Ranges': 'none' }, body: pdf }));
  await page.route('**/api/read2lead-library-media/fidelity.mp3*', r => r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }));
  if (complete) await page.route('**/api/read2lead-library-complete', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(complete) }));
  await valueRoute(page, '**/api/read2lead-progress*', j => xmasProgress(j, S, 'todo', { offSeason }));
}
export async function openLibrary(page, base, S) {
  await page.addInitScript(c => { try { sessionStorage.setItem('r2l_access_code', c); } catch { /* optional */ } }, CODE);
  await page.goto(`${base}/read2lead/library/?code=${CODE}&story=${S.library.story.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#reader:not([hidden])', { timeout: 12000 }).catch(() => { throw new Error('wrong state: the library reader (#reader) never opened the story'); });
  await page.waitForFunction(() => { const c = document.getElementById('pdf-page'); return c && c.width > 0 && c.dataset.sourcePage; }, null, { timeout: 12000 })
    .catch(() => { throw new Error('wrong state: the library page never rendered a book page (generated PDF)'); });
  await page.waitForTimeout(500);
}
// The page's `ended` handler prints the audio's real duration, so load the metadata first (the page leaves preload lazy), then fire the event.
export async function endAudio(page) {
  await page.evaluate(() => new Promise(resolve => {
    const a = document.getElementById('story-audio');
    const fire = () => { a.dispatchEvent(new Event('ended')); resolve(); };
    if (Number.isFinite(a.duration) && a.duration > 0) return fire();
    a.addEventListener('loadedmetadata', fire, { once: true }); a.preload = 'auto'; a.load();
    setTimeout(fire, 5000);
  }));
}
async function libraryProbes(page, contract, base, S, opts) {
  const st = contract.state_texts || {};
  if (st['before-end']) await probe(page, async p => { await seam(p, opts); await libraryRoutes(p, S); await login(p, base, opts); await openLibrary(p, base, S); await expectVisible(p, st['before-end'], 'state_texts.before-end'); });
  if (st['daily-limit']) await probe(page, async p => {
    const done = { ok: true, already_completed: false, story_id: S.library.story.id, diamonds_awarded: 0, diamonds: 55, door_opened: null, daily_limit_reached: true, message: st['daily-limit'][0] };
    await seam(p, opts); await libraryRoutes(p, S, { complete: done }); await login(p, base, opts); await openLibrary(p, base, S);
    await endAudio(p); await p.waitForTimeout(250);
    await p.click('#finish-btn'); await p.waitForTimeout(500);
    await expectVisible(p, st['daily-limit'], 'state_texts.daily-limit');
  });
}

// Island screens that need only a logged-in child, never a pack. r2l.mjs prepares a generated pack first, but since R2L-XMAS-OSAD Lane B the child
// host NEVER generates an original book (generate-read2lead-pack answers 503 `account_generation_job_not_integrated`), so the island driver cannot
// reach ANY state on a Christmas candidate. These three do not need the pack: same routes, same markers, same expectations as r2l.mjs, minus the pack.
const NO_PACK_MUST = { companion: ['Lưu bạn đồng hành'], 'leaderboard-xp': ['Con đây!'], 'shop-goal': ['★ Mục tiêu của con'] };
export const NO_PACK_STATES = Object.keys(NO_PACK_MUST);
async function islandNoPack(page, contract, base, ctx) {
  const opts = ctx.opts || {}, state = contract.built.state, width = ctx.width || 1280;
  const S = opts.sample ? loadSample(opts.sample) : SAMPLE, Base = opts.sample ? SAMPLE : null;
  await installRoutes(page, state, S, width);
  await login(page, base, opts);
  await page.goto(`${base}${contract.built.path}${contract.built.path.includes('?') ? '&' : '?'}code=${CODE}`, { waitUntil: 'networkidle' });
  if (state === 'companion') {
    await previewHatOption2(page); await page.waitForTimeout(400);
    await expectVisible(page, ['2 / ', 'Chưa lưu'], 'the companion preview (option 2, unsaved hint)');
  }
  await expectVisible(page, [contract.primary?.text, ...NO_PACK_MUST[state]].filter(Boolean), `marker for ${state}`);
  await page.waitForTimeout(600);
  return { dataBinding: bindingExpectations(S, state, Base, width), altSample: opts.sample ? undefined : ALT_SAMPLE_PATH };
}

export default async function xmasDriver(page, contract, base, ctx = {}) {
  const opts = ctx.opts || {};
  const state = contract.built.state;
  if (!XMAS_STATES.includes(state)) { // an island screen: same driver, optional season seam (out-of-season check)
    if (opts['season-now']) await seam(page, opts);
    if (NO_PACK_STATES.includes(state)) return islandNoPack(page, contract, base, ctx);
    return r2lDriver(page, contract, base, ctx);
  }
  const S = loadXmasSample(opts.sample);
  const Base = opts.sample ? loadXmasSample() : null;
  const ret = { dataBinding: xmasBinding(S, state, Base, ctx.width || 390), altSample: opts.sample ? undefined : XMAS_ALT_SAMPLE_PATH };
  await seam(page, opts);
  await page.addInitScript(() => { const st = document.createElement('style'); st.textContent = 'aside[data-synthetic-rehearsal]{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.append(st)); });

  if (HOME_KIND[state]) {
    const kind = HOME_KIND[state];
    await valueRoute(page, '**/api/read2lead-progress*', j => xmasProgress(j, S, kind));
    await valueRoute(page, '**/api/read2lead-leaderboard*', j => sampleBoards(j, S));
    await login(page, base, opts);
    await page.goto(`${base}${contract.built.path}?code=${CODE}`, { waitUntil: 'networkidle' });
    const want = kind === 'prize' ? 'prize' : 'ready';
    await page.waitForFunction(w => document.querySelector('[data-child-home]')?.getAttribute('data-phase') === w, want, { timeout: 12000 })
      .catch(async () => { throw new Error(`wrong state: the home never reached data-phase="${want}" (is "${await page.evaluate(() => document.querySelector('[data-child-home]')?.getAttribute('data-phase')).catch(() => '?')}")`); });
    await expectVisible(page, [contract.primary?.text].filter(Boolean), 'the primary');
    if (kind === 'prize') await expectVisible(page, ['Con đã mở đủ 24 cửa!'], 'the prize heading');
    else {
      const season = await page.evaluate(() => document.documentElement.getAttribute('data-season'));
      if (season !== 'christmas') throw new Error(`wrong state: <html data-season> is "${season}", not "christmas" (the season seam was not honoured)`);
    }
    await page.waitForTimeout(600);
    return ret;
  }

  if (state === 'story-heard-to-end') {
    await libraryRoutes(page, S);
    await login(page, base, opts);
    await openLibrary(page, base, S);
    await endAudio(page);
    await page.waitForFunction(() => { const b = document.getElementById('finish-btn'); return b && !b.disabled; }, null, { timeout: 6000 })
      .catch(() => { throw new Error('wrong state: "Con nghe xong rồi!" never became enabled after the audio ended'); });
    await expectVisible(page, [contract.primary?.text, 'Đã nghe hết'].filter(Boolean), 'the finished-listening state');
    await libraryProbes(page, contract, base, S, opts);
    await page.waitForTimeout(400);
    return ret;
  }

  // homework page states
  if (state === 'camera-denied') await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); });
  await homeworkRoutes(page, S);
  await login(page, base, opts);
  await openHomework(page, base);
  if (state === 'watch-and-record') {
    const tip = contract.texts_mode && contract.texts_mode[S.task.mode];
    await expectVisible(page, [contract.primary?.text, tip && plain(tip)].filter(Boolean), 'the watch step');
    await homeworkProbes(page, contract, base, S, opts);
  } else if (state === 'camera-denied') {
    await page.click('#hw-rec');
    await page.waitForFunction(() => document.getElementById('main')?.dataset.state === 'camera-off', null, { timeout: 8000 })
      .catch(() => { throw new Error('wrong state: the camera-off screen never appeared after the camera was denied'); });
    const pick = await page.evaluate(() => { const r = document.getElementById('hw-pick-off').getBoundingClientRect(); return { visible: r.width > 0 && r.height > 0, enabled: !document.getElementById('hw-file-off').disabled }; });
    if (!pick.visible || !pick.enabled) throw new Error('DEAD END: the file-pick fallback is not visible and enabled on the camera-off screen');
  } else {
    await record(page);
    if (state === 'review-before-submit') { await expectVisible(page, [contract.primary?.text].filter(Boolean), 'the review step'); await homeworkProbes(page, contract, base, S, opts); }
    else {
      await page.click('#hw-submit');
      await page.waitForFunction(() => document.getElementById('main')?.dataset.state === 'done', null, { timeout: 12000 })
        .catch(() => { throw new Error('wrong state: the done screen never appeared after submit'); });
    }
  }
  await page.waitForTimeout(500);
  return ret;
}
