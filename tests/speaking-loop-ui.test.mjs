// SPK-LOOP screens: pure helpers, the sound copy in capture.ts, and the Vietnamese words. Invented text only.
// The real-browser run of the whole loop is scripts/speaking/e2e.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import * as F from '../src/lib/speaking/format.mjs';
import { COPY, VI } from '../src/lib/speaking/copy.mjs';
import { startCapture } from '../src/scripts/speaking/capture.ts';

const RUBRIC = [{ id: 'c1', label: 'Use 2 phrases' }, { id: 'c2', label: 'Give a reason' }, { id: 'c3', label: 'Speak 60 seconds' }];
const t = (n, met, extra = {}) => ({ n, status: 'checked', checks: RUBRIC.map((r, i) => ({ id: r.id, met: !!met[i], quote: '' })), ...extra });

test('spoken lengths and the sound type order', () => {
  assert.equal(F.spokenLength(72), '1 phút 12 giây'); assert.equal(F.spokenLength(120), '2 phút'); assert.equal(F.spokenLength(4), '4 giây');
  assert.equal(F.pickSoundType(() => true), 'audio/webm;codecs=opus');
  assert.equal(F.pickSoundType(m => m === 'audio/mp4'), 'audio/mp4');
  assert.equal(F.pickSoundType(m => { if (m.startsWith('audio/webm')) throw new Error('x'); return m === 'audio/ogg'; }), 'audio/ogg');
  assert.equal(F.pickSoundType(() => false), ''); assert.equal(F.MAX_SOUND_BYTES, 6 * 1024 * 1024);
});

test('which screen a week stands on, for every loop state', () => {
  const loop = (state, tries) => ({ state, tries });
  assert.equal(F.loopScreen(loop('done', [t(1, [1, 1, 1])])), 'done');
  assert.equal(F.loopScreen(loop('help', [t(3, [1, 0, 1])])), 'help');
  assert.equal(F.loopScreen(loop('heard_wrong', [t(1, [0, 0, 0])])), 'stopped');
  assert.equal(F.loopScreen(loop('no_check', [{ n: 1, status: 'check_failed' }])), 'stopped');
  assert.equal(F.loopScreen(loop('open', [t(1, [1, 0, 1])])), 'result');
  assert.equal(F.loopScreen(loop('open', [t(1, [1, 0, 1]), { n: 2, status: 'pending' }])), 'pending');
  assert.equal(F.loopScreen(loop('open', [])), 'pending');
});

test('checks, what is newly met, the headline never says wrong', () => {
  const a = t(1, [1, 0, 1]), b = t(2, [1, 1, 0]);
  assert.deepEqual(F.checkRows(RUBRIC, a).map(r => r.met), [true, false, true]);
  assert.deepEqual(F.checkRows(RUBRIC, null).map(r => r.met), [false, false, false]);
  assert.deepEqual(F.newlyMet(RUBRIC, a, b), ['Give a reason']);
  assert.equal(F.resultHeadline(RUBRIC, null, a), 'Được 2 trên 3 rồi.');
  assert.equal(F.resultHeadline(RUBRIC, a, b), 'Con làm thêm được rồi!');
  assert.equal(F.resultHeadline(RUBRIC, null, t(1, [0, 0, 0])), 'Mình thử thêm nhé.');
  assert.equal(F.bestTry({ best: 1, tries: [a, b] }), a); assert.equal(F.bestTry({ best: null, tries: [a, b] }), b);
});

test('highlight: spans joined with " | ", any case, overlaps merged, unknown spans ignored, text never lost', () => {
  const said = 'In my opinion it is fine. For example, I rest because I am tired.';
  const parts = F.highlight(said, [{ quote: 'in my opinion | For example' }, { quote: 'because I am tired' }, { quote: 'because' }, { quote: 'not there' }, { quote: '' }]);
  assert.equal(parts.map(p => p.text).join(''), said);
  assert.deepEqual(parts.filter(p => p.mark).map(p => p.text), ['In my opinion', 'For example', 'because I am tired']);
  assert.deepEqual(F.highlight('', [{ quote: 'x' }]), []);
});

test('the teacher list names every loop status', () => {
  assert.deepEqual(F.loopStatus({ status: 'loop_open', try_n: 2 }), { label: 'Đang làm · lượt 2', tone: 'mut' });
  assert.equal(F.loopStatus({ status: 'help' }).tone, 'help');
  for (const s of ['done', 'heard_wrong', 'no_check']) assert.ok(F.loopStatus({ status: s }).label);
  for (const s of ['sent', 'marked', 'none', undefined]) assert.equal(F.loopStatus({ status: s }), null);
});

test('IELTS reads in Vietnamese too', () => {
  const words = JSON.stringify(COPY.ielts) + JSON.stringify(VI);
  assert.ok(!/My recordings|Send to Coach|Record again|Not marked/.test(words));
  assert.equal(COPY.ielts.brand, 'IELTS Loop'); assert.equal(COPY.ielts.send, COPY.talk.send);
});

