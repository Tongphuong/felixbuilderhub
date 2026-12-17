// SPK-HW screens: pure helpers, privacy rules (token in the URL fragment, public repo) and the recorder option.
// Invented names only. The real-browser run is scripts/speaking/e2e.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import * as F from '../src/lib/speaking/format.mjs';
import { windowIndexes, counterText, clampIndex, indexFromScroll } from '../src/lib/speaking/slides.mjs';
import { parsePlanText, planDiff } from '../src/lib/speaking/plan-import.mjs';
import { waiting, reminderMessage, statusLabel } from '../src/lib/speaking/reminder.mjs';
import { COPY, VI } from '../src/lib/speaking/copy.mjs';

const read = (p) => readFileSync(p, 'utf8');

test('clock, dates and lengths read the way the approved screens do', () => {
  assert.equal(F.clock(72), '1:12'); assert.equal(F.clock(-3), '0:00'); assert.equal(F.clock('x'), '0:00');
  assert.equal(F.dayVi('2027-01-10'), 'Chủ nhật, 10/1'); assert.equal(F.dayEn('2026-12-27'), 'Sunday, 27 Dec'); assert.equal(F.dayVi('2027-02-30'), '');
  assert.equal(F.whenVi('2026-12-19T13:14:00Z'), '20:14, thứ Bảy 19/12');
  assert.equal(F.lengthWords(60, 'vi'), '60 giây'); assert.equal(F.lengthWords(90, 'vi'), '90 giây'); assert.equal(F.lengthWords(150, 'vi'), '2 phút 30 giây');
  assert.equal(F.lengthWords(120, 'en'), '2 minutes'); assert.equal(F.lengthWords(90, 'en'), '90 seconds');
  assert.equal(COPY.talk.due({ media: 'video', max_s: 60, due: '2027-01-10' }), 'Quay video 60 giây. Nộp trước Chủ nhật, 10/1.');
  assert.equal(COPY.ielts.due({ media: 'audio', max_s: 120, due: '2026-12-27' }), 'Voice only, up to 2 minutes. Send it by Sunday, 27 Dec.');
});

test('what may be sent: same rules as the server, checked before the upload', () => {
  assert.equal(F.baseType('video/webm;codecs=vp8,opus'), 'video/webm');
  assert.equal(F.uploadType('', 'bai.m4a'), 'audio/x-m4a'); assert.equal(F.uploadType('', 'x.txt'), '');
  assert.equal(F.fileProblem('video', 'video/webm', 1000), null);
  assert.equal(F.fileProblem('video', 'audio/webm', 1000), 'type', 'a video task takes video only');
  assert.equal(F.fileProblem('audio', 'video/mp4', 1000), null, 'some phones label voice files video/mp4');
  assert.equal(F.fileProblem('audio', 'audio/mpeg', 15 * 1024 * 1024 + 1), 'big'); assert.equal(F.fileProblem('video', 'video/mp4', 80 * 1024 * 1024 + 1), 'big');
  assert.equal(F.fileProblem('audio', 'audio/wav', 0), 'empty'); assert.equal(F.fileProblem('audio', '', 10), 'type');
  assert.equal(F.extFor('video/quicktime'), 'mov'); assert.equal(F.extFor('audio/webm;codecs=opus'), 'webm');
});

