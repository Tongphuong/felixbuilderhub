// R2L-XMAS-OSAD Lane U: the kid homework page. Pure helpers + the "no dead end" structure (AGENTS.md section 7).
// The real recording / upload flow is driven in a browser (steve-verify/shots.mjs); these tests pin the logic and the markup contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MAX_VIDEO_BYTES, pickRecorderMime, extensionFor, fileProblem, formatDuration, submitErrorVi, videoProblem, doorLine } from '../src/lib/r2l-homework.mjs';

const VIETNAMESE = /[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

test('recorder: webm where supported, mp4 on Safari, none when MediaRecorder is missing (page falls to the file pick)', () => {
  const rec = types => ({ isTypeSupported: t => types.includes(t) });
  assert.equal(pickRecorderMime(rec(['video/webm;codecs=vp9,opus', 'video/webm'])), 'video/webm;codecs=vp9,opus');
  assert.equal(pickRecorderMime(rec(['video/webm'])), 'video/webm');
  assert.equal(pickRecorderMime(rec(['video/mp4'])), 'video/mp4');
  assert.equal(pickRecorderMime(rec([])), '');
  assert.equal(pickRecorderMime(undefined), '');
  assert.equal(pickRecorderMime({ isTypeSupported() { throw new Error('boom'); } }), '');
  assert.equal(extensionFor('video/mp4;codecs=avc1'), 'mp4'); assert.equal(extensionFor('video/webm'), 'webm');
});

test('file pick: the 80 MB check runs BEFORE any upload; empty and non-video files are refused in Vietnamese', () => {
  assert.equal(fileProblem({ size: MAX_VIDEO_BYTES, type: 'video/mp4' }), '');
  assert.match(fileProblem({ size: MAX_VIDEO_BYTES + 1, type: 'video/mp4' }), /80 MB/);
  assert.ok(fileProblem({ size: 0, type: 'video/mp4' }));
  assert.ok(fileProblem({ size: 100, type: 'application/pdf' }));
  assert.equal(fileProblem({ size: 100, type: '' }), '', 'some phones report no type: the server decides');
  assert.equal(fileProblem({ size: 100, type: 'video/quicktime' }), '');
  for (const problem of [fileProblem({ size: MAX_VIDEO_BYTES + 1, type: 'video/mp4' }), fileProblem({ size: 0 }), fileProblem({ size: 1, type: 'image/png' })]) assert.match(problem, VIETNAMESE);
});

test('submit errors are Vietnamese only; the gateway 409/503 carry no message and still get a Vietnamese retry', () => {
  for (const [status, body] of [[409, { ok: false, error: 'account_changed_retry' }], [503, { ok: false, error: 'account_transaction_unavailable' }], [0, null], [500, { error: 'config_error' }], [413, { error: 'video_too_large' }], [415, { error: 'video_type_invalid' }], [403, null], [429, null], [502, { message: 'Bad gateway' }]]) {
    const text = submitErrorVi(status, body);
    assert.match(text, VIETNAMESE, `${status}: "${text}"`);
    assert.doesNotMatch(text, /account_|transaction|Bad gateway|undefined/);
  }
  assert.match(submitErrorVi(409, { error: 'account_changed_retry' }), /Gửi lại/, 'tells the child to retry');
  assert.equal(submitErrorVi(413, { message: 'Video lớn hơn 80MB. Con quay ngắn hơn hoặc chọn video nhẹ hơn nhé.' }), 'Video lớn hơn 80MB. Con quay ngắn hơn hoặc chọn video nhẹ hơn nhé.', 'a Vietnamese server message is shown as is');
});

test('video preflight: 404 = "Chưa có video cho bài này", 403 = not assigned, 2xx = fine', () => {
  assert.equal(videoProblem(404, { message: 'x' }).message, 'Chưa có video cho bài này.');
  assert.equal(videoProblem(403, null).kind, 'not-assigned');
  assert.equal(videoProblem(206, null), null); assert.equal(videoProblem(200, null), null);
  assert.match(videoProblem(502, { message: 'Bad gateway' }).message, VIETNAMESE);
});

test('formatDuration and the door line read like the picture', () => {
  assert.equal(formatDuration(58), '0:58'); assert.equal(formatDuration(102), '1:42'); assert.equal(formatDuration(NaN), '0:00');
  assert.equal(doorLine({ doors_open: [1, 2, 3, 4, 5] }), 'Lịch Giáng sinh: 5 / 24 cửa. Đủ 24 cửa được mũ Giáng sinh.');
});

test('NO DEAD END (camera denied / no MediaRecorder / video missing): the page structure keeps an enabled way forward', () => {
  const page = fs.readFileSync(new URL('../src/pages/read2lead/homework.astro', import.meta.url), 'utf8');
  const script = fs.readFileSync(new URL('../src/scripts/read2lead-homework.ts', import.meta.url), 'utf8');
  const section = id => new RegExp(`<(section|aside)[^>]*id="${id}"[\\s\\S]*?</\\1>`).exec(page)?.[0] || '';
  const off = section('hw-cameraoff');
  assert.ok(off, 'camera-off section exists');
  assert.match(off, /<input id="hw-file-off"[^>]*type="file"[^>]*accept="video\/\*"/, 'the file pick is there and not disabled');
  assert.doesNotMatch(off, /disabled/);
  assert.match(off, /Chọn video có sẵn/); assert.match(off, /Thử mở camera lại/);
  // every refusal path in startRecording lands in cameraOff() (not in a silent return)
  const start = /async function startRecording\(\)[\s\S]*?\n}\n/.exec(script)[0];
  assert.equal((start.match(/cameraOff\(\)/g) || []).length, 3, 'no MediaRecorder / no getUserMedia, getUserMedia rejected, recorder constructor threw');
  assert.doesNotMatch(start, /catch\s*\{\s*\}/);
  // an unavailable story video always has Về trang nhà
  const gone = section('hw-unavailable');
  assert.match(gone, /id="hw-unavailable-home"[^>]*href="\/read2lead"[\s\S]*?Về trang nhà/);
  assert.doesNotMatch(gone, /id="hw-unavailable-home"[^>]*hidden/);
  // a failed upload keeps the video and re-enables both buttons
  assert.match(script, /el\('hw-submit-label'\)\.textContent = 'Gửi lại'/);
  assert.match(script, /const failed = \(status: number, body: any\) => \{[\s\S]*?disabled = false; el<HTMLButtonElement>\('hw-retake'\)\.disabled = false/);
});

test('tap targets >= 44px and one sun primary per state', () => {
  const css = fs.readFileSync(new URL('../src/styles/read2lead-homework.css', import.meta.url), 'utf8');
  assert.match(css, /\.hw \.r2l-btn-xl \{[^}]*min-height: 72px/);
  assert.match(css, /\.hw \.r2l-btn-sm \{[^}]*min-height: 60px/);
  assert.match(css, /\.hw__back \{[^}]*min-height: 48px/);
  const page = fs.readFileSync(new URL('../src/pages/read2lead/homework.astro', import.meta.url), 'utf8');
  for (const id of ['hw-rec', 'hw-pick-off', 'hw-submit', 'hw-done-home']) assert.match(page, new RegExp(`id="${id}"[^>]*data-design="hw.primary"`));
});

test('own-video replay: shown only for a submitted task, from the replay endpoint, with a Vietnamese message and a way home on error', () => {
  const script = fs.readFileSync(new URL('../src/scripts/read2lead-homework.ts', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../src/pages/read2lead/homework.astro', import.meta.url), 'utf8');
  // Homework v2: the replay lives on the week card (submitted or marked); it opens from the "Xem lại video của con" button.
  assert.match(script, /cardState === 'submitted' \|\| cardState === 'marked'\) \{ paintWeek\(\); show\('week'\)/);
  assert.match(script, /el\('hw-own-play'\)\.addEventListener\('click', \(\) => \{[^\n]*showOwnVideo\(\)/);
  assert.equal((script.match(/showOwnVideo\(\)/g) || []).length, 2, 'defined once, called once (the replay button only)');
  assert.match(script, /\/api\/read2lead-homework-video\?code=.*&task=/);
  assert.match(page, /<video id="hw-own-video"[^>]*controls[^>]*playsinline/);
  assert.match(page, /id="hw-own"[^>]*hidden/);
  assert.match(script, /submitErrorVi\(probe\.status, body\)/);
  assert.match(submitErrorVi(403, { message: 'Con chưa nộp bài này.' }), /Con chưa nộp bài này\./);
  assert.match(page, /id="hw-done-home"[^>]*href="\/read2lead"/, 'Về trang nhà stays on the done view');
});

test('library: unknown audio length reads "Đã nghe hết" without a time', () => {
  const lib = fs.readFileSync(new URL('../src/scripts/read2lead-book-library.mjs', import.meta.url), 'utf8');
  assert.match(lib, /Number\.isFinite\(audio\.duration\)&&audio\.duration>0\?'Đã nghe hết · '\+fmtTime\(audio\.duration\):'Đã nghe hết'/);
});
