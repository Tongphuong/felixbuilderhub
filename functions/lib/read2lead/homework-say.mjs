// R2L-OSAD-SAY-SOLO packet C1: the pure scorer of "Wake the Story" speaking (spec SPEC_R2L_OSAD_SAY_SCORE.md, 2 and 3.3).
// PURE: no I/O, no clock, no logging. It never sees the audio and never returns the transcript.
//
// Rounds 1-2: every word of the book's sentence, as `scoreTranscript` counts it (a, an, the, is, are, was, were, to, of, in, on, at
// are shown but not counted). Round 3: the different content words of the whole picture, any of them counts.
import {
  fairSimilarity, lightWords, normalizeWord, prepareForMatch, properWordsOf, scoreTranscript, spellNumbers,
} from '../../../src/lib/shadowing-score.mjs';

// ---- The numbers to change later (spec 7: if kids give up, PASS_PERCENT 50 -> 40) -------------------------------------------
export const PASS_PERCENT = 50; // rounds 1-2: score_percent at or above this passes
export const ROUND3_PASS_RATIO = 0.4; // round 3: said / goal at or above this passes
export const ROUND3_GOAL_MAX = 8; // round 3: nobody retells 14 words; the goal is min(content words, this)
export const MATCH_AT = 0.75; // a spoken word counts for a book word at this similarity (same as scoreTranscript)
export const MIN_CONTENT_LETTERS = 2; // round 3: a content word has at least this many letters

/** Round 3 stop words: a COPY of STOP in src/lib/osad-games/wake.mjs (Steve's file). tests/read2lead-homework-say.test.mjs fails when they differ. */
export const STOP = new Set(('a an the and or but to of in on at is are was were do does did has have had i he she it we they you my his her your ' +
  'our their this that not with for from so as be').split(' '));