test('token comes from the fragment only when it looks like a token; in-app browsers are spotted', () => {
  assert.equal(F.tokenFromHash('#' + 'a'.repeat(22)), 'a'.repeat(22)); assert.equal(F.tokenFromHash('#short'), ''); assert.equal(F.tokenFromHash('#<script>alert(1)</script>'), ''); assert.equal(F.tokenFromHash(''), '');
  assert.ok(F.isInAppBrowser('Mozilla/5.0 (Linux; Android 12) Chrome/120 Mobile Safari/537.36 Zalo/12.3'));
  assert.ok(F.isInAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit/605 [FBAN/FBIOS;FBAV/430]'));
  assert.ok(!F.isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605 Version/17.0 Mobile Safari/604.1'));
});

test('slide viewer loads the current slide plus or minus two, nothing else', () => {
  assert.deepEqual(windowIndexes(0, 17), [0, 1, 2]); assert.deepEqual(windowIndexes(8, 17), [6, 7, 8, 9, 10]); assert.deepEqual(windowIndexes(16, 17), [14, 15, 16]);
  assert.deepEqual(windowIndexes(0, 0), []); assert.equal(counterText(2, 17), '3 / 17'); assert.equal(clampIndex(99, 5), 4); assert.equal(indexFromScroll(780, 390, 17), 2);
});

const wk = (id) => ({ id, starts: '2027-01-0' + id.slice(-1), title: 'Invented ' + id, kind: 'lesson', decks: [], task: null });
test('Nhập kế hoạch: both JSON shapes; the second uses the selected class or asks which', () => {
  const a = parsePlanText(JSON.stringify({ weeks: [wk('w01'), wk('w02')] }), 'talk-lab'); assert.ok(a.ok); assert.equal(a.weeks.length, 2);
  const two = JSON.stringify({ v: 1, classes: { 'talk-lab': { weeks: [wk('w01')] }, 'ielts-1': { weeks: [wk('w05'), wk('w06')] } } });
  const b = parsePlanText(two, 'ielts-1'); assert.ok(b.ok); assert.deepEqual(b.weeks.map(w => w.id), ['w05', 'w06']);
  const c = parsePlanText(two, 'no-such-class'); assert.equal(c.ok, false); assert.equal(c.reason, 'choose'); assert.deepEqual(c.classIds, ['talk-lab', 'ielts-1']);
  assert.equal(parsePlanText('{nope', 'x').reason, 'json'); assert.equal(parsePlanText('[]', 'x').reason, 'shape'); assert.equal(parsePlanText('{"weeks":[{"id":"bad"}]}', 'x').reason, 'weeks');
  assert.equal(parsePlanText('{"weeks":[]}', 'x').reason, 'weeks'); assert.match(parsePlanText('{"weeks":[{"id":"w01","starts":"2027-01-01","title":"A","kind":"x"}]}', 'x').message, /kind/);
  assert.equal(parsePlanText(JSON.stringify({ weeks: [wk('w01'), wk('w01')] }), 'x').ok, false, 'duplicate week ids');
});

test('plan preview: new, changed, same, dropped, and opened weeks that cannot be dropped', () => {
  const cur = [{ ...wk('w01'), opened_at: '2026-12-01T00:00:00Z' }, wk('w02'), { ...wk('w03'), decks: [{ title: 'D', doc: 'x'.repeat(20), slides: { count: 5, updated_at: 'now' } }] }, wk('w04')];
  const incoming = [wk('w01'), { ...wk('w02'), title: 'Renamed' }, { ...wk('w03'), decks: [{ title: 'D', doc: 'x'.repeat(20) }] }, wk('w09')];
  const d = planDiff(cur, incoming);
  assert.deepEqual(d, { added: ['w09'], changed: ['w02'], same: ['w01', 'w03'], dropped: ['w04'], blocked: [] }, 'slide-copy info in state must not make a deck look changed');
  assert.deepEqual(planDiff(cur, [wk('w02')]).blocked, ['w01']);
});

test('reminders: only children who have not sent; message carries the child link', () => {
  const kids = [{ id: 'a', class_id: 'c1', name: 'Minh', paused: false, link_path: '/bai-noi/#tokenone', current: { status: 'none' } }, { id: 'b', class_id: 'c1', name: 'An', paused: false, link_path: '/bai-noi/#tokentwo', current: { status: 'sent' } },
    { id: 'c', class_id: 'c1', name: 'Vy', paused: true, link_path: '/bai-noi/#x', current: { status: 'none' } }, { id: 'd', class_id: 'c2', name: 'Khôi', paused: false, link_path: '/bai-noi/#y', current: null }];
  assert.deepEqual(waiting(kids, '').map(s => s.name), ['Minh', 'Khôi']); assert.deepEqual(waiting(kids, 'c1').map(s => s.name), ['Minh']);
  const m = reminderMessage(kids[0], 'https://example.test/'); assert.match(m, /^Chào Minh/); assert.ok(m.includes('https://example.test/bai-noi/#tokenone'));
  assert.equal(statusLabel('none'), 'Chưa nộp'); assert.equal(statusLabel('sent'), 'Mới nộp'); assert.equal(statusLabel('marked'), 'Đã chấm');
});

test('words: Talk Lab Vietnamese and warm, IELTS English with no diamonds or games; errors Vietnamese in both', () => {
  assert.equal(COPY.talk.tabs.week, 'Bài tuần này'); assert.equal(COPY.ielts.tabs.recs, 'My recordings');
  assert.ok(!/💎|game|diamond/i.test(JSON.stringify(COPY.ielts)));
  for (const [k, v] of Object.entries(VI)) assert.ok(typeof v === 'string' && v.length > 3, k);
  assert.match(VI.noToken, /Con mở lại link Coach Felix gửi nhé/); assert.match(VI.permHelp, /micro/); assert.match(VI.noMicApi, /file/);
  assert.match(COPY.ielts.notReady, /Slides are not ready yet/); assert.match(COPY.talk.notReady, /Slide chưa có\. Con quay lại sau nhé\./);
});

test('privacy: the child page is not BaseLayout and loads nothing third-party; no innerHTML anywhere', () => {
  const page = read('src/pages/bai-noi/index.astro').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/BaseLayout|AdminLayout/.test(page)); assert.match(page, /name="robots" content="noindex/); assert.match(page, /name="referrer" content="no-referrer"/);
  assert.ok(!/https?:\/\//.test(page.replace(/<!--[\s\S]*?-->/g, '')), 'no absolute URL (fonts, trackers) on the child page');
  assert.ok(!/clarity|sentry|gtag|googletagmanager|fonts\.googleapis/i.test(page));
  const files = ['src/scripts/speaking-homework.ts', 'src/scripts/admin-speaking.ts', 'src/scripts/speaking/dom.ts', 'src/scripts/speaking/viewer.ts', 'src/scripts/speaking/capture.ts', 'src/scripts/speaking/deck-copy.ts', 'src/pages/bai-noi/index.astro', 'src/pages/admin/speaking.astro'];
  for (const f of files) { const t = read(f).replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, ''); assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(t), f + ' must never put server text through innerHTML'); }
  for (const f of files.slice(0, 6)) assert.ok(!/https?:\/\/(?!127\.0\.0\.1)/.test(read(f).replace(/\/\/ .*$/gm, '')), f + ' has an absolute URL');
  assert.match(read('src/scripts/speaking-homework.ts'), /X-Speaking-Token/); assert.ok(!/\?token=|token=/.test(read('src/scripts/speaking-homework.ts')), 'the token never goes into a URL');
});

test('admin speaking page renders without BaseLayout (so without Clarity/Sentry); AdminLayout gets exactly one new tab', () => {
  const page = read('src/pages/admin/speaking.astro');
  assert.ok(!/BaseLayout|AdminLayout/.test(page.replace(/\/\/.*$/gm, '')), 'must not use the layouts that load Clarity'); assert.match(page, /noindex/);
  const layout = read('src/layouts/AdminLayout.astro'); assert.match(layout, /href: '\/admin\/speaking', label: 'Bài nói', icon: '🎙️'/); assert.equal((layout.match(/href: '\/admin/g) || []).length, 6);
  assert.match(page, /\/admin\/speaking/);
});

test('recorder: maxSeconds is a new option, the default stays 120 for every other user', () => {
  const win = {}; vm.runInNewContext(read('public/scripts/r2l-recorder.js'), { window: win, localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, navigator: {} });
  const R = win.R2LRecorder; assert.equal(R.wavLimit(), 120); assert.equal(R.wavLimit(undefined), 120); assert.equal(R.wavLimit(null), 120); assert.equal(R.wavLimit('x'), 120); assert.equal(R.wavLimit(0), 120); assert.equal(R.wavLimit(-5), 120);
  assert.equal(R.wavLimit(150), 150); assert.equal(R.wavLimit(90), 90);
  const src = read('public/scripts/r2l-recorder.js'); assert.match(src, /createWavRecorder\(stream, options\.maxSeconds\)/); assert.match(src, /const WAV_MAX_SECONDS = 120;/);
  for (const f of ['src/pages/read2lead/lesson.astro', 'public/scripts/r2l-mic-check.js']) assert.ok(!/createRecorder\([^)]*maxSeconds/.test(read(f)), f + ' keeps the default');
});

test('built pages (when dist exists): only same-origin assets and no analytics', { skip: !existsSync('dist/bai-noi/index.html') }, () => {
  for (const f of ['dist/bai-noi/index.html', 'dist/admin/speaking/index.html']) {
    const html = read(f); assert.ok(!/clarity|sentry/i.test(html), f);
    const urls = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map(m => m[1]); assert.deepEqual(urls, [], f + ' loads from another host');
  }
});
