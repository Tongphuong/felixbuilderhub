// R2L-OSAD-WAKE lane U: the pure rules of Wake the Story, the capture wrapper, the audio addition and page wiring guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPictures, playablePanels, vanish, hintText, takeLimitMs, spokeEnough, panelCrop, createWake, sayAgainLine, inAppBrowser, SKIP_AFTER_FAILS,
} from '../src/lib/osad-games/wake.mjs';
import { createSpeechEndDetector, micErrorKind, createWakeCapture } from '../src/lib/osad-games/wake-capture.mjs';
import { createAudio } from '../src/lib/osad-games/audio.mjs';

const S = (si, text, s = 0, e = 1) => ({ si, text, s, e });
const sents = [S(0, 'My dog runs.', 0, 1), S(0, 'He is fast.', 1, 2), S(1, 'We play.', 2, 3), S(2, 'Some birds eat seeds and nuts.', 3, 5)];

test('buildPictures groups units by the picture of their first sentence; a picture nobody owns is free', () => {
  const p = buildPictures([S(0, 'One.', 0, 1), S(2, 'Three.', 1, 2)]);
  assert.equal(p.length, 3);
  assert.deepEqual(p.map(x => x.units.length), [1, 1, 1].map((n, i) => (i === 1 ? 0 : n)));
  assert.equal(p[1].free, true);
  assert.equal(p[0].free, false);
  assert.deepEqual(playablePanels(p), [0, 2]);
  const q = buildPictures(sents);
  assert.deepEqual(q.map(x => x.units.length), [2, 1, 1]);
  assert.equal(q[2].units[0].text, 'Some birds eat seeds and nuts.');
});

test('a lower-case continuation joins the sentence before it; if that empties a picture the sentence stays its own unit', () => {
  const p = buildPictures([S(0, 'Hello there,', 0, 1), S(0, 'says my mom.', 1, 2), S(1, 'says the dog.', 2, 3)]);
  assert.equal(p[0].units.length, 1);
  assert.equal(p[0].units[0].text, 'Hello there, says my mom. says the dog.');
  assert.equal(p[1].free, false);
  assert.equal(p[1].units.length, 1);
  assert.equal(p[1].units[0].text, 'says the dog.');
  assert.deepEqual(buildPictures([]), []);
});

test('vanish hides content words from the end, keeps first letter and punctuation, is deterministic', () => {
  const t = vanish('Some birds eat seeds and nuts.');
  assert.deepEqual(t.filter(k => k.hidden).map(k => k.w), ['seeds', 'nuts']);
  const nuts = t.find(k => k.w === 'nuts');
  assert.equal(nuts.first, 'n'); assert.equal(nuts.trail, '.');
  assert.deepEqual(vanish('Some birds eat seeds and nuts.'), t);
  assert.deepEqual(vanish('He is not.').filter(k => k.hidden).map(k => k.w), ['not'], 'all stop words -> the last word');
  assert.equal(vanish('Hello').filter(k => k.hidden).length, 1, 'at least one');
  const long = vanish('Birds eat many different things but they do not have a lot of teeth at all sir');
  assert.ok(long.filter(k => k.hidden).length <= 4, 'at most 4');
  const half = vanish('Birds eat.');
  assert.equal(half.filter(k => k.hidden).length, 1);
  const stops = new Set(['a', 'the', 'and', 'to', 'of']);
  for (const k of vanish('The cat and the dog went to the park of fun')) if (stops.has(k.w.toLowerCase())) assert.equal(k.hidden, false);
});

test('hintText is the first two words and an ellipsis', () => {
  assert.equal(hintText([{ text: 'Some birds eat seeds.' }, { text: 'More.' }]), 'Some birds…');
});

test('takeLimitMs and spokeEnough follow the spec', () => {
  assert.equal(takeLimitMs(0, 1), 4000);
  assert.equal(takeLimitMs(3, 1), 10000);
  assert.equal(takeLimitMs(100, 2), 20000);
  assert.equal(takeLimitMs(0, 3), 8000);
  assert.equal(takeLimitMs(5, 3), 19000);
  assert.equal(takeLimitMs(100, 3), 45000);
  assert.equal(spokeEnough({ available: false, bytes: 19999 }), false);
  assert.equal(spokeEnough({ available: false, bytes: 20000 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 399, bookMs: 1000 }), false);
  assert.equal(spokeEnough({ available: true, voicedMs: 900, bookMs: 3000, round: 1 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 899, bookMs: 3000, round: 1 }), false);
  assert.equal(spokeEnough({ available: true, voicedMs: 600, bookMs: 3000, round: 3 }), true);
  assert.equal(spokeEnough({ available: true, voicedMs: 599, bookMs: 3000, round: 3 }), false);
});