const WORD = /[A-Za-z0-9À-ɏ]+(?:['’-][A-Za-z0-9À-ɏ]+)*/;

// spellNumbers and properWordsOf now live in src/lib/shadowing-score.mjs (R2L-SPEAK-FAIR); re-exported so old imports keep working.
export { spellNumbers, properWordsOf };

const tokensOf = text => String(text ?? '').split(/\s+/).filter(Boolean);
const hasLetters = token => normalizeWord(token) !== '';

/**
 * The word shown for a tip: letters, ' and - only, as written. A token with a digit ("3rd", "A4") gives '' (never a fragment such as
 * "rd"), so the next missed word is used, or no tip. A whole number 0-99 is already spelled when it gets here ("3" -> "three"), so its
 * tip shows the real word "three".
 */
function cleanWeak(token) {
  if (/\d/.test(String(token ?? ''))) return '';
  const word = String(token ?? '').replace(/[^A-Za-z'’-]/g, '').replace(/^['’-]+|['’-]+$/g, '');
  return /[A-Za-z]/.test(word) ? word : '';
}

// ---- rounds 1 and 2 ---------------------------------------------------------------------------------------------------------
const LIGHT_TO_SHOWN = { exact: 'ok', close: 'near' };

/**
 * One light per SHOWN token. A shown token can become several words for matching ("ice-cream" -> "ice cream", "don't" -> "do not"):
 * it is `ok` only if all its parts with letters are, `near` if any part is ok/near, else `none`; no letters at all -> null.
 */
function shownStatuses(shown, lit) {
  let at = 0;
  return shown.map(token => {
    const parts = tokensOf(prepareForMatch(token));
    const states = parts.map((part, k) => ({ letters: hasLetters(part), light: lit[at + k]?.status }));
    at += parts.length;
    const lettered = states.filter(s => s.letters);
    if (!lettered.length) return null;
    if (lettered.every(s => LIGHT_TO_SHOWN[s.light] === 'ok')) return 'ok';
    return lettered.some(s => LIGHT_TO_SHOWN[s.light]) ? 'near' : 'none';
  });
}

function scoreSentence(text, transcript, properWords) {
  const shown = tokensOf(text);
  const book = text;
  const heard = transcript;
  const lit = lightWords(book, heard, { names: properWords });
  // A token without letters (a dash, an ampersand) copies the word before it; the first ones copy the word after them.
  const status = shownStatuses(shown, lit);
  const firstKnown = status.find(s => s !== null) ?? 'none';
  let before = firstKnown;
  for (let i = 0; i < status.length; i += 1) {
    if (status[i] === null) status[i] = before;
    else before = status[i];
  }
  const scored = scoreTranscript(book, heard, { names: properWords });
  const total = scored.total_count;
  const correct = scored.exact_count;
  const heardAnything = String(transcript ?? '').trim() !== '';
  const pass = total > 0 ? scored.score_percent >= PASS_PERCENT : heardAnything;
  const stars = total > 0 && correct === total ? 3 : pass ? 2 : 1;
  // A missed word may be one PART of a shown token ("mother" of "mother-in-law", "not" of "don't"): the tip shows the shown token,
  // except a token with a digit, which shows the spelled part ("three" for "3").
  const owner = new Map();
  shown.forEach(token => tokensOf(prepareForMatch(token)).forEach(part => { if (!owner.has(part)) owner.set(part, token); }));
  const tipOf = part => (owner.has(part) && !/\d/.test(owner.get(part)) ? owner.get(part) : part);
  const weakToken = [...scored.words_missed, ...scored.words_close].map(part => cleanWeak(tipOf(part))).find(Boolean) || '';
  return { pass, stars, correct, total, weak: weakToken, words: shown.map((t, i) => ({ t, s: status[i] })) };
}

// ---- round 3 ----------------------------------------------------------------------------------------------------------------
const capital = word => word.charAt(0).toUpperCase() + word.slice(1);

/** The different content words of a picture, in story order: [{ norm, shown }]. */
function contentWords(units, properWords) {
  const seen = new Set();
  const out = [];
  for (const token of tokensOf(prepareForMatch(units.map(u => u?.text ?? '').join(' ')))) {
    const match = WORD.exec(token);
    if (!match) continue;
    const norm = normalizeWord(match[0]);
    if (norm.length < MIN_CONTENT_LETTERS || STOP.has(norm) || STOP.has(match[0].toLowerCase()) || seen.has(norm)) continue;
    seen.add(norm);
    const lower = match[0].toLowerCase();
    out.push({ norm, shown: properWords.has(norm) ? capital(lower) : lower });
  }
  return out;
}

function scorePicture(units, transcript, properWords) {
  const content = contentWords(units, properWords);
  // The transcript's stop words go first, so "the" can never be taken for a content word.
  const spoken = tokensOf(prepareForMatch(transcript)).map(normalizeWord).filter(w => w && !STOP.has(w));
  const used = new Set();
  const matched = content.map(({ norm }) => {
    let best = -1;
    let bestSimilarity = 0;
    spoken.forEach((word, i) => {
      if (used.has(i)) return;
      const similarity = fairSimilarity(norm, word, properWords);
      if (similarity > bestSimilarity) { bestSimilarity = similarity; best = i; }
    });
    if (best < 0 || bestSimilarity < MATCH_AT) return false;
    used.add(best);
    return true;
  });
  const total = Math.min(content.length, ROUND3_GOAL_MAX);
  // The chips: the said words (story order, at most `total`), then missing words to fill up, longest first; shown in story order.
  const chosen = new Set();
  content.forEach((_w, i) => { if (matched[i] && chosen.size < total) chosen.add(i); });
  const correct = chosen.size;
  content.map((w, i) => ({ i, len: w.norm.length })).filter(({ i }) => !matched[i])
    .sort((a, b) => b.len - a.len || a.i - b.i)
    .forEach(({ i }) => { if (chosen.size < total) chosen.add(i); });
  const keys = content.map((w, i) => ({ t: w.shown, on: chosen.has(i) && matched[i] })).filter((_k, i) => chosen.has(i));
  const heardAnything = String(transcript ?? '').trim() !== '';
  const pass = total > 0 ? correct / total >= ROUND3_PASS_RATIO : heardAnything;
  const stars = total > 0 && correct === total ? 3 : pass ? 2 : 1;
  return { pass, stars, correct, total, weak: keys.find(k => !k.on)?.t ?? '', keys };
}

/**
 * Scores one take. `units` = the units of the picture ({ text }), `unit` = 0-based position (ignored in round 3), `transcript` is what
 * the engine heard (never returned), `properWords` = properWordsOf(pack.sentences).
 * Rounds 1-2 -> { pass, stars, correct, total, weak, words:[{ t, s:'ok'|'near'|'none' }] }
 * Round 3    -> { pass, stars, correct, total, weak, keys:[{ t, on }] }
 */
export function scoreSay({ round, units, unit = 0, transcript = '', properWords = new Set() } = {}) {
  const list = Array.isArray(units) ? units : [];
  if (round === 3) return scorePicture(list, transcript, properWords instanceof Set ? properWords : new Set(properWords || []));
  return scoreSentence(list[unit]?.text ?? '', transcript, properWords instanceof Set ? properWords : new Set(properWords || []));
}
