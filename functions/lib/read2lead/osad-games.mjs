// One Story a Day story game packs (R2L-OSAD-GAMES, lane S).
//
// A "pack" is the data behind the story games: sentences with timings, 12
// meaning questions and 2 "fix the story" sets. The prep tool writes a draft
// to private R2; the admin approves it; only the approved data.json is ever
// served to a game screen.
//
// PRIVACY: the repo is public. Nothing in here carries book text.
//
// R2 layout (bucket R2L_MEDIA), {KEY} matches OSAD_STORY_KEY_PATTERN:
//   osad/games/{KEY}/draft.json   written by scripts/osad/prep-osad-games.mjs
//   osad/games/{KEY}/data.json    written ONLY by the approve endpoint
//   osad/games/{KEY}/a100.mp3 | a85.mp3 | pic.jpg   written by the prep tool
//
// This file is pure (no I/O) so the prep tool and the approve endpoint share
// ONE validator. It must stay free of network and background calls: the
// account-route matrix test scans every dependency of an account entry point.
//
// Reuse survey (rule 21): ajv / zod were considered for the shape checks and
// rejected: the rules are cross-field (answers vs story tokens) and every
// message must be Vietnamese, so a schema library would not remove the code.

import { validateEnglishText } from '../../api/_homework.js';
import { isOsadStoryKey } from './osad-homework.mjs';

export const GAMES_PREFIX = 'osad/games/';
export const gamePackKey = (storyKey, name) => `${GAMES_PREFIX}${storyKey}/${name}`;
export const GAME_ASSETS = Object.freeze({
  'a100.mp3': 'audio/mpeg',
  'a85.mp3': 'audio/mpeg',
  'pic.jpg': 'image/jpeg',
  'retell.json': 'application/json',
  'map.json': 'application/json',
  'talk.json': 'application/json',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`r${i + 1}.mp3`, 'audio/mpeg'])),
});
export const isGameAssetName = (name) => Object.prototype.hasOwnProperty.call(GAME_ASSETS, String(name));

/** Words as written (punctuation kept on the word), quotes removed. Port of the Windows builder's toks(). */
export function toks(text) {
  return String(text ?? '')
    .replace(/[’‘]/g, "'")
    .replace(/[“”"]/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

/** Lower-case word with punctuation stripped. Port of key_of(). */
export function keyOf(word) {
  return String(word ?? '').toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9']/g, '');
}

const isInt = (n) => Number.isInteger(n);
const isStr = (v) => typeof v === 'string';
const norm = (v) => String(v).trim().toLowerCase();

/** Number of picture panels: the highest panel index plus one (0 when no sentence has a valid index). */
export function panelCount(sentences) {
  let max = -1;
  for (const s of Array.isArray(sentences) ? sentences : []) if (isInt(s?.si) && s.si > max) max = s.si;
  return max + 1;
}

const SUSPICIOUS = /[<>]|http/i;

/** Walks every string in a value and yields [path, string]. */
function* allStrings(value, path = []) {
  if (isStr(value)) { yield [path, value]; return; }
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) yield* allStrings(value[i], [...path, i]); return; }
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) yield* allStrings(value[k], [...path, k]); }
}

function itemOfPath(path) {
  if (path[0] === 'extra' && path[1] === 'quiz') return `quiz.${path[2]}`;
  if (path[0] === 'extra' && path[1] === 'fix') return `fix.${path[2]}.${path[3]}`;
  if (path[0] === 'sentences') return `sentences.${path[1]}`;
  return String(path[0] ?? 'pack');
}

const CHARSET_VI = 'Chỉ nhận chữ tiếng Anh không dấu, số và dấu câu thông thường.';

/**
 * Validates a story game pack (draft or approved shape).
 * @returns {{ok:boolean, errors:{item:string,msg_vi:string}[], warnings:{item:string,msg_vi:string}[]}}
 */
