// R2L-OSAD-WAKE lane U: the pure rules of "Wake the Story" (the mimic game). No DOM, no audio, no storage, nothing random.
// Pictures from the story's sentences, the "words vanish" round, take limits, the "did the child speak" check, the
// step machine (picture -> round 1 per unit -> round 2 per unit -> round 3 all units -> awake), and (R2L-OSAD-SAY-SCORE) the
// answer of the server scorer, the result card, the end card and the 8 s request. The server scores each take with these same
// pictures (buildPictures and STOP below are used by the server: keep their behaviour).
import { buildUnits } from './engine.mjs';

export const ROUND_NAMES = ['Nói theo', 'Chữ biến mất', 'Nhìn tranh'];
export const SKIP_AFTER_FAILS = 2;
export const WAKE_DIAMONDS = 10;

// ---------- pictures ----------

// One unit per picture sentence group. A lower-case continuation joins the sentence before it (buildUnits); units are grouped by
// the `si` of their first sentence. A picture that loses its only sentence to such a join keeps that sentence as its own unit.
// Result: one entry per picture 0..np-1: { panel, units:[{i,n,s,e,text}], free }. `free` = no sentence belongs to it: it is not a
// level (shown in colour from the start, never sent).
export function buildPictures(sentences) {
  const list = Array.isArray(sentences) ? sentences : [];
  if (!list.length) return [];
  const np = Math.max(...list.map(s => (Number(s.si) | 0))) + 1;
  const pics = Array.from({ length: np }, (_, panel) => ({ panel, units: [], free: false }));
  for (const u of buildUnits(list)) {
    const p = pics[Math.max(0, Math.min(np - 1, Number(u.si) | 0))];
    p.units.push({ i: u.i, n: u.n, s: u.s, e: u.e, text: u.text });
  }
  const owners = new Set(list.map(s => Number(s.si) | 0));
  for (const p of pics) {
    if (p.units.length) continue;
    if (!owners.has(p.panel)) { p.free = true; continue; }
    list.forEach((s, i) => { if ((Number(s.si) | 0) === p.panel) p.units.push({ i, n: 1, s: s.s, e: s.e, text: s.text }); });
  }
  return pics;
}

export const playablePanels = pics => pics.filter(p => !p.free && p.units.length).map(p => p.panel);

// ---------- words that vanish (round 2) ----------

const STOP = new Set(('a an the and or but to of in on at is are was were do does did has have had i he she it we they you my his her your ' +
  'our their this that not with for from so as be').split(' '));
