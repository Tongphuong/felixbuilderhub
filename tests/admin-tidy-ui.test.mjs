// R2L-ADMIN-TIDY screens: each admin page's own markup + script in real Chrome, every API answer mocked (made-up names only, the repo is public).
// The script is bundled with esbuild; no `astro build` here (a second one running beside read2lead-final-ui.test.mjs breaks both).
// No Chrome: fails loudly locally, skips only when CI is set (same as design-fidelity.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../scripts/design/fidelity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'http://admin.test';

let chromePath = null, chromeMissing = null;
try { chromePath = findChrome(); } catch (e) { chromeMissing = e; }
if (chromeMissing && !process.env.CI) throw chromeMissing;

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const markup = (file) => read(file).replace(/^---[\s\S]*?\n---/, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '');
const PAGES = {
  '/admin/codes/': { page: 'src/pages/admin/codes.astro', parts: ['EditCodeModal'] },
  '/admin/classes/': { page: 'src/pages/admin/classes.astro', parts: ['HomeworkModal'] },
  '/admin/live/': { page: 'src/pages/admin/live.astro', parts: [], css: 'src/styles/osad-live.css' },
};

async function pageHtml({ page, parts, css }) {
  const { build } = await import('esbuild');
  const code = read(page).match(/<script>([\s\S]*?)<\/script>/)[1];
  const bundle = await build({ stdin: { contents: code, loader: 'ts', resolveDir: path.join(root, path.dirname(page)) }, bundle: true, write: false, define: { 'import.meta.env': '{}' }, format: 'esm', outdir: 'out', loader: { '.css': 'empty' }, logLevel: 'silent' });
  let body = markup(page).replace(/<\/?AdminLayout[\s\S]*?>/g, '');
  if (css) body = body.match(/<body>([\s\S]*)<\/body>/)[1];
  for (const part of parts) body = body.replace(`<${part} />`, () => markup(`src/components/admin/${part}.astro`));
  const js = bundle.outputFiles.find((f) => f.path.endsWith('.js')).text.replace(/<\/script/g, '<\\/script');
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><style>.hidden{display:none!important}${css ? read(css) : ''}</style><body>${body}<script type="module">${js}</script></body></html>`;
}

let browser;
const html = {};
test.before(async () => {
  if (chromeMissing) return;
  const { chromium } = await import('playwright-core');
  for (const [url, spec] of Object.entries(PAGES)) html[url] = await pageHtml(spec);
  browser = await chromium.launch({ executablePath: chromePath });
});
test.after(async () => { if (browser) await browser.close(); });

const ui = (name, fn) => test(name, { skip: chromeMissing ? 'no Chrome and CI is set' : false }, fn);

// api(method, url, body) -> { status?, json } | null (404). confirm() is answered by `answer`, every dialog text is kept.
async function open(pagePath, api, { init = null, size = { width: 1280, height: 800 } } = {}) {
  const context = await browser.newContext({ viewport: size, serviceWorkers: 'block' });
  if (init) await context.addInitScript(init.fn, init.arg);
  const page = await context.newPage();
  const log = { calls: [], dialogs: [], errors: [], answer: true };
  page.on('pageerror', (e) => log.errors.push(e.message));
  page.on('dialog', (d) => { log.dialogs.push(d.message()); (d.type() === 'confirm' && !log.answer ? d.dismiss() : d.accept()).catch(() => {}); });
  await page.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      const call = { method: request.method(), path: url.pathname + url.search, body: request.postData() ? JSON.parse(request.postData()) : null };
      log.calls.push(call);
      const res = await api(call.method, url, call.body);
      return route.fulfill({ status: res?.status || (res ? 200 : 404), contentType: 'application/json', body: JSON.stringify(res?.json || { ok: false }) });
    }
    if (html[url.pathname]) return route.fulfill({ status: 200, contentType: 'text/html', body: html[url.pathname] });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(ORIGIN + pagePath);
  return { page, log, context };
}

// ---------------------------------------------------------------- codes
const code = (c, name, extra = {}) => ({ code: c, parent_name: `Mẹ ${name}`, student_profile: { student_name: name }, uses_remaining: 5, uses_total: 5, expires_at: '2099-01-01', issued_at: '2026-10-01', origin: 'admin', last_active: null, stories_done: 0, active_days: 0, in_class: null, ...extra });
const ITEMS = [
  code('R2L-AN-1', 'An', { origin: 'self_serve', last_active: '2026-10-09', stories_done: 3, active_days: 4, in_class: 'Lớp Sao' }),
  code('R2L-BO-2', 'Bo', { origin: 'self_serve', last_active: '2026-10-01', active_days: 1 }),
  code('R2L-CU-3', 'Cu', { origin: 'self_serve' }),
  code('R2L-TEST-4', 'Thu', { origin: 'self_serve', is_test: true, last_active: '2026-10-20', active_days: 2 }),
  code('R2L-DA-5', 'Dan', { last_active: '2026-10-05', active_days: 2 }),
];
const SUMMARY = 'Đăng ký công khai: 3 · đã mở link: 2 · đã học truyện: 1 · quay lại ngày khác: 1';

function codesApi(state) {
  return (method, url, body) => {
    const p = url.pathname;
    if (p === '/api/admin/codes' && method === 'GET') {
      const at = url.searchParams.get('cursor') ? 1 : 0;
      return { json: { ok: true, items: state.pages[at], cursor: at === 0 && state.pages.length > 1 ? 'next' : null, list_complete: at === state.pages.length - 1 } };
    }
    if (p === '/api/admin/codes/cleanup') return body.dry_run ? { json: { ok: true, groups: state.groups } } : { json: { ok: true, deleted: state.deleted, skipped: state.skipped } };
    if (p.endsWith('/links') && method === 'GET') return { json: { ok: true, items: state.links } };
    if (p.endsWith('/links') && method === 'DELETE') { state.links = state.links.filter((l) => l.token !== url.searchParams.get('token')); return { json: { ok: true } }; }
    if (method === 'DELETE') return state.del;
    return null;
  };
}
const rowCodes = (page) => page.locator('#codes-list article').evaluateAll((els) => els.map((e) => e.dataset.code));

ui('codes: every page is loaded by itself, the summary counts, the row facts and the "Quay lại học" filter', async () => {
  const { page, log, context } = await open('/admin/codes/', codesApi({ pages: [ITEMS.slice(0, 2), ITEMS.slice(2)] }));
  await page.waitForFunction(() => document.querySelectorAll('#codes-list article').length === 5);
  assert.equal(await page.locator('#codes-summary').innerText(), SUMMARY);
  assert.ok(!(await page.locator('#load-more').isVisible()));
  const an = await page.locator('article[data-code="R2L-AN-1"]').innerText();
  for (const t of ['Học gần nhất: 09/10', 'Truyện: 3', 'Số ngày học: 4', 'Lớp: Lớp Sao']) assert.ok(an.includes(t), t);
  const cu = await page.locator('article[data-code="R2L-CU-3"]').innerText();
  assert.ok(cu.includes('Học gần nhất: Chưa học') && cu.includes('Chưa học truyện') && !cu.includes('Lớp:'));
  const bo = await page.locator('article[data-code="R2L-BO-2"]').innerText();
  assert.ok(bo.includes('Học gần nhất: 01/10') && bo.includes('Chưa học truyện') && !bo.includes('Truyện:'), 'opened the link, no story yet');
  await page.click('[data-filter="returned"]');
  assert.deepEqual(await rowCodes(page), ['R2L-AN-1', 'R2L-TEST-4', 'R2L-DA-5']);
  assert.equal(await page.locator('#codes-summary').innerText(), SUMMARY, 'the summary counts the whole list, not the filter');
  assert.equal(log.calls.filter((c) => c.path.includes('/links')).length, 0, 'no links are loaded on page load');
  assert.deepEqual(log.errors, []);
  await context.close();
});

ui('codes: clean-up lists three groups, keeps unticked codes, confirms, reports skipped reasons and reloads', async () => {
  const item = (c, name) => ({ code: c, student_name: name, issued_at: '2026-10-01' });
  const state = { pages: [ITEMS], groups: { test: [item('R2L-TEST-4', 'Thu'), item('T2', 'Tí'), item('T3', 'Tèo'), item('T4', 'Na'), item('T5', 'Vy')], expired: [], dormant: [item('R2L-CU-3', 'Cu')] }, deleted: ['R2L-TEST-4'], skipped: [{ code: 'T2', reason: 'in_class' }, { code: 'T3', reason: 'no_longer_matches' }, { code: 'T4', reason: 'not_found' }, { code: 'T5', reason: 'protected' }] };
  const { page, log, context } = await open('/admin/codes/', codesApi(state));
  await page.waitForSelector('#codes-list article');
  await page.click('#cleanup-open');
  await page.waitForSelector('[data-cleanup-group]');
  assert.deepEqual(await page.locator('[data-cleanup-group] h3').allInnerTexts(), ['Mã test (5)', 'Hết hạn (0)', 'Đăng ký nhưng chưa học (quá 30 ngày) (1)']);
  assert.match(await page.locator('[data-cleanup-group="expired"]').innerText(), /Không có/);
  assert.equal(await page.locator('input[data-cleanup-code]:checked').count(), 6);
  assert.match(await page.locator('[data-cleanup-group="dormant"]').innerText(), /Học gần nhất: Chưa học/);
  assert.doesNotMatch(await page.locator('[data-cleanup-group="test"]').innerText(), /Học gần nhất/);
  await page.uncheck('input[value="R2L-CU-3"]');
  assert.equal(await page.locator('#cleanup-run').innerText(), 'Xóa 5 mã');
  log.answer = false;
  await page.click('#cleanup-run');
  assert.equal(log.dialogs.at(-1), 'Xóa vĩnh viễn 5 mã? Kim cương, bài đã học và video của các mã này sẽ mất, không khôi phục được.');
  assert.equal(log.calls.filter((c) => c.body?.dry_run === false).length, 0, 'cancel deletes nothing');
  log.answer = true;
  const lists = () => log.calls.filter((c) => c.method === 'GET' && c.path === '/api/admin/codes').length;
  const before = lists();
  await page.click('#cleanup-run');
  await page.waitForSelector('text=Đã xóa 1 mã');
  assert.deepEqual(log.calls.find((c) => c.body?.dry_run === false).body.codes, ['R2L-TEST-4', 'T2', 'T3', 'T4', 'T5']);
  const out = await page.locator('#cleanup-body').innerText();
  for (const t of ['T2: đang ở một lớp', 'T3: vừa có hoạt động', 'T4: không còn', 'T5: mã quản trị, không xóa được']) assert.ok(out.includes(t), t);
  await page.waitForFunction(() => !document.querySelector('#list-status').textContent.includes('Đang tải'));
  assert.ok(lists() > before, 'the list is loaded again');
  assert.deepEqual(log.errors, []);
  await context.close();
});

ui('codes: clean-up with nothing to delete says "Không có" three times and the button is off', async () => {
  const { page, context } = await open('/admin/codes/', codesApi({ pages: [ITEMS], groups: { test: [], expired: [], dormant: [] } }));
  await page.waitForSelector('#codes-list article');
  await page.click('#cleanup-open');
  await page.waitForSelector('[data-cleanup-group]');
  assert.equal(await page.locator('#cleanup-body >> text=Không có').count(), 3);
  assert.ok(await page.locator('#cleanup-run').isDisabled());
  await context.close();
});

ui('codes: deleting one code asks with the name and shows the server message for every 409', async () => {
  const cases = [
    ['code_in_class', 'Mã này đang ở lớp Lớp Sao. Hãy xóa khỏi lớp trước.'],
    ['code_protected', 'Mã này được bảo vệ, không xóa được.'],
    ['account_changed_retry', 'Tài khoản vừa thay đổi. Hãy bấm xóa lại.'],
  ];
  for (const [error, message] of cases) {
    const { page, log, context } = await open('/admin/codes/', codesApi({ pages: [ITEMS], del: { status: 409, json: { ok: false, error, message } } }));
    await page.waitForSelector('#codes-list article');
    await page.click('article[data-code="R2L-AN-1"] [data-action="revoke"]');
    await page.waitForFunction(() => !document.querySelector('article[data-code="R2L-AN-1"] [data-action="revoke"]').disabled);
    assert.deepEqual(log.dialogs, ['Xóa vĩnh viễn mã R2L-AN-1 của An? Kim cương, bài đã học và video của con sẽ mất, không khôi phục được.', message]);
    assert.equal(log.calls.filter((c) => c.method === 'DELETE').length, 1);
    assert.equal(await page.locator('#codes-list article').count(), 5, 'the code stays');
    await context.close();
  }
});

ui('codes: "Link đã tạo" loads on press only; "Xóa link" confirms and refreshes just that list', async () => {
  const state = { pages: [ITEMS], links: [{ token: 'aaaa111111', created_at: '2026-10-01', expires_at: '2027-10-01', last_used_at: '2026-10-03' }, { token: 'bbbb222222', created_at: '2026-10-02', expires_at: '2026-10-03', last_used_at: null, is_expired: true }] };
  const { page, log, context } = await open('/admin/codes/', codesApi(state));
  await page.waitForSelector('#codes-list article');
  const row = 'article[data-code="R2L-BO-2"]';
  await page.click(`${row} [data-action="links"]`);
  await page.waitForSelector('[data-link-row]');
  const text = await page.locator(`${row} [data-links]`).innerText();
  for (const t of ['tạo 01/10/2026', 'hạn 01/10/2027', 'mở lần cuối 03/10/2026', 'đã hết hạn', 'chưa ai mở']) assert.ok(text.includes(t), t);
  const listsBefore = log.calls.filter((c) => c.path === '/api/admin/codes').length;
  await page.locator('[data-action="delete-link"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('[data-link-row]').length === 1);
  assert.equal(log.dialogs.at(-1), 'Xóa link này? Ai đang dùng link sẽ phải nhập mã.');
  assert.equal(log.calls.find((c) => c.method === 'DELETE').path, '/api/admin/codes/R2L-BO-2/links?token=aaaa111111');
  assert.equal(log.calls.filter((c) => c.path === '/api/admin/codes').length, listsBefore, 'the code list is not reloaded');
  assert.deepEqual(log.errors, []);
  await context.close();
});

ui('codes: hostile text from a public sign-up is shown as text and never runs', async () => {
  const zalo = '<img src=x onerror=window.__x=1>';
  const hostile = code('R2L-XS-1', 'Xa', { parent_zalo: zalo, notes: '"><img src=x onerror=window.__x=1>', in_class: '<img src=x onerror=window.__x=1>' });
  const item = { code: 'R2L-XS-1', student_name: zalo, issued_at: '2026-10-01', last_active: null };
  const { page, log, context } = await open('/admin/codes/', codesApi({ pages: [[hostile]], groups: { test: [item], expired: [], dormant: [] } }));
  await page.waitForSelector('#codes-list article');
  await page.click('#cleanup-open');
  await page.waitForSelector('[data-cleanup-group]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__x), undefined, 'the script did not run');
  assert.equal(await page.locator('#codes-list img, #cleanup-body img').count(), 0);
  assert.ok((await page.locator('#codes-list article').innerText()).includes(zalo), 'it is shown as text');
  assert.deepEqual(log.errors, []);
  await context.close();
});

ui('codes: a sign-up time is read as a Vietnam date before "quay lại"', async () => {
  const early = code('R2L-VN-1', 'Sớm', { origin: 'self_serve', issued_at: '2026-10-01T18:00:00Z', last_active: '2026-10-02' });
  const { page, context } = await open('/admin/codes/', codesApi({ pages: [[early]] }));
  await page.waitForSelector('#codes-list article');
  assert.match(await page.locator('#codes-summary').innerText(), /quay lại ngày khác: 0$/);
  await context.close();
});

const many = (n) => Array.from({ length: n }, (_, i) => ({ code: `R2L-M-${i}`, student_name: `Bé ${i}`, issued_at: '2026-10-01', last_active: null }));

ui('codes: clean-up sends at most 200 codes a time and cannot be closed while deleting', async () => {
  let release;
  const gate = new Promise((done) => { release = done; });
  const base = codesApi({ pages: [ITEMS], groups: { test: [], expired: [], dormant: many(433) } });
  const { page, log, context } = await open('/admin/codes/', async (method, url, body) => {
    if (body && body.dry_run === false) { await gate; return { json: { ok: true, deleted: body.codes, skipped: [] } }; }
    return base(method, url, body);
  });
  await page.waitForSelector('#codes-list article');
  await page.click('#cleanup-open');
  await page.waitForSelector('[data-cleanup-group]');
  await page.click('#cleanup-run');
  await page.waitForFunction(() => document.querySelector('#cleanup-run').textContent === 'Đang xóa...');
  assert.deepEqual(await page.locator('[data-cleanup-close]').evaluateAll((els) => els.map((e) => e.disabled)), [true, true]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#cleanup-modal').evaluate((d) => d.open), 'Esc does not close it either');
  release();
  await page.waitForSelector('text=Đã xóa 433 mã');
  assert.deepEqual(log.calls.filter((c) => c.body?.dry_run === false).map((c) => c.body.codes.length), [200, 200, 33]);
  assert.deepEqual(await page.locator('[data-cleanup-close]').evaluateAll((els) => els.map((e) => e.disabled)), [false, false]);
  await context.close();
});

ui('codes: when the list cannot be read after a delete, the deleted cards still go and the message is plain Vietnamese', async () => {
  for (const way of ['cleanup', 'single']) {
    const base = codesApi({ pages: [ITEMS], groups: { test: [], expired: [], dormant: [{ code: 'R2L-CU-3', student_name: 'Cu' }] }, deleted: ['R2L-CU-3'], skipped: [], del: { json: { ok: true } } });
    let deleted = false;
    const { page, context } = await open('/admin/codes/', (method, url, body) => {
      if (method === 'DELETE' || body?.dry_run === false) deleted = true;
      else if (deleted && method === 'GET') return { status: 524, json: { ok: false, error: 'timeout' } };
      return base(method, url, body);
    });
    await page.waitForSelector('#codes-list article');
    if (way === 'cleanup') {
      await page.click('#cleanup-open');
      await page.waitForSelector('[data-cleanup-group]');
      await page.click('#cleanup-run');
    } else await page.click('article[data-code="R2L-CU-3"] [data-action="revoke"]');
    await page.waitForFunction(() => document.querySelector('#list-status').textContent === 'Đã xóa. Không tải lại được danh sách, bấm Tải lại.');
    assert.deepEqual(await rowCodes(page), ['R2L-AN-1', 'R2L-BO-2', 'R2L-TEST-4', 'R2L-DA-5'], way);
    await context.close();
  }
});

// ---------------------------------------------------------------- classes
ui('classes: "Xóa lớp" confirms with the head count, deletes, selects the next class, then shows the empty state', async () => {
  const student = (c) => ({ code: c, student_name: c, read2lead_state: {} });
  const classes = [{ id: 'c1', name: 'Lớp Sao', students: [student('A'), student('B')] }, { id: 'c2', name: 'Lớp Trăng', students: [] }];
  const { page, log, context } = await open('/admin/classes/', (method, url) => {
    if (method === 'DELETE') return { json: { ok: true, id: url.pathname.split('/').pop(), students_kept: 0 } };
    return url.pathname === '/api/admin/classes' ? { json: { ok: true, classes } } : null;
  });
  await page.waitForSelector('#delete-class', { state: 'visible' });
  log.answer = false;
  await page.click('#delete-class');
  assert.equal(log.dialogs.at(-1), 'Xóa lớp Lớp Sao? 2 học sinh vẫn giữ mã, kim cương và bài đã học. Bài video chưa chấm của lớp sẽ không chấm được nữa: hãy chấm xong trước khi xóa.');
  assert.equal(log.calls.filter((c) => c.method === 'DELETE').length, 0);
  log.answer = true;
  await page.click('#delete-class');
  await page.waitForFunction(() => document.querySelector('#class-name').value === 'Lớp Trăng');
  assert.equal(log.calls.find((c) => c.method === 'DELETE').path, '/api/admin/classes/c1');
  assert.equal(await page.locator('#class-list [data-class-id]').count(), 1);
  await page.click('#delete-class');
  await page.waitForSelector('#class-empty', { state: 'visible' });
  assert.ok(!(await page.locator('#class-detail').isVisible()));
  assert.equal(await page.locator('#class-status').innerText(), 'Chưa có lớp nào.');
  await context.close();
});

// ---------------------------------------------------------------- live picker
const story = (key, title, level, month, num) => ({ key, title, level, month, num, status: 'approved' });
const STORIES = [
  story('W', 'This Week Fox', 1, 'Feb', 4),
  story('N', 'The Next Pumpkin', 1, 'Feb', 5),
  story('P', 'The Played River', 1, 'Jan', 28),
  story('C', 'Café on the Moon', 2, 'Mar', 1),
  ...Array.from({ length: 14 }, (_, i) => story(`X${i}`, `Extra Tale ${i + 1}`, 3, 'Apr', i + 1)),
];
const CLASSES = [{ id: 'c1', name: 'Lớp Sao', students: [{ code: 'A', homework: { tasks: [{ type: 'osad_video', story_key: 'W' }] } }] }];

async function openLive(stories = STORIES, last = 'P', { picker = true } = {}) {
  const hold = [];
  const r = await open('/admin/live/', async (method, url) => {
    if (url.pathname === '/api/admin/osad-games') return { json: { ok: true, stories } };
    if (url.pathname === '/api/admin/classes') return { json: { ok: true, classes: CLASSES } };
    if (url.pathname === '/api/admin/osad-games/W') await new Promise((done) => hold.push(done)); // the test decides when the week story fails to load
    return null;
  }, { size: { width: 1280, height: 720 }, init: { fn: (v) => localStorage.setItem('osad-live-ladder-last', v), arg: JSON.stringify(last ? { c1: { story: last, lineup: [] } } : {}) } });
  await r.page.waitForSelector('#pkOpen');
  if (picker) await r.page.click('#pkOpen');
  return { ...r, release: () => hold.splice(0).forEach((done) => done()) };
}
const titles = (page) => page.locator('#pkGrid .story b').allInnerTexts();

ui('live setup: week card and one button; the picker opens with focus in the search, closes with the cross and Esc', async () => {
  const { page, log, context } = await openLive(STORIES, 'W', { picker: false });
  assert.equal(await page.locator('#oldSel, #pkQ, #pkGrid').count(), 0, 'nothing of the picker sits in the panel');
  assert.deepEqual(await page.locator('.panel .story b').allInnerTexts(), ['This Week Fox']);
  assert.equal(await page.locator('.panel .chip').innerText(), 'Tuần này');
  assert.equal(await page.locator('#pkOpen').innerText(), '📚 Chọn truyện khác');
  assert.ok((await page.locator('#pkOpen').boundingBox()).height >= 52);
  await page.click('#pkOpen');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pkQ');
  assert.equal(await page.locator('.pk-over h2').innerText(), 'Chọn truyện');
  const [over, tv] = await Promise.all([page.locator('.pk-over').boundingBox(), page.locator('.tv').boundingBox()]);
  assert.deepEqual(over, tv, 'it covers the whole screen');
  await page.click('.pk-x');
  assert.equal(await page.locator('.pk-over').count(), 0);
  await page.click('#pkOpen');
  await page.keyboard.type('pump');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.pk-over').count(), 0);
  await page.click('#pkOpen');
  assert.equal(await page.inputValue('#pkQ'), 'pump', 'the search is kept');
  assert.deepEqual(log.errors, []);
  await context.close();
});

ui('live picker: 12 cards all visible at 1280x720 with no scroll, 4 across, "+ N" under them, months never cut', async () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const all = [...STORIES, ...months.map((m, i) => story(`M${i}`, `A Rather Long Story Title Number ${i + 1}`, 1, m, 9))];
  const { page, context } = await openLive(all, 'X2');
  assert.equal(await page.locator('#pkGrid .story').count(), 12);
  const fit = await page.evaluate(() => {
    const g = document.querySelector('#pkGrid'), cards = [...g.querySelectorAll('.story')], box = g.getBoundingClientRect();
    return { scroll: g.scrollHeight - g.clientHeight, inside: cards.filter((c) => c.getBoundingClientRect().bottom <= Math.min(box.bottom, innerHeight) + 1).length,
      across: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size,
      cut: [...document.querySelectorAll('.pk-months .pk-chip')].filter((c) => c.getBoundingClientRect().right > innerWidth || c.scrollWidth > c.clientWidth + 1).length };
  });
  assert.deepEqual(fit, { scroll: 0, inside: 12, across: 4, cut: 0 });
  assert.equal(await page.locator('.pk-months .pk-chip').count(), 13);
  assert.match(await page.locator('#pkGrid .pk-note').innerText(), /^\+ \d+ truyện nữa: gõ tên để tìm$/);
  await context.close();
});

ui('live picker: "Bài tiếp theo" is first; none without a last story, after the last of a level, or when it is this week\'s', async () => {
  for (const last of ['', 'N', 'P', 'C']) { // N: nothing after it; P: followed by this week's story
    const { page, context } = await openLive(STORIES, last);
    assert.equal(await page.locator('#pkGrid .chip').count(), 0, `last=${last}`);
    await context.close();
  }
  const { page, context } = await openLive(STORIES, 'X2');
  assert.equal((await titles(page))[0], 'Extra Tale 4');
  assert.equal(await page.locator('#pkGrid .story').first().locator('.chip').innerText(), 'Bài tiếp theo');
  assert.equal((await titles(page)).length, 12);
  assert.equal(await page.locator('#pkGrid .pk-note').innerText(), '+ 5 truyện nữa: gõ tên để tìm');
  await context.close();
});

ui('live picker: search ignores case and accents, chips filter, typing survives a re-render, picking loads the story', async () => {
  const { page, log, context, release } = await openLive();
  await page.click('#pkQ');
  await page.keyboard.type('CAFE');
  assert.deepEqual(await titles(page), ['Café on the Moon']);
  await page.evaluate(() => document.querySelector('#pkQ').setSelectionRange(2, 2));
  const was = await page.evaluateHandle(() => document.querySelector('#pkQ'));
  release(); // the week story finishes (badly) while the teacher is typing: the whole screen is drawn again
  await page.waitForSelector('.ready.err');
  assert.equal(await was.evaluate((el) => el.isConnected), false, 'it really was re-drawn');
  assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.activeElement.value, document.activeElement.selectionStart]), ['pkQ', 'CAFE', 2]);
  await page.click('[data-act="pk-level"][data-v="1"]');
  assert.match(await page.locator('#pkGrid').innerText(), /Không có truyện nào khớp/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pkQ');
  await page.fill('#pkQ', '');
  assert.deepEqual(await titles(page), ['The Next Pumpkin', 'The Played River']);
  await page.click('[data-act="pk-month"][data-v="Jan"]');
  assert.deepEqual(await titles(page), ['The Played River']);
  await page.click('[data-act="pk-month"][data-v=""]');
  await page.click('#pkGrid [data-key="N"]');
  assert.equal(await page.locator('.pk-over').count(), 0, 'picking closes the picker');
  await page.waitForSelector('.ready.err');
  assert.ok(log.calls.some((c) => c.path === '/api/admin/osad-games/N'), 'same loading path as the old select');
  assert.deepEqual(await page.locator('.panel .story b').allInnerTexts(), ['This Week Fox', 'The Next Pumpkin']);
  assert.equal(await page.locator('.panel .story.sel .chip').innerText(), 'Đang chọn');
  await page.click('#pkOpen');
  assert.equal(await page.locator('[data-act="pk-level"][data-v="1"]').getAttribute('aria-pressed'), 'true', 'chips are kept');
  assert.deepEqual(log.errors, []);
  await context.close();
});