export function validateGamePack(pack) {
  const errors = [];
  const warnings = [];
  const err = (item, msg_vi) => errors.push({ item, msg_vi });
  const warn = (item, msg_vi) => warnings.push({ item, msg_vi });

  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    err('pack', 'Gói game không hợp lệ.');
    return { ok: false, errors, warnings };
  }

  // ---- key ---------------------------------------------------------------
  if (!isOsadStoryKey(pack.key)) err('key', 'Mã truyện không đúng dạng (ví dụ L1_Feb_04).');

  // ---- sentences & panels ------------------------------------------------
  const sentences = Array.isArray(pack.sentences) ? pack.sentences : [];
  if (sentences.length < 2) err('sentences', 'Truyện cần ít nhất 2 câu.');
  let siOk = true;
  sentences.forEach((s, i) => {
    if (!s || typeof s !== 'object') { err(`sentences.${i}`, `Câu ${i + 1} không hợp lệ.`); siOk = false; return; }
    if (!(Number.isFinite(s.s) && Number.isFinite(s.e) && s.s < s.e)) err(`sentences.${i}`, `Câu ${i + 1}: thời gian bắt đầu phải nhỏ hơn thời gian kết thúc.`);
    if (!isInt(s.si) || s.si < 0) { err(`sentences.${i}`, `Câu ${i + 1}: số thứ tự tranh phải là số nguyên từ 0 trở lên.`); siOk = false; }
    if (!isStr(s.text) || !s.text.trim()) err(`sentences.${i}`, `Câu ${i + 1} đang trống.`);
  });
  const np = panelCount(sentences);
  if (siOk && sentences.length >= 2) {
    if (np < 2 || np > 8) err('panels', 'Số tranh phải từ 2 đến 8.');
    else if (np !== 5) warn('panels', `Truyện có ${np} tranh (thường là 5): thầy kiểm tra lại.`);
  }

  // ---- no markup / links anywhere ----------------------------------------
  const seen = new Set();
  for (const [path, text] of allStrings({ sentences: pack.sentences, extra: pack.extra, title: pack.title })) {
    if (!SUSPICIOUS.test(text)) continue;
    const item = itemOfPath(path);
    if (seen.has(item)) continue;
    seen.add(item);
    err(item, 'Không được có ký tự < >, hoặc đường link (http).');
  }

  // ---- quiz --------------------------------------------------------------
  const extra = pack.extra && typeof pack.extra === 'object' ? pack.extra : {};
  const quiz = Array.isArray(extra.quiz) ? extra.quiz : [];
  if (quiz.length < 8 || quiz.length > 12) err('quiz', `Cần từ 8 đến 12 câu hỏi (hiện có ${quiz.length}).`);
  const storyTokens = ` ${sentences.map((s) => toks(s?.text).map(keyOf).filter(Boolean).join(' ')).join(' ')} `;
  const seenQuestions = new Map();
  const english = (item, value, label, allowUnderscore = false) => {
    if (!isStr(value)) { err(item, `${label} phải là chữ.`); return false; }
    const check = validateEnglishText(value, { maxLength: 200, allowUnderscore });
    if (!check.ok && check.reason === 'charset') { err(item, `${label} có ký tự chưa hỗ trợ ("${check.badChar}"). ${CHARSET_VI}`); return false; }
    if (!check.ok && check.reason === 'url') { err(item, `${label} không được chứa đường link.`); return false; }
    return true;
  };
  quiz.forEach((q, i) => {
    const item = `quiz.${i}`;
    if (!q || typeof q !== 'object') { err(item, `Câu hỏi ${i + 1} không hợp lệ.`); return; }
    if (!isStr(q.q) || q.q.trim().length < 3 || q.q.trim().length > 160) err(item, `Câu hỏi ${i + 1}: nội dung phải dài 3 đến 160 ký tự.`);
    else english(item, q.q, `Câu hỏi ${i + 1}`, true); // a ___ blank is a legitimate question
    const a = Array.isArray(q.a) ? q.a : [];
    if (a.length !== 4 || a.some((x) => !isStr(x))) err(item, `Câu hỏi ${i + 1}: cần đúng 4 đáp án.`);
    else {
      if (a.some((x) => x.trim().length < 1 || x.trim().length > 80)) err(item, `Câu hỏi ${i + 1}: mỗi đáp án dài 1 đến 80 ký tự.`);
      if (new Set(a.map(norm)).size !== 4) err(item, `Câu hỏi ${i + 1}: 4 đáp án phải khác nhau.`);
      a.forEach((x, j) => english(item, x, `Câu hỏi ${i + 1}, đáp án ${j + 1}`));
    }
    if (!isInt(q.s) || q.s < 0 || q.s >= sentences.length) err(item, `Câu hỏi ${i + 1}: số thứ tự câu truyện không đúng.`);
    // warnings
    if (isStr(q.q) && /^\s*how many\b/i.test(q.q)) warn(item, 'Câu đếm: máy không tự đếm được, thầy kiểm tra lại.');
    if (a.length === 4 && a.every(isStr)) {
      for (const wrong of a.slice(1)) {
        const t = toks(wrong).map(keyOf).filter(Boolean).join(' ');
        if (t && storyTokens.includes(` ${t} `)) { warn(item, 'Đáp án sai này cũng có trong truyện: kiểm tra lại.'); break; }
      }
    }
    if (isStr(q.q)) {
      const nq = norm(q.q);
      if (seenQuestions.has(nq)) warn(item, `Câu hỏi trùng với câu ${seenQuestions.get(nq) + 1}.`);
      else seenQuestions.set(nq, i);
    }
  });

  // ---- fix sets ----------------------------------------------------------
  const fix = Array.isArray(extra.fix) ? extra.fix : [];
  if (fix.length !== 2 || fix.some((set) => !Array.isArray(set))) err('fix', 'Cần đúng 2 bộ "Sửa truyện".');
  else {
    fix.forEach((set, a) => {
      if (set.length < 3 || set.length > 5) err(`fix.${a}`, `Bộ ${a + 1}: cần từ 3 đến 5 từ (hiện có ${set.length}).`);
      const used = new Set();
      set.forEach((f, b) => {
        const item = `fix.${a}.${b}`;
        const label = `Bộ ${a + 1}, từ ${b + 1}`;
        if (!f || typeof f !== 'object') { err(item, `${label}: không hợp lệ.`); return; }
        const sentenceOk = isInt(f.s) && f.s >= 0 && f.s < sentences.length;
        if (!sentenceOk) err(item, `${label}: số thứ tự câu truyện không đúng.`);
        if (!isStr(f.word) || !keyOf(f.word)) err(item, `${label}: thiếu từ đúng.`);
        else if (sentenceOk && !toks(sentences[f.s]?.text).map(keyOf).includes(keyOf(f.word))) {
          err(item, `${label}: từ "${f.word}" không có trong câu ${f.s + 1}.`);
        }
        const opts = Array.isArray(f.opts) ? f.opts : [];
        if (opts.length !== 3 || opts.some((x) => !isStr(x))) err(item, `${label}: cần đúng 3 lựa chọn.`);
        else if (opts[0] !== f.word) err(item, `${label}: lựa chọn đầu tiên phải là từ đúng.`);
        if (!isStr(f.fake) || !f.fake.trim()) err(item, `${label}: thiếu từ sai.`);
        else {
          if (norm(f.fake) === norm(f.word ?? '')) err(item, `${label}: từ sai không được trùng từ đúng.`);
          if (opts.some((x) => isStr(x) && norm(x) === norm(f.fake))) err(item, `${label}: từ sai không được nằm trong các lựa chọn.`);
        }
        for (const [name, value] of [['từ đúng', f.word], ['từ sai', f.fake], ...opts.map((x, j) => [`lựa chọn ${j + 1}`, x])]) {
          if (isStr(value)) english(item, value, `${label}, ${name}`);
        }
        const dupe = `${f.s}|${isStr(f.word) ? keyOf(f.word) : ''}`;
        if (used.has(dupe)) err(item, `${label}: trùng (câu, từ) với một từ khác trong bộ.`);
        used.add(dupe);
      });
    });
  }

  // De-duplicate identical (item,msg) pairs that the per-field loops can repeat.
  const dedupe = (rows) => rows.filter((row, i) => rows.findIndex((r) => r.item === row.item && r.msg_vi === row.msg_vi) === i);
  const cleanErrors = dedupe(errors);
  return { ok: cleanErrors.length === 0, errors: cleanErrors, warnings: dedupe(warnings) };
}