const WORD = /[A-Za-z0-9À-ɏ]+(?:['’-][A-Za-z0-9À-ɏ]+)*/;

// tokens: { t: the word as written, w: the bare word, lead, trail (punctuation around it), hidden, first (its first letter) }
// Hide content words only, from the end backwards: floor(content/2), at least 1, at most half of the words (max 4). Deterministic.
export function vanish(text) {
  const toks = String(text || '').split(/\s+/).filter(Boolean).map(t => {
    const m = WORD.exec(t);
    if (!m) return { t, w: '', lead: t, trail: '', hidden: false, first: '' };
    return { t, w: m[0], lead: t.slice(0, m.index), trail: t.slice(m.index + m[0].length), hidden: false, first: m[0][0] };
  });
  const words = toks.filter(k => k.w);
  if (!words.length) return toks;
  const content = words.filter(k => !STOP.has(k.w.toLowerCase()));
  const want = Math.max(1, Math.min(Math.floor(content.length / 2), Math.min(4, Math.floor(words.length / 2))));
  if (!content.length) { words[words.length - 1].hidden = true; return toks; }
  let n = 0;
  for (let i = words.length - 1; i >= 0 && n < want; i--) {
    if (STOP.has(words[i].w.toLowerCase())) continue;
    words[i].hidden = true; n++;
  }
  return toks;
}

// The plain text a screen reader should get for a vanished sentence.
export const vanishAria = toks => toks.map(k => (k.hidden ? 'chỗ trống' : k.t)).join(' ');

// The hint of round 3: the first two words + "…".
export function hintText(units) {
  const text = (Array.isArray(units) ? units : []).map(u => u.text).join(' ');
  const w = text.split(/\s+/).filter(Boolean);
  return w.slice(0, 2).join(' ') + (w.length > 2 || w.length ? '…' : '');
}

// ---------- takes ----------

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function takeLimitMs(bookSeconds, round) {
  const b = Math.max(0, Number(bookSeconds) || 0);
  return Math.round(round >= 3 ? clamp(b * 3000 + 4000, 8000, 45000) : clamp(b * 2500 + 2500, 4000, 20000));
}

// Did the child say something? With a working level meter: enough voiced time. Without one: the recording must not be tiny.
export function spokeEnough({ voicedMs = 0, bookMs = 0, available = true, bytes = 0, round = 1 } = {}) {
  if (!available) return Number(bytes) >= 20000;
  return Number(voicedMs) >= Math.max(400, (round >= 3 ? 0.2 : 0.3) * Number(bookMs));
}

// ---------- the picture crop (the drawing's pan() function, generalised to np pictures of any image size) ----------

// One panel of an np-panel picture filling a w x h box (border `bw` px each side). Image size defaults to the 1600x900 of the
// drawing; margins are 9/320 of a panel wide and 12/900 high, so the neighbouring panel never leaks in. fy shifts the focus.
export function panelCrop({ p, np = 5, w, h, bw = 3, fy = 0, imgW = 1600, imgH = 900 }) {
  const pw = imgW / np, mx = pw * (9 / 320), my = imgH * (12 / 900);
  const iw = w - 2 * bw, ih = h - 2 * bw;
  const s = Math.max(iw / (pw - 2 * mx), ih / (imgH - 2 * my));
  const cx = pw * p + pw * (161 / 320), cy = imgH / 2 + fy * imgH * (880 / 900);
  let y = cy * s - ih / 2; y = Math.max(my * s, Math.min(y, (imgH - my) * s - ih));
  return { width: w, height: h, size: `${imgW * s}px ${imgH * s}px`, pos: `${-(cx * s - iw / 2)}px ${-y}px` };
}

// The picture states of the strip. `ph`: 'asleep' | 'part1' | 'part2' | 'part3' | 'awake'.
export const GREY_CLASS = { asleep: 'grey', part1: 'g1', part2: 'g2', part3: 'g3', awake: '' };

// ---------- the step machine ----------

export const LOW_TRIES = 3;          // the 3rd low try on one step shows "Đi tiếp"
export const SAY_TIMEOUT_MS = 8000;  // the scorer has 8 s from the start of the upload; then it is "not scored"
export const SAY_URL = '/api/read2lead-homework-say';
export const SELF_SAY_URL = '/api/read2lead-self-say'; // library self-reading (spec 9.3); homework keeps SAY_URL

// steps of one picture: round 1 (one step per unit), round 2 (one per unit), round 3 (one step, all units).
// Counters per picture (sent with its `awake` event, reset when it wakes and on redo): said = steps that ended with a score,
// low = those ended by "Đi tiếp" after 3 low tries (also counted in said), off = steps passed because the scorer gave no answer.
export function createWake(pics, { awake = [], voiced = [] } = {}) {
  const order = playablePanels(pics);
  const byPanel = new Map(pics.map(p => [p.panel, p]));
  const awakeSet = new Set([...awake].map(Number));
  const voicedSet = new Set([...voiced].map(Number));
  let panel = -1, round = 1, ui = 0, fails = 0, lows = 0, skipped = false, forceSkip = false;
  // earned: once a step has shown a pass ('said') or a "not scored" answer ('off') it is earned until the next step (spec 4.2b):
  // a later low neither counts toward the 3 lows nor ever offers "Đi tiếp", and "Tiếp" keeps the voice.
  let earned = null;
  let stats = { said: 0, low: 0, off: 0 };

  const first = () => order.find(p => !awakeSet.has(p));
  panel = first() ?? -1;

  const cur = () => byPanel.get(panel);
  const allDone = () => order.every(p => awakeSet.has(p));

  function stepCount() { return round === 3 ? 1 : (cur() ? cur().units.length : 0); }
  function view() {
    const c = cur();
    return {
      panel, round, ui, fails, lows, skipped,
      units: c ? c.units : [],
      unit: c && round !== 3 ? c.units[ui] : null,
      skipVisible: forceSkip || fails >= SKIP_AFTER_FAILS,
      goOnVisible: !earned && lows >= LOW_TRIES, earned,
      stats: { ...stats },
      awake: [...awakeSet].sort((a, b) => a - b),
      voiced: [...voicedSet].sort((a, b) => a - b),
      finished: allDone(),
      // the 1-based number of this picture among the playable ones, and how many there are
      number: order.indexOf(panel) + 1, total: order.length,
      started: awakeSet.size > 0 || round > 1 || ui > 0,
    };
  }
  // Called when the take of the current step passed (or was skipped): returns what happened next.
  function advance() {
    fails = 0; lows = 0; earned = null;
    if (ui + 1 < stepCount()) { ui++; return { type: 'step' }; }
    if (round < 3) { round++; ui = 0; return { type: 'round', round }; }
    // the picture wakes
    const done = panel, wasVoiced = !skipped, tries = stats;
    stats = { said: 0, low: 0, off: 0 };
    awakeSet.add(done); if (wasVoiced) voicedSet.add(done);
    const next = first();
    skipped = false; round = 1; ui = 0;
    if (next === undefined) { panel = -1; return { type: 'awake', panel: done, voiced: wasVoiced, last: true, finished: true, ...tries }; }
    panel = next;
    return { type: 'awake', panel: done, voiced: wasVoiced, last: false, next, ...tries };
  }
  return {
    view,
    // the step is done. scored:true = the scorer answered (said), scored:false = it gave no answer (off), nothing = not counted.
    // An earned step ends as it was earned (said if any take passed, else off), whatever the last take was.
    pass: o => {
      if (earned === 'said') stats.said++; else if (earned === 'off') stats.off++;
      else if (o && o.scored === true) stats.said++; else if (o && o.scored === false) stats.off++;
      return advance();
    },
    // the screen showed a pass ('said') or a "not scored" answer ('off'): the step is earned. A pass beats "not scored". Lows go back to 0.
    earn: kind => { if (kind === 'said') earned = 'said'; else if (kind === 'off' && !earned) earned = 'off'; lows = 0; },
    fail: () => { fails++; return { fails, skipVisible: forceSkip || fails >= SKIP_AFTER_FAILS }; },
    // a scored take under the pass mark
    // (on an earned step a low counts for nothing)
    low: () => { if (earned) return { lows: 0, goOnVisible: false, earned }; lows++; return { lows, goOnVisible: lows >= LOW_TRIES, earned: null }; },
    // "Đi tiếp" after 3 low tries: the step is done, the picture will not be voiced. Not the same as skip (the microphone is missing).
    goOn: () => { if (earned || lows < LOW_TRIES) return null; stats.said++; stats.low++; skipped = true; return advance(); },
    skip: () => { skipped = true; return advance(); },
    // the microphone is refused / missing: the skip button shows at once
    forceSkip: on => { forceSkip = !!on; },
    isAwake: p => awakeSet.has(p),
    // a picture whose pay is still open (awake but never voiced): the child may do it again with the voice
    unvoiced: () => order.filter(p => awakeSet.has(p) && !voicedSet.has(p)),
    redo: p => { if (!byPanel.has(p)) return false; awakeSet.delete(p); voicedSet.delete(p); panel = p; round = 1; ui = 0; fails = 0; lows = 0; earned = null; skipped = false; stats = { said: 0, low: 0, off: 0 }; return true; },
    // the unit of the current step plus the book seconds it lasts (round 3: every unit of the picture)
    bookSeconds: () => { const c = cur(); if (!c) return 0; const us = round === 3 ? c.units : [c.units[ui]]; return us.reduce((t, u) => t + Math.max(0, u.e - u.s), 0); },
  };
}

// ---------- the answer of the scorer (spec 3.1) ----------

const WORD_STATES = new Set(['ok', 'near', 'none']);
const intIn = (v, hi) => Number.isInteger(v) && v >= 0 && v <= hi;
// The server's 200 body, checked. Anything odd gives null = "not scored" (the child is never punished for it).
// { pass, stars, correct, total, weak, words:[{t,s}] }  (rounds 1-2)   or   { ..., keys:[{t,on}] }  (round 3)
export function parseAnswer(j, round) {
  if (!j || typeof j !== 'object' || j.ok !== true) return null;
  if (typeof j.pass !== 'boolean' || ![1, 2, 3].includes(j.stars) || !intIn(j.correct, 999) || !intIn(j.total, 999) || j.correct > j.total) return null;
  const weak = typeof j.weak === 'string' && /^[\p{L}'’-]{1,40}$/u.test(j.weak) ? j.weak : '';
  const out = { pass: j.pass, stars: j.stars, correct: j.correct, total: j.total, weak };
  if (round >= 3) {
    if (!Array.isArray(j.keys) || j.keys.length > 40) return null;
    if (!j.keys.every(k => k && typeof k.t === 'string' && k.t.length > 0 && k.t.length <= 60 && typeof k.on === 'boolean')) return null;
    out.keys = j.keys.map(k => ({ t: k.t, on: k.on }));
  } else {
    if (!Array.isArray(j.words) || !j.words.length || j.words.length > 150) return null;
    if (!j.words.every(w => w && typeof w.t === 'string' && w.t.length > 0 && w.t.length <= 80 && WORD_STATES.has(w.s))) return null;
    out.words = j.words.map(w => ({ t: w.t, s: w.s }));
  }
  return out;
}

// Sends one take to the scorer. Resolves to the checked answer, or null for ANY failure: offline, hanging (8 s from the start of
// the upload), non-200, broken JSON, odd shape. Never rejects. `form` is a FormData built by the page.
export async function askScorer({ fetchFn, form, round, timeoutMs = SAY_TIMEOUT_MS, online = true, setTimer = setTimeout, clearTimer = clearTimeout, url = SAY_URL }) {
  if (!online || typeof fetchFn !== 'function') return null;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timeout = new Promise(res => { timer = setTimer(() => { try { ctl && ctl.abort(); } catch { /* off */ } res(null); }, timeoutMs); });
  const run = (async () => {
    try {
      const r = await fetchFn(url, { method: 'POST', body: form, ...(ctl ? { signal: ctl.signal } : {}) });
      if (!r || r.status !== 200) return null;
      return parseAnswer(await r.json(), round);
    } catch { return null; }
  })();
  const out = await Promise.race([run, timeout]);
  clearTimer(timer);
  return out;
}

// A token for "is this answer still wanted?": every new screen takes a new one, so a late answer is dropped.
export function createGate() {
  let n = 0;
  return { next: () => ++n, ok: t => t === n, bump: () => { n++; } };
}

// ---------- the result card (spec 4.2): every text of the table lives here ----------

const BTN_AGAIN = { act: 'again', label: 'Nói lại' };
const BTN_NEXT = { act: 'next', label: 'Tiếp →' };
const BTN_GOON = { act: 'goon', label: 'Đi tiếp →' };
const clampStars = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// answer = parseAnswer(...) or null (not scored). lows = low tries on this step INCLUDING this one. canEarn = 💎 can still be had.
// buttons: [{ act, label, primary }]; the LAST one is the way on. tone: 'good' | 'low' | 'off'.
// earned = this step already showed a pass or a "not scored" answer (4.2b): a low then has no dots, no 💎 sentence, no Đi tiếp.
export function resultCard(answer, { round = 1, lows = 0, canEarn = true, earned = false } = {}) {
  const r3 = round >= 3;
  if (!answer) {
    return { kind: 'off', tone: 'off', title: 'Minny chưa nghe được', line: 'Tại mạng chậm, không phải tại con. Con đi tiếp nhé!', stars: 0, weak: '',
      buttons: [{ ...BTN_AGAIN, primary: false }, { ...BTN_NEXT, primary: true }] };
  }
  if (answer.pass) {
    const w = answer.weak;
    const title = answer.total > 0 ? `Giỏi! ${answer.correct}/${answer.total} từ` : 'Giỏi!';
    const line = !w ? 'Con nói rất rõ!' : r3 ? `Lần sau con thử nói thêm “${w}” nhé.` : `Nghe lại chữ “${w}” rồi thử lần nữa nhé.`;
    return { kind: 'pass', tone: 'good', title, line, stars: clampStars(answer.stars, 2, 3), weak: w,
      buttons: [{ ...BTN_AGAIN, primary: false }, { ...BTN_NEXT, primary: true }] };
  }
  const slow = r3 ? 'Con nghe sách, rồi kể lại chậm thôi nhé.' : 'Con nghe sách, rồi nói chậm cả câu nhé.';
  if (earned) {
    return { kind: 'low', tone: 'low', earned: true, title: answer.correct === 0 ? 'Mình thử lại nhé!' : 'Gần được rồi!', line: slow, stars: 1, weak: '', lows: 0,
      buttons: [{ ...BTN_AGAIN, primary: false }, { ...BTN_NEXT, primary: true }] };
  }
  if (lows >= LOW_TRIES) {
    const hard = r3 ? 'Tranh này khó.' : 'Câu này khó.';
    return { kind: 'low', tone: 'low', title: 'Con cố gắng lắm!', line: canEarn ? `${hard} Con đi tiếp, lát nữa quay lại để nhận 💎 nhé.` : `${hard} Con đi tiếp nhé.`,
      stars: 1, weak: '', lows, buttons: [{ ...BTN_AGAIN, primary: false }, { ...BTN_GOON, primary: true }] };
  }
  return { kind: 'low', tone: 'low', title: answer.correct === 0 ? 'Mình thử lại nhé!' : 'Gần được rồi!', line: slow, stars: 1, weak: '', lows,
    buttons: [{ ...BTN_AGAIN, primary: true, full: true }] };
}

// ---------- the end card (spec 4.4): pictures awake but never voiced ----------

// null when nothing is missing. line may hold **bold**. button.p = the picture "Nói lại" starts. canEarn = 💎 can still be had.
export function endCard(pics, awake, voiced, canEarn = true) {
  const v = new Set(voiced.map(Number)), a = new Set(awake.map(Number));
  const missing = playablePanels(pics).filter(p => a.has(p) && !v.has(p));
  if (!missing.length) return null;
  const n = missing.length, first = missing[0] + 1;
  const tail = canEarn ? 'cho rõ là nhận **10 kim cương**.' : 'cho rõ hơn nhé.';
  if (n === 1) return { n, title: `Còn tranh ${first} thôi!`, line: `Con nói lại tranh ${first} ${tail}`, button: { label: canEarn ? `Nói lại tranh ${first} · 10💎` : `Nói lại tranh ${first}`, p: missing[0] } };
  if (n === 2) return { n, title: `Còn tranh ${first} và ${missing[1] + 1} thôi!`, line: `Con nói lại hai tranh này ${tail}`, button: { label: `Nói lại tranh ${first}`, p: missing[0] } };
  return { n, title: `Còn ${n} tranh nữa!`, line: `Con nói lại các tranh này ${tail}`, button: { label: `Nói lại tranh ${first}`, p: missing[0] } };
}

// In-app browsers where the microphone and camera often do not work (Zalo, Facebook, Instagram, Line).
export const inAppBrowser = ua => /Zalo|FBAN|FBAV|Instagram|Line\//.test(String(ua || ''));
export const IN_APP_NOTICE = 'Con đang mở trong Zalo nên micro và camera có thể không chạy. Ba mẹ bấm dấu ba chấm, chọn “Mở bằng trình duyệt” nhé.';