test('panelCrop reproduces the drawing pan() maths for the 5-panel 1600x900 picture', () => {
  // the drawing: iw=w-6, ih=h-6, s=max(iw/302, ih/876), cx=320p+161, cy=450+fy*880
  const w = 198, h = 300, p = 2, fy = -0.06, iw = w - 6, ih = h - 6, s = Math.max(iw / 302, ih / 876), cx = 320 * p + 161, cy = 450 + fy * 880;
  let y = cy * s - ih / 2; y = Math.max(12 * s, Math.min(y, 888 * s - ih));
  const c = panelCrop({ p, np: 5, w, h, bw: 3, fy });
  assert.ok(Math.abs(parseFloat(c.size) - 1600 * s) < 1e-6);
  const [px, py] = c.pos.split(' ').map(parseFloat);
  assert.ok(Math.abs(px + (cx * s - iw / 2)) < 1e-6);
  assert.ok(Math.abs(py + y) < 1e-6);
  assert.ok(panelCrop({ p: 1, np: 4, w: 80, h: 200, imgW: 1280, imgH: 540 }).size.endsWith('px'));
});

test('the step machine: 3 rounds, units, wake, resume, skip, redo', () => {
  const pics = buildPictures(sents);               // 3 pictures: 2 units, 1, 1
  const m = createWake(pics, { awake: [], voiced: [] });
  let v = m.view();
  assert.deepEqual([v.panel, v.round, v.ui, v.number, v.total], [0, 1, 0, 1, 3]);
  assert.equal(m.pass().type, 'step'); v = m.view(); assert.deepEqual([v.round, v.ui], [1, 1]);
  assert.equal(m.pass().type, 'round'); v = m.view(); assert.deepEqual([v.round, v.ui], [2, 0]);
  m.pass(); m.pass(); v = m.view(); assert.deepEqual([v.round, v.ui], [3, 0]);
  assert.equal(m.bookSeconds(), 2, 'round 3 = every unit of the picture');
  const ev = m.pass();
  assert.deepEqual([ev.type, ev.panel, ev.voiced, ev.next], ['awake', 0, true, 1]);
  assert.deepEqual(m.view().awake, [0]);
  // picture 2: two failed takes show the skip; skip = step done, picture not voiced
  assert.equal(m.view().skipVisible, false);
  m.fail(); assert.equal(m.view().skipVisible, false);
  m.fail(); assert.equal(m.view().skipVisible, true); assert.equal(SKIP_AFTER_FAILS, 2);
  assert.equal(m.skip().type, 'round');
  m.pass(); const ev2 = m.pass();
  assert.deepEqual([ev2.type, ev2.panel, ev2.voiced], ['awake', 1, false]);
  assert.deepEqual(m.unvoiced(), [1]);
  m.pass(); m.pass(); const last = m.pass();
  assert.deepEqual([last.type, last.last, last.finished], ['awake', true, true]);
  assert.equal(m.view().finished, true);
  assert.ok(m.redo(1)); assert.equal(m.view().panel, 1); assert.equal(m.view().finished, false);
  // resume: awake pictures are skipped
  const r = createWake(pics, { awake: [0, 1], voiced: [0] });
  assert.equal(r.view().panel, 2); assert.equal(r.view().number, 3);
  assert.equal(createWake(pics, { awake: [0, 1, 2] }).view().finished, true);
  // a free picture is never a level
  const free = createWake(buildPictures([S(0, 'One.'), S(2, 'Three.')]), {});
  assert.equal(free.view().total, 2);
  // forced skip (mic refused): visible at once
  const f = createWake(pics, {}); f.forceSkip(true); assert.equal(f.view().skipVisible, true);
});

test('sayAgainLine names the pictures that still need a voice', () => {
  const pics = buildPictures(sents);
  assert.equal(sayAgainLine(pics, [0, 1, 2], [0, 1, 2]), '');
  assert.equal(sayAgainLine(pics, [0, 1, 2], [0, 2]), 'Còn tranh 2 chưa nghe thấy giọng con. Nói lại để nhận 💎 nhé.');
  assert.match(sayAgainLine(pics, [0, 1, 2], [1]), /tranh 1 và 3/);
});