/** The `checks` list stored in / shown for a pack: errors then warnings, tagged with a level. */
export function checksOf(result) {
  return [
    ...result.errors.map((e) => ({ level: 'error', item: e.item, msg_vi: e.msg_vi })),
    ...result.warnings.map((w) => ({ level: 'warn', item: w.item, msg_vi: w.msg_vi })),
  ];
}

const pickQuiz = (q) => (q && typeof q === 'object' ? { q: q.q, a: q.a, s: q.s } : q);
const pickFix = (f) => (f && typeof f === 'object' ? { s: f.s, word: f.word, fake: f.fake, opts: f.opts } : f);

/**
 * Builds the pack to validate/store on approve: the base pack with `extra`
 * replaced by the posted {quiz, fix}. Only the known fields of each item are
 * kept, so a posted body cannot smuggle other keys into data.json.
 */
export function buildApprovedPack(base, body, nowIso) {
  const quiz = Array.isArray(body?.quiz) ? body.quiz.map(pickQuiz) : body?.quiz;
  const fix = Array.isArray(body?.fix) ? body.fix.map((set) => (Array.isArray(set) ? set.map(pickFix) : set)) : body?.fix;
  const { checks: _old, ...rest } = base;
  return { ...rest, extra: { quiz, fix }, status: 'approved', approved_at: nowIso };
}
