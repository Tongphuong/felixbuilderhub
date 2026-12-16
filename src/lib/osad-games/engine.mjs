// R2L-OSAD-GAMES lane U: the pure game rules for Live mode. Ported from Phuong's story_games.html
// (UNITS, NP, panel position, the Picture Detective / Boss / Fix logic); nothing is invented here.
// No DOM, no audio, no storage: everything is a plain function so it can be unit-tested.

export const SURPRISES = ['double', 'steal5', 'give5', 'swap'];
export const SURPRISE_INFO = {
  double: { icon: '×2', en: 'Double!', vi: 'Nhân đôi điểm của đội', needsTarget: false },
  steal5: { icon: '⇠5', en: 'Steal 5!', vi: 'Lấy 5 điểm của đội khác', needsTarget: true },
  give5: { icon: '5⇢', en: 'Give 5!', vi: 'Tặng 5 điểm cho đội khác', needsTarget: true },
  swap: { icon: '⇄', en: 'Swap!', vi: 'Đổi điểm với đội khác', needsTarget: true },
};

// ---------- sentences, units, panels ----------

// A sentence that starts with a small letter ("says my mom.") is heard together with the sentence before it.
// Same as the template's UNITS. `i` = first sentence index, `n` = how many sentences the unit holds.
export function buildUnits(sentences) {
  const units = [];
  (sentences || []).forEach((s, i) => {
    if (units.length && /^[a-z]/.test(s.text)) {
      const u = units[units.length - 1];
      u.e = s.e;
      u.text += ' ' + s.text;
      u.n += 1;
    } else {
      units.push({ s: s.s, e: s.e, si: s.si, text: s.text, i, n: 1 });
    }
  });
  return units;
}

// The unit that holds sentence number `sentenceIndex` (the Boss "hint" lookup).
export function unitIndexOf(units, sentenceIndex) {
  return units.findIndex(u => sentenceIndex >= u.i && sentenceIndex < u.i + u.n);
}

export const panelCount = sentences => Math.max(...sentences.map(s => s.si)) + 1;

// Panel p of np equal panels side by side: the template's background-position x, in percent.
export const panelPosition = (p, np) => (np > 1 ? (p * 100) / (np - 1) : 0);
export const panelBackground = (p, np) => `${panelPosition(p, np)}% 50%`;

// ---------- seeded shuffle (deterministic: the same seed always gives the same board) ----------

// 32-bit integer mix (murmur3 finalizer). Every shuffle seed is HASHED from (base seed, purpose, index): never `seed + i`,
// because neighbouring seeds fed to a simple generator give correlated shuffles (the answer slot leaked).
export function mix32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
export function mixSeed(base, purpose = '', index = 0) {
  let h = mix32((Math.trunc(Number(base) || 0) ^ 0x9e3779b9) >>> 0);
  for (let i = 0; i < String(purpose).length; i++) h = mix32((h ^ String(purpose).charCodeAt(i)) + Math.imul(i + 1, 0x7f4a7c15));
  return mix32((h ^ mix32((Math.trunc(Number(index) || 0) + 0x632be5ab) >>> 0)) >>> 0);
}