test('in-app browsers are recognised', () => {
  assert.equal(inAppBrowser('Mozilla/5.0 (iPhone) Zalo/23.1'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/400]'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 Instagram 300'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 Line/12.0'), true);
  assert.equal(inAppBrowser('Mozilla/5.0 (iPhone) Safari/604'), false);
});

test('speech-end detector: ends after quiet following enough speech, never before', () => {
  let ended = 0;
  const d = createSpeechEndDetector({ threshold: 4, minimumVoicedMs: 300, silenceMs: 1200, onEnd: () => ended++ });
  let t = 0;
  for (let i = 0; i < 20; i++) d(0, t += 100);          // silence only: no end
  assert.equal(ended, 0);
  for (let i = 0; i < 5; i++) d(30, t += 100);          // 500 ms of speech
  for (let i = 0; i < 11; i++) d(0, t += 100);          // 1.1 s quiet
  assert.equal(ended, 0);
  d(0, t += 200); assert.equal(ended, 1); d(0, t += 2000); assert.equal(ended, 1);
});

test('micErrorKind classifies the browser errors', () => {
  assert.equal(micErrorKind({ name: 'NotAllowedError' }), 'denied');
  assert.equal(micErrorKind({ name: 'NotFoundError' }), 'no_mic');
  assert.equal(micErrorKind({ kind: 'no_recorder' }), 'no_recorder');
  assert.equal(micErrorKind(new Error('x')), 'failed');
});

function fakeWin() {
  const calls = { gum: 0, stops: 0 };
  const track = { enabled: true, readyState: 'live', stop() { this.readyState = 'ended'; calls.stops++; } };
  const stream = { getTracks: () => [track] };
  const events = {};
  const win = {
    navigator: { mediaDevices: { getUserMedia: () => {} } },
    document: { hidden: false, addEventListener(n, f) { events[n] = f; }, removeEventListener() {} },
    addEventListener(n, f) { events[n] = f; }, removeEventListener() {},
    R2LRecorder: {
      SILENT_LEVEL: 4,
      getStream: async () => { calls.gum++; return stream; },
      createRecorder: () => ({ engine: 'wav', start() {}, stop: async () => new Blob([new Uint8Array(30000)], { type: 'audio/wav' }) }),
      startMonitor: async (s, o) => { win.level = o.onLevel; return { available: true, voicedMs: () => 1234, stop() {} }; },
    },
  };
  return { win, calls, track, events };
}

test('capture: one getUserMedia, tracks off between takes, a take returns blob + voicedMs, release switches the mic off', async () => {
  const { win, calls, track, events } = fakeWin();
  const cap = createWakeCapture({ win });
  await cap.open();
  assert.equal(track.enabled, false, 'parked after the permission');
  for (let i = 0; i < 3; i++) {
    const h = await cap.start({ limitMs: 5000 });
    assert.equal(track.enabled, true);
    const done = h.stop('tap');
    const r = await h.done; await done;
    assert.equal(r.blob.size, 30000); assert.equal(r.voicedMs, 1234); assert.equal(r.available, true); assert.equal(r.reason, 'tap');
    assert.equal(track.enabled, false, 'off BEFORE anything plays back');
  }
  assert.equal(calls.gum, 1, 'one getUserMedia for the whole visit');
  cap.watch(); events.pagehide();
  assert.equal(track.readyState, 'ended'); assert.equal(cap.warm, false);
});

test('capture: the take limit ends a take; a missing engine / mic is a typed error', async () => {
  const { win } = fakeWin();
  const cap = createWakeCapture({ win });
  const h = await cap.start({ limitMs: 30 });
  assert.equal((await h.done).reason, 'limit');
  const bare = createWakeCapture({ win: { navigator: {}, document: null, addEventListener() {} }, scriptSrc: '' });
  await assert.rejects(bare.open(), e => micErrorKind(e) === 'no_recorder');
  const nomic = fakeWin(); nomic.win.navigator = {};
  await assert.rejects(createWakeCapture({ win: nomic.win }).open(), e => micErrorKind(e) === 'no_mic');
});

test('audio.playBlob decodes the take and plays it through the shared context (Live mode methods unchanged)', async () => {
  let started = 0, decoded = 0, created = 0;
  class Ctx {
    constructor() { created++; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    decodeAudioData(ab, ok) { decoded++; ok({ duration: 1.5 }); }
    createBufferSource() { const n = { connect() {}, start() { started++; setTimeout(() => n.onended && n.onended(), 5); } }; return n; }
  }
  const audio = createAudio({ win: { AudioContext: Ctx } });
  for (const k of ['init', 'load', 'unlock', 'stop', 'playSeg', 'ding', 'bonk', 'tada', 'toot', 'playBlob']) assert.equal(typeof audio[k], 'function', k);
  audio.init();
  let ended = 0;
  const dur = await audio.playBlob(new Blob([new Uint8Array(10)]), () => ended++);
  assert.equal(dur, 1.5);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([created, decoded, started, ended], [1, 1, 1, 1], 'ONE context: no fresh one for the take');
  const bad = createAudio({ win: { AudioContext: class { constructor() { this.destination = {}; } createGain() { return { gain: {}, connect() {} }; } decodeAudioData(a, ok, no) { no(new Error('bad')); } } } });
  let done = 0; assert.equal(await bad.playBlob(new Blob([1]), () => done++), 0); assert.equal(done, 1, 'a failed decode never strands the child');
});

test('B2 capture: two taps racing through start() - the second is refused at once, one recorder, one take', async () => {
  const { win } = fakeWin();
  let made = 0; const mk = win.R2LRecorder.createRecorder;
  win.R2LRecorder.createRecorder = (...a) => { made++; return mk(...a); };
  const cap = createWakeCapture({ win });
  const a = cap.start({ limitMs: 5000 }), b = cap.start({ limitMs: 5000 });
  await assert.rejects(b, e => e.kind === 'busy' && micErrorKind(e) === 'busy');
  const h = await a; assert.equal(made, 1, 'the second tap never reaches the recorder');
  await assert.rejects(cap.start({ limitMs: 5000 }), e => e.kind === 'busy', 'still busy while the take runs');
  await h.stop('tap'); await h.done;
  const again = await cap.start({ limitMs: 5000 }); await again.stop('tap'); await again.done; // and free again afterwards
});

test('B4 audio.playBlob: a stop() (or a newer play) while the take is still decoding means it never starts', async () => {
  let started = 0; const pend = [];
  class Ctx {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    decodeAudioData(ab, ok) { pend.push(() => ok({ duration: 1 })); }
    createBufferSource() { return { connect() {}, start() { started++; }, stop() {} }; }
  }
  const audio = createAudio({ win: { AudioContext: Ctx } });
  audio.init();
  const p1 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5)); audio.stop(); pend.shift()();
  assert.equal(await p1, 0); assert.equal(started, 0, 'stopped while decoding: silent');
  const p2 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5));
  const p3 = audio.playBlob(new Blob([new Uint8Array(10)]), () => {});
  await new Promise(r => setTimeout(r, 5)); pend.shift()(); pend.shift()();
  assert.equal(await p2, 0); assert.equal(await p3, 1); assert.equal(started, 1, 'only the newest play starts');
});