test('the child page serves its own Noto Sans (vietnamese + latin only), never a font service', () => {
  const page = readFileSync('src/pages/bai-noi/index.astro', 'utf8');
  assert.deepEqual([...page.matchAll(/url\('(@fontsource[^']+)'\)/g)].map(m => m[1].split('/').pop()), ['noto-sans-vietnamese-wght-normal.woff2', 'noto-sans-latin-wght-normal.woff2']);
  assert.ok(!/fonts\.(googleapis|gstatic)/.test(page));
  for (const n of ['ok', 'no', 'go', 'back', 'mic', 'cam', 'off', 'send', 'play']) assert.ok(page.includes(`<template id="ic-${n}">`), 'icon ' + n);
});
test('built CSS carries the two font files from our own origin', { skip: !existsSync('dist/_astro') }, () => {
  const files = readdirSync('dist/_astro').filter(f => /noto-sans/.test(f));
  assert.equal(files.length, 2, files.join());
});

/* ---------- the sound copy (capture.ts) with a fake MediaRecorder ---------- */
function fakeMedia({ soundTypes = ['audio/webm;codecs=opus'], soundThrows = false, soundEmpty = false } = {}) {
  const made = [];
  class MR {
    static isTypeSupported(m) { return m.startsWith('video/webm') || soundTypes.includes(m); }
    constructor(stream, o) {
      this.sound = o.mimeType.startsWith('audio'); if (this.sound && soundThrows) throw new Error('no');
      this.mimeType = o.mimeType; this.options = o; this.state = 'inactive'; this.stream = stream; made.push(this);
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      setTimeout(() => { if (!(this.sound && soundEmpty)) this.ondataavailable({ data: new Blob([this.sound ? 'snd' : 'video']) }); this.onstop(); }, 5);
    }
  }
  const track = { stop() { track.stopped = true; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => ['mic'] };
  globalThis.window = { MediaRecorder: MR, setInterval, R2LRecorder: undefined };
  globalThis.MediaRecorder = MR;
  globalThis.MediaStream = class { constructor(tracks) { this.tracks = tracks; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => stream } } });
  return { made, track };
}
async function record(extra, fake) {
  const media = fakeMedia(fake);
  let done; const out = new Promise(r => { done = r; });
  const cap = await startCapture({ media: 'video', maxSeconds: 60, onTick() {}, onLevel() {}, onDone: (blob, seconds, sound) => done({ blob, sound }), onError: code => done({ code }), ...extra });
  cap.stop();
  return { ...await out, ...media };
}

test('video with soundCopy: a second recorder on the microphone only, 32 kbps, both stopped', async () => {
  const r = await record({ soundCopy: true });
  assert.equal(r.blob.type, 'video/webm'); assert.equal(r.sound.type, 'audio/webm'); assert.ok(r.sound.size > 0);
  assert.equal(r.made.length, 2); assert.deepEqual(r.made[1].stream.tracks, ['mic']); assert.equal(r.made[1].options.audioBitsPerSecond, 32000);
  assert.ok(r.made.every(m => m.state === 'inactive')); assert.ok(r.track.stopped, 'the camera is released');
});

test('no sound copy asked (a week without a rubric): exactly one recorder, as before', async () => {
  const r = await record({});
  assert.equal(r.made.length, 1); assert.equal(r.sound, undefined); assert.ok(r.blob.size);
});

test('the video still records when the sound copy cannot start or comes out empty', async () => {
  for (const fake of [{ soundTypes: [] }, { soundThrows: true }, { soundEmpty: true }]) {
    const r = await record({ soundCopy: true }, fake);
    assert.ok(r.blob?.size, JSON.stringify(fake)); assert.equal(r.sound, undefined, JSON.stringify(fake));
  }
});

test('reminders: a child with an open loop is on the list, with their own line', async () => {
  const { waiting, reminderMessage, openLoopLine } = await import('../src/lib/speaking/reminder.mjs');
  const classes = [{ id: 'c', current: 'w1', weeks: [{ id: 'w1', opened_at: 'x', task: {} }] }];
  const kid = (name, status, try_n) => ({ name, class_id: 'c', link_path: '/bai-noi/#t', current: { week_id: 'w1', status, try_n } });
  const list = waiting([kid('A', 'loop_open', 1), kid('B', 'done'), kid('C', 'none'), kid('D', 'loop_open', 3)], '', classes);
  assert.deepEqual(list.map(s => s.name), ['A', 'C', 'D']);
  assert.equal(openLoopLine(list[0]), 'Con đang làm dở bài tuần này (còn 2 lượt).');
  assert.equal(openLoopLine(list[2]), 'Con đang làm dở bài tuần này.');
  assert.equal(openLoopLine(list[1]), '');
  assert.match(reminderMessage(list[0], 'https://x.test'), /Con đang làm dở bài tuần này \(còn 2 lượt\)\. .*https:\/\/x\.test\/bai-noi\/#t/);
});