// mulberry32, started from a hashed seed so even raw consecutive seeds are unrelated.
// (Exported for the homework games, lane UA, 2026-12: additive; Live behaves identically.)
export function rngFrom(seed) {
  let s = mix32(Math.trunc(Number(seed) || 1));
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleSeeded(arr, seed) {
  const a = [...arr], r = rngFrom(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// The 4 answers of a question in display order. `a[0]` is the correct one.
export function answerOrder(answers, seed) {
  return shuffleSeeded(answers.map((text, k) => ({ text, correct: k === 0 })), seed);
}

// ---------- Mystery tiles ----------

// N question tiles (+ 4 surprise tiles when surprises are on), shuffled by the seed, numbered 1..total.
export function tileBoard(quizCount, { surprises = true, seed = 1 } = {}) {
  const tiles = [];
  for (let qi = 0; qi < quizCount; qi++) tiles.push({ kind: 'q', qi });
  if (surprises) for (const sp of SURPRISES) tiles.push({ kind: 'sp', sp });
  return shuffleSeeded(tiles, mixSeed(seed, 'tiles', 0)).map((t, k) => ({ ...t, no: k + 1 }));
}

export const nextTurn = (turn, teamCount) => (teamCount > 0 ? (turn + 1) % teamCount : 0);

export function applyAward(scores, team, points) {
  const out = [...scores];
  if (team >= 0 && team < out.length) out[team] = Math.max(0, out[team] + points);
  return out;
}

// Surprise maths. Never goes below 0. `target` is needed by steal5 / give5 / swap (and must be another team).
export function applySurprise(scores, team, kind, target) {
  const out = [...scores];
  if (!(team >= 0 && team < out.length)) return out;
  if (kind === 'double') {
    out[team] = out[team] === 0 ? 5 : out[team] * 2; // 0 stays 0 when doubled, so it gives +5 instead
    return out;
  }
  if (!(target >= 0 && target < out.length) || target === team) return out;
  if (kind === 'steal5') {
    const m = Math.min(5, out[target]);
    out[target] -= m; out[team] += m;
  } else if (kind === 'give5') {
    const m = Math.min(5, out[team]);
    out[team] -= m; out[target] += m;
  } else if (kind === 'swap') {
    [out[team], out[target]] = [out[target], out[team]];
  }
  return out;
}

// One short line for the TV after a surprise ("Sky steals 5 from Leaf").
export function surpriseNote(before, after, team, kind, target, names) {
  const n = i => names[i] ?? `Team ${i + 1}`;
  if (kind === 'double') return after[team] > before[team] ? `${n(team)}: ${before[team]} → ${after[team]}` : `${n(team)} keeps ${before[team]}`;
  const moved = Math.abs(after[team] - before[team]);
  if (kind === 'steal5') return moved ? `${n(team)} steals ${moved} from ${n(target)}` : `${n(target)} has nothing to steal`;
  if (kind === 'give5') return moved ? `${n(team)} gives ${moved} to ${n(target)}` : `${n(team)} has nothing to give`;
  return `${n(team)} and ${n(target)} swap scores`;
}

// ---------- Stop! Fix it ----------

const coreWord = w => String(w).toLowerCase().replace(/[^a-z']/g, '');
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Every word of every sentence, in order: { w, si (sentence index), wi (word index) }.
export function fixTokens(sentences) {
  const toks = [];
  sentences.forEach((s, si) => {
    const words = Array.isArray(s.words) && s.words.length ? s.words.map(x => x[0]) : String(s.text).split(/\s+/).filter(Boolean);
    words.forEach((w, wi) => toks.push({ w, si, wi }));
  });
  return toks;
}

// The wrong word as it shows on screen, keeping a capital first letter and the punctuation around it.
function shownWord(tok, err) {
  return tok.w.replace(new RegExp(escRe(err.word), 'i'), m => (m[0] === m[0].toUpperCase() ? err.fake[0].toUpperCase() + err.fake.slice(1) : err.fake));
}

// The fix state for one set: the tokens, and one entry per wrong word. A set item whose word is not in its
// sentence is skipped (`skipped` counts them); the server validator makes that impossible for approved packs.
export function fixModel(sentences, set) {
  const toks = fixTokens(sentences).map(t => ({ ...t }));
  const errs = [];
  let skipped = 0;
  for (const f of set || []) {
    const k = toks.findIndex(t => t.si === f.s && coreWord(t.w) === coreWord(f.word) && t.err === undefined);
    if (k < 0) { skipped++; continue; }
    toks[k].err = errs.length;
    errs.push({ k, s: f.s, word: f.word, fake: f.fake, opts: [...f.opts], found: false });
  }
  return { toks, errs, found: 0, skipped };
}

// What the screen shows for each sentence, with the fake words in place (fixed words show the right word).
export function fixDisplayText(sentences, set) {
  const m = fixModel(sentences, set);
  return sentences.map((_, si) => m.toks.filter(t => t.si === si).map(t => (t.err !== undefined ? shownWord(t, m.errs[t.err]) : t.w)).join(' '));
}

// The same, token by token, for rendering: { text, err (index or -1), fixed }.
export function fixRender(model) {
  return model.toks.map(t => {
    if (t.err === undefined) return { w: t.w, si: t.si, err: -1, fixed: false };
    const e = model.errs[t.err];
    return { w: e.found ? t.w : shownWord(t, e), si: t.si, err: t.err, fixed: e.found };
  });
}

export function fixMarkFound(model, errIndex) {
  if (!model.errs[errIndex] || model.errs[errIndex].found) return model;
  const errs = model.errs.map((e, i) => (i === errIndex ? { ...e, found: true } : e));
  return { ...model, errs, found: model.found + 1 };
}

// The first not-yet-found wrong word in a sentence (the one the teacher fixes when the voice is stopped there).
export function fixErrIn(model, sentenceIndex) {
  return model.errs.findIndex(e => e.s === sentenceIndex && !e.found);
}

export const fixMissed = model => model.errs.filter(e => !e.found);

// ---------- Echo ----------

// How long the class gets to repeat a sentence: 1.5 x the sentence, at least 2 seconds.
export const echoGap = durationS => Math.max(2, 1.5 * durationS);

// ---------- End screen ----------

// Podium: sorted by score, ties share a place (1, 1, 3).
export function podium(scores, names) {
  const rows = scores.map((score, team) => ({ team, name: names[team], score }));
  rows.sort((a, b) => b.score - a.score || a.team - b.team);
  rows.forEach((r, i) => { r.place = i > 0 && r.score === rows[i - 1].score ? rows[i - 1].place : i + 1; });
  return rows;
}

export function winnerTitle(rows) {
  const w = rows.filter(r => r.place === 1).map(r => r.name);
  if (w.length <= 1) return `Team ${w[0]} wins!`;
  return `Teams ${w.slice(0, -1).join(', ')} and ${w[w.length - 1]} win!`;
}

// "Explain again next time": quiz questions with the number of teams that missed them (most first), then fix
// words nobody found. `fixModels` holds one model per fix set that was actually played (null = not played).
export function missedList({ quiz = [], quizWrong = {}, fixModels = [], sentences = [] } = {}) {
  const out = [];
  Object.keys(quizWrong).map(Number).filter(qi => quizWrong[qi] > 0 && quiz[qi]).sort((a, b) => quizWrong[b] - quizWrong[a] || a - b)
    .forEach(qi => out.push({ kind: 'quiz', n: quizWrong[qi], text: quiz[qi].q, note: `Round 3 · answer: ${quiz[qi].a[0]}` }));
  fixModels.forEach(m => {
    if (!m) return;
    fixMissed(m).forEach(e => out.push({ kind: 'fix', n: 1, text: sentences[e.s] ? sentences[e.s].text : e.word, word: e.word, note: `Round 4 · not found (shown as "${e.fake}")` }));
  });
  return out;
}

// ---------- Live with 1 kid against the Monster (R2L-OSAD-LIVE-SOLO, additive) ----------
// Two sides: scores[0] is the kid, scores[1] is the Monster. One table holds every number; one pure function applies it.
// Each entry is [kid points, Monster points].
export const SOLO_POINTS = {
  2: { right: [10, 0], wrong: [0, 5], slow: [0, 5], skip: [0, 5] },
  3: { right: [10, 0], right2: [5, 0], wrong2: [0, 10] },
  4: { fixed: [10, 0], missed: [0, 5] },
  5: { echo: [5, 0] },
  6: { right: [10, 0], hint: [5, 0], skip: [0, 5] },
};

// Unknown round or result: the scores come back unchanged. `times` repeats the same result (the Monster's 5 per missed word).
export function soloAward(scores, round, result, times = 1) {
  const out = [...scores];
  const row = Object.prototype.hasOwnProperty.call(SOLO_POINTS, round) ? SOLO_POINTS[round] : null;
  const pts = row && Object.prototype.hasOwnProperty.call(row, result) ? row[result] : null;
  const n = Math.trunc(Number(times));
  if (!pts || out.length < 2 || !(n >= 1)) return out;
  return applyAward(applyAward(out, 0, pts[0] * n), 1, pts[1] * n);
}

// The kid's name on the Live screen: typed text, trimmed, at most 12 letters; empty gives "Player".
// A name of only invisible characters counts as empty; the cut is at 12 visible characters (graphemes), so an accent or an emoji is never split.
const INVISIBLE = /[\p{White_Space}\p{Cc}\p{Cf}\p{Zl}\p{Zp}ᅟᅠㅤﾠ]/gu;
// useSegmenter=false is the fallback for browsers without Intl.Segmenter: the name is composed (NFC) first, so a decomposed Vietnamese letter is one character.
export function soloName(raw, useSegmenter = true) {
  const t = String(raw ?? '').trim();
  if (!t.replace(INVISIBLE, '')) return 'Player';
  const seg = useSegmenter && typeof Intl !== 'undefined' && Intl.Segmenter;
  const parts = seg ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)].map(x => x.segment) : Array.from(t.normalize('NFC'));
  const s = parts.slice(0, 12).join('').trim();
  return s.replace(INVISIBLE, '') ? s : 'Player';
}

// The surprise card for one kid: the other side is the Monster, so no line speaks of a team. Teams keep SURPRISE_INFO.
export const SOLO_SURPRISE_INFO = {
  double: { icon: '×2', en: 'Double!', vi: 'Nhân đôi điểm của con', needsTarget: false },
  steal5: { icon: '⇠5', en: 'Steal 5!', vi: 'Lấy 5 điểm của quái vật', needsTarget: true },
  give5: { icon: '5⇢', en: 'Give 5!', vi: 'Tặng quái vật 5 điểm', needsTarget: true },
  swap: { icon: '⇄', en: 'Swap!', vi: 'Đổi điểm với quái vật', needsTarget: true },
};

// Round 4 set buttons: in solo, tapping the set that is already open does nothing (returns -1); teams switch exactly as before.
export const soloSetTap = (solo, current, v) => (solo && v === current ? -1 : v);

// Which side gets the bump after a surprise in solo: the side that gained (0 = kid, 1 = Monster).
export const soloBumpSide = (before, after) => ((after[1] - before[1]) > (after[0] - before[0]) ? 1 : 0);

// Wrong words nobody found in the sentences the voice read to their end (sentence indexes below `readDone`).
export function soloMissedIdx(model, readDone) {
  if (!model) return [];
  const out = [];
  model.errs.forEach((e, i) => { if (!e.found && e.s < readDone) out.push(i); });
  return out;
}

// The end of a solo game: who won, the title and the one small line under it.
export function soloResult(scores, name) {
  const k = scores[0] || 0, m = scores[1] || 0;
  if (k > m) return { kind: 'kid', diff: k - m, title: `${name} beats the Monster!`, line: '' };
  if (m > k) {
    const d = m - k;
    return { kind: 'monster', diff: d, title: 'The Monster wins… this time!', line: d <= 20 ? `Quái vật thắng ${d} điểm thôi. Đấu lại nhé!` : 'Quái vật thắng lần này. Đấu lại nhé!' };
  }
  return { kind: 'draw', diff: 0, title: "It's a draw!", line: 'Bằng điểm rồi. Đấu lại để phân thắng bại nhé!' };
}

// Step heights (in px at 1280x720) for the two columns on the end screen: the leader is tall, the other follows the gap.
export function soloHeights(scores) {
  const k = scores[0] || 0, m = scores[1] || 0, top = Math.max(k, m);
  if (k === m) return { kid: 240, mon: 240 };
  const lead = (top - Math.min(k, m)) / top;
  const win = Math.round(240 + 50 * Math.min(1, lead / 0.54));
  const lose = Math.max(90, Math.round(win - (36 + 190 * lead)));
  return k > m ? { kid: win, mon: lose } : { kid: lose, mon: win };
}

// Round 2, one answer per sentence: the first result is paid; any later result (double tap, tap after Skip or after time-out) pays nothing.
export function soloAnswer2(scores, res, result) {
  if (res) return { scores: [...scores], res, paid: false };
  return { scores: soloAward(scores, 2, result), res: result, paid: true };
}

// Round 4, once per set: the Monster gets 5 for every wrong word nobody found in the sentences read to their end.
// `paid[set]` is the lock (null = still open). A set where nothing was read and nothing was found stays open.
export function soloCloseSet(scores, paid, set, model, readDone) {
  const keep = { scores: [...scores], paid: [...paid], n: 0, done: false };
  if (paid[set] || !model || (readDone === 0 && model.found === 0)) return keep;
  const miss = soloMissedIdx(model, readDone), np = [...paid];
  np[set] = { n: miss.length, miss };
  return { scores: soloAward(scores, 4, 'missed', miss.length), paid: np, n: miss.length, done: true };
}