test('B1/B3 page wiring: compare does not capture a stale generation; listen screen has a mic tap, a watchdog and a resume', () => {
  const ts = fs.readFileSync(new URL('../src/scripts/osad-homework-wake.ts', import.meta.url), 'utf8');
  assert.ok(!/const gen = W\.gen; W\.playing = 'book'/.test(ts), 'compareBook must not read W.gen before playBook bumps it');
  assert.match(ts, /W\.screen === 'listen' && !W\.starting/, 'the mic tap on the listen screen starts the take');
  assert.match(ts, /watchTimer = window\.setTimeout/, 'watchdog');
  assert.match(ts, /document\.hidden\) return; audio\.ding/, 'no mic while the page is hidden');
});

test('page wiring: strict-CSP safe, no Math.random, 44px targets, Live/other games untouched', () => {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['src/lib/osad-games/wake.mjs', 'src/lib/osad-games/wake-capture.mjs', 'src/scripts/osad-homework-wake.ts']) {
    const src = read(f);
    assert.ok(!/Math\.random/.test(src), f + ' has no Math.random');
    assert.ok(!/\beval\(|new Function\(|\sonclick=|\sonerror=/.test(src), f + ' has no eval / inline handlers');
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src.replace(/X\.postPlay/g, '')), f + ' sends nothing by itself (the only call is postPlay of the wake event)');
  }
  const ts = read('src/scripts/osad-homework-wake.ts');
  assert.ok(!/url\(['"]?blob:|createObjectURL/.test(ts), 'pictures come from the same-origin asset URL, never a blob');
  const page = read('src/pages/read2lead/homework.astro');
  assert.match(page, /id="wk"[^>]*data-recorder-src/);
  assert.ok(!/<script[^>]*r2l-recorder/.test(page), 'r2l-recorder.js is injected only for play=wake');
  const css = read('src/styles/osad-wake.css');
  assert.match(css, /\.wk-btn\s*\{[^}]*min-height:\s*56px/);
  assert.match(css, /\.wk-mic\s*\{[^}]*width:\s*104px/);
  const hw = read('src/scripts/read2lead-homework.ts');
  assert.match(hw, /focus\?\.wake\?\.enabled === true/, 'switched off unless the server says enabled:true');
});
