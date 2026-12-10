// R2L-OSAD-WAKE lane U: the pure rules of "Wake the Story" (the mimic game). No DOM, no audio, no storage, nothing random.
// Pictures from the story's sentences, the "words vanish" round, take limits, the "did the child speak" check and the
// step machine (picture -> round 1 per unit -> round 2 per unit -> round 3 all units -> awake).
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

// steps of one picture: round 1 (one step per unit), round 2 (one per unit), round 3 (one step, all units).
export function createWake(pics, { awake = [], voiced = [] } = {}) {
  const order = playablePanels(pics);
  const byPanel = new Map(pics.map(p => [p.panel, p]));
  const awakeSet = new Set([...awake].map(Number));
  const voicedSet = new Set([...voiced].map(Number));
  let panel = -1, round = 1, ui = 0, fails = 0, skipped = false, forceSkip = false;

  const first = () => order.find(p => !awakeSet.has(p));
  panel = first() ?? -1;

  const cur = () => byPanel.get(panel);
  const allDone = () => order.every(p => awakeSet.has(p));

  function stepCount() { return round === 3 ? 1 : (cur() ? cur().units.length : 0); }
  function view() {
    const c = cur();
    return {
      panel, round, ui, fails, skipped,
      units: c ? c.units : [],
      unit: c && round !== 3 ? c.units[ui] : null,
      skipVisible: forceSkip || fails >= SKIP_AFTER_FAILS,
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
    fails = 0;
    if (ui + 1 < stepCount()) { ui++; return { type: 'step' }; }
    if (round < 3) { round++; ui = 0; return { type: 'round', round }; }
    // the picture wakes
    const done = panel, wasVoiced = !skipped;
    awakeSet.add(done); if (wasVoiced) voicedSet.add(done);
    const next = first();
    skipped = false; round = 1; ui = 0;
    if (next === undefined) { panel = -1; return { type: 'awake', panel: done, voiced: wasVoiced, last: true, finished: true }; }
    panel = next;
    return { type: 'awake', panel: done, voiced: wasVoiced, last: false, next };
  }
  return {
    view,
    pass: () => advance(),
    fail: () => { fails++; return { fails, skipVisible: forceSkip || fails >= SKIP_AFTER_FAILS }; },
    skip: () => { skipped = true; return advance(); },
    // the microphone is refused / missing: the skip button shows at once
    forceSkip: on => { forceSkip = !!on; },
    // jump back to the start of the current round's first step (the picture is the same)
    isAwake: p => awakeSet.has(p),
    // a picture whose pay is still open (awake but never voiced): the child may do it again with the voice
    unvoiced: () => order.filter(p => awakeSet.has(p) && !voicedSet.has(p)),
    redo: p => { if (!byPanel.has(p)) return false; awakeSet.delete(p); voicedSet.delete(p); panel = p; round = 1; ui = 0; fails = 0; skipped = false; return true; },
    // the unit of the current step plus the book seconds it lasts (round 3: every unit of the picture)
    bookSeconds: () => { const c = cur(); if (!c) return 0; const us = round === 3 ? c.units : [c.units[ui]]; return us.reduce((t, u) => t + Math.max(0, u.e - u.s), 0); },
  };
}

// The line s7 shows for pictures that were skipped: "Còn tranh 3 chưa nghe thấy giọng con. Nói lại để nhận 💎 nhé."
export function sayAgainLine(pics, awake, voiced) {
  const v = new Set(voiced.map(Number));
  const missing = playablePanels(pics).filter(p => !v.has(p) && new Set(awake.map(Number)).has(p));
  if (!missing.length) return '';
  const names = missing.map(p => p + 1);
  const list = names.length === 1 ? `tranh ${names[0]}` : `tranh ${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
  return `Còn ${list} chưa nghe thấy giọng con. Nói lại để nhận 💎 nhé.`;
}

// In-app browsers where the microphone and camera often do not work (Zalo, Facebook, Instagram, Line).
export const inAppBrowser = ua => /Zalo|FBAN|FBAV|Instagram|Line\//.test(String(ua || ''));
export const IN_APP_NOTICE = 'Con đang mở trong Zalo nên micro và camera có thể không chạy. Ba mẹ bấm dấu ba chấm, chọn “Mở bằng trình duyệt” nhé.';
