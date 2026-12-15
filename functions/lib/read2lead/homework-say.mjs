// R2L-OSAD-SAY-SOLO packet C1: the pure scorer of "Wake the Story" speaking (spec SPEC_R2L_OSAD_SAY_SCORE.md, 2 and 3.3).
// PURE: no I/O, no clock, no logging. It never sees the audio and never returns the transcript.
//
// Rounds 1-2: every word of the book's sentence, as `scoreTranscript` counts it (a, an, the, is, are, was, were, to, of, in, on, at
// are shown but not counted). Round 3: the different content words of the whole picture, any of them counts.
import { lightWords, normalizeWord, scoreTranscript, wordSimilarity } from '../../../src/lib/shadowing-score.mjs';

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

// ---- numbers: the engine writes "3" for "three" -----------------------------------------------------------------------------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const numberWord = n => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));

/**
 * Whole numbers 0-99 written in digits become ONE token ("3" -> "three", "25" -> "twenty-five"; the hyphen is dropped when words are
 * compared, so "twenty-five" in the book matches "25" from the engine). Other numbers ("100", "3.5", "10:30", "1,000", "3rd") stay.
 * Never adds or removes a whitespace token, so word positions of the book text are kept.
 * KNOWN LIMIT: "twenty five" written as two separate words is two tokens and does NOT match "25" (merging them would change the
 * number of words of the book text). "twenty-five" with the hyphen does.
 */
export function spellNumbers(text) {
  return String(text ?? '').replace(/(?<![\w.,:/])(\d{1,2})(?!\w|[.,:/]\d)/g, (_all, digits) => numberWord(Number(digits)));
}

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

function scoreSentence(text, transcript) {
  const shown = tokensOf(text);
  const book = spellNumbers(text);
  const heard = spellNumbers(transcript);
  const lit = lightWords(book, heard);
  const spelled = tokensOf(book);
  // A token without letters (a dash, an ampersand) copies the word before it; the first ones copy the word after them.
  const status = shown.map((_t, i) => (hasLetters(spelled[i]) ? LIGHT_TO_SHOWN[lit[i]?.status] || 'none' : null));
  const firstKnown = status.find(s => s !== null) ?? 'none';
  let before = firstKnown;
  for (let i = 0; i < status.length; i += 1) {
    if (status[i] === null) status[i] = before;
    else before = status[i];
  }
  const scored = scoreTranscript(book, heard);
  const total = scored.total_count;
  const correct = scored.exact_count;
  const heardAnything = String(transcript ?? '').trim() !== '';
  const pass = total > 0 ? scored.score_percent >= PASS_PERCENT : heardAnything;
  const stars = total > 0 && correct === total ? 3 : pass ? 2 : 1;
  const weakToken = [...scored.words_missed, ...scored.words_close].map(cleanWeak).find(Boolean) || '';
  return { pass, stars, correct, total, weak: weakToken, words: shown.map((t, i) => ({ t, s: status[i] })) };
}

// ---- round 3 ----------------------------------------------------------------------------------------------------------------
const capital = word => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * Words written with a capital in the MIDDLE of a sentence somewhere in the pack (names): lower-case letters only, as a Set.
 * A word after a full stop or inside an opening quote is a sentence start, not a name; "I" and "I'm" are never names.
 */
export function properWordsOf(sentences) {
  const names = new Set();
  for (const sentence of Array.isArray(sentences) ? sentences : []) {
    const tokens = tokensOf(sentence?.text);
    tokens.forEach((token, i) => {
      if (i === 0) return;
      const match = WORD.exec(token);
      if (!match || !/^[A-ZÀ-Þ]/.test(match[0])) return;
      if (/["“‘'(\[]/.test(token.slice(0, match.index))) return;
      if (/[.!?…][)"”’'\]]*$/.test(tokens[i - 1])) return;
      const lower = match[0].toLowerCase();
      if (lower === 'i' || /^i['’]/.test(lower)) return;
      const norm = normalizeWord(match[0]);
      if (norm) names.add(norm);
    });
  }
  return names;
}

/** The different content words of a picture, in story order: [{ norm, shown }]. */
function contentWords(units, properWords) {
  const seen = new Set();
  const out = [];
  for (const token of tokensOf(spellNumbers(units.map(u => u?.text ?? '').join(' ')))) {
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
  const spoken = tokensOf(spellNumbers(transcript)).map(normalizeWord).filter(w => w && !STOP.has(w));
  const used = new Set();
  const matched = content.map(({ norm }) => {
    let best = -1;
    let bestSimilarity = 0;
    spoken.forEach((word, i) => {
      if (used.has(i)) return;
      const similarity = wordSimilarity(norm, word);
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
  return scoreSentence(list[unit]?.text ?? '', transcript);
}
