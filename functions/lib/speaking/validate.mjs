// SPK-HW: ids, text cleaning and the validators for roster names, plans (weeks/tasks) and marks.
// Pure: no storage, no network. Every validator returns { ok:true, value } or { ok:false, error, message }
// (message is Vietnamese, addressed to the teacher, and names the week where there is one).

import { words } from './loop.mjs';

export const ID = {
  cls: /^[a-z0-9-]{2,24}$/,
  week: /^w\d{2}$/,
  student: /^s_[a-z0-9]{10}$/,
  rec: /^r_[a-z0-9]{12}$/,
  doc: /^[A-Za-z0-9_-]{20,80}$/,
  version: /^\d{13}$/,
};

export const MAX_SLIDES = 120;
export const MAX_DECKS = 6;
export const MAX_WEEKS = 60;
export const KINDS = ['talk', 'ielts'];
export const LEVELS = ['not_yet', 'with_help', 'alone'];
export const WEAKEST = ['flow', 'grammar', 'words', 'sound'];

export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg'];
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
export const DAILY_UPLOADS = 10;

const EXT = {
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg',
};
export const MEDIA_EXTS = ['webm', 'mp4', 'mov', 'm4a', 'aac', 'mp3', 'wav', 'ogg'];
export const extFor = (type) => EXT[type] ?? null;
export const CONTENT_TYPE_BY_EXT = {
  webm: 'video/webm', mp4: 'video/mp4', mov: 'video/quicktime', m4a: 'audio/mp4', aac: 'audio/aac',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
};

/** What a task's media setting accepts. audio also takes video/mp4 (some phones label voice files so). */
export function allowedTypes(media) {
  return media === 'video' ? VIDEO_TYPES : [...AUDIO_TYPES, 'video/mp4'];
}
export const capFor = (media) => (media === 'video' ? MAX_VIDEO_BYTES : MAX_AUDIO_BYTES);
export const bareType = (value) => String(value ?? '').split(';')[0].trim().toLowerCase();

const bad = (error, message) => ({ ok: false, error, message });
const good = (value) => ({ ok: true, value });

const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g;
const CONTROL_NL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const cut = (text, max) => Array.from(text).slice(0, max).join('');
export const length = (text) => Array.from(text).length;

/** Free text (kept as typed: Vietnamese, curly quotes, arrows, ellipsis...). Control characters out, newlines kept. */
export function cleanText(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').replace(CONTROL, '').trim();
}

/** A person's or class's name: one line, trimmed, 1-40 characters. */
export function cleanName(value) {
  const text = String(value ?? '').replace(CONTROL_NL, ' ').replace(/\s+/g, ' ').trim();
  const n = length(text);
  if (n < 1 || n > 40) return bad('name_invalid', 'Tên cần từ 1 đến 40 ký tự.');
  return good(text);
}

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Vietnam calendar date (UTC+7) of a millisecond timestamp. */
export const vietnamDate = (ms) => new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

function textField(value, label, { max, min = 0, week }) {
  if (typeof value !== 'string') return bad('plan_invalid', `${week}: "${label}" phải là chữ.`);
  const text = cleanText(value);
  const n = length(text);
  if (n < min) return bad('plan_invalid', `${week}: "${label}" đang trống.`);
  if (n > max) return bad('plan_invalid', `${week}: "${label}" dài quá ${max} ký tự.`);
  return good(text);
}

/** SPK-LOOP rubric: 2-4 checks, ids c1-c4, unique. Only the fields of each check's kind are kept. */
function validateRubric(rubric, maxS, week) {
  if (!Array.isArray(rubric) || rubric.length < 2 || rubric.length > 4) return bad('plan_invalid', `${week}: "rubric" cần từ 2 đến 4 tiêu chí.`);
  const seen = new Set();
  const out = [];
  for (const [i, c] of rubric.entries()) {
    const at = `rubric[${i}]`;
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^c[1-4]$/.test(c.id) || seen.has(c.id)) return bad('plan_invalid', `${week}: "${at}.id" phải là c1 đến c4 và không trùng.`);
    seen.add(c.id);
    const item = { id: c.id, kind: c.kind };
    for (const key of ['label', 'fix_en', 'fix_vi']) {
      const t = textField(c[key], `${at}.${key}`, { max: 160, min: 1, week });
      if (!t.ok) return t;
      item[key] = t.value;
    }
    if (c.kind === 'phrases') {
      if (!Array.isArray(c.phrases) || c.phrases.length < 1 || c.phrases.length > 8) return bad('plan_invalid', `${week}: "${at}.phrases" cần từ 1 đến 8 cụm từ.`);
      item.phrases = [];
      const heard = new Set();
      for (const [k, p] of c.phrases.entries()) {
        const t = textField(p, `${at}.phrases[${k}]`, { max: 60, min: 1, week });
        if (!t.ok) return t;
        if (!/[\p{L}\p{N}]/u.test(t.value)) return bad('plan_invalid', `${week}: "${at}.phrases[${k}]" phải có chữ.`);
        const norm = words(t.value).map((w) => w.norm).join(' ');
        if (heard.has(norm)) return bad('plan_invalid', `${week}: "${at}.phrases[${k}]" bị trùng với cụm từ khác.`);
        heard.add(norm);
        item.phrases.push(t.value);
      }
      if (!isInt(c.min, 1, item.phrases.length)) return bad('plan_invalid', `${week}: "${at}.min" phải là số từ 1 đến ${item.phrases.length}.`);
      item.min = c.min;
    } else if (c.kind === 'idea') {
      const t = textField(c.meaning, `${at}.meaning`, { max: 300, min: 10, week });
      if (!t.ok) return t;
      if (length(t.value) < 10) return bad('plan_invalid', `${week}: "${at}.meaning" cần ít nhất 10 ký tự.`);
      item.meaning = t.value;
    } else if (c.kind === 'min_seconds') {
      if (!isInt(c.seconds, 5, maxS)) return bad('plan_invalid', `${week}: "${at}.seconds" phải là số giây từ 5 đến ${maxS}.`);
      item.seconds = c.seconds;
    } else {
      return bad('plan_invalid', `${week}: "${at}.kind" phải là phrases, idea hoặc min_seconds.`);
    }
    out.push(item);
  }
  return good(out);
}

/** Task = { question, hint, steps:[{label, starter}] (3-6), media, max_s (5-150), due, rubric? }. `week` names it in errors. */
export function validateTask(task, week = 'Bài') {
  if (!task || typeof task !== 'object' || Array.isArray(task)) return bad('plan_invalid', `${week}: bài nói phải là một nhóm thông tin.`);
  const q = textField(task.question, 'question', { max: 600, min: 1, week });
  if (!q.ok) return q;
  const hint = textField(task.hint ?? '', 'hint', { max: 1000, week });
  if (!hint.ok) return hint;
  if (!Array.isArray(task.steps) || task.steps.length < 3 || task.steps.length > 6) {
    return bad('plan_invalid', `${week}: cần từ 3 đến 6 bước (đang có ${Array.isArray(task.steps) ? task.steps.length : 0}).`);
  }
  const steps = [];
  for (const [i, step] of task.steps.entries()) {
    if (!step || typeof step !== 'object') return bad('plan_invalid', `${week}: bước ${i + 1} không đọc được.`);
    const label = textField(step.label, `steps[${i}].label`, { max: 120, min: 1, week });
    if (!label.ok) return label;
    const starter = textField(step.starter ?? '', `steps[${i}].starter`, { max: 300, week });
    if (!starter.ok) return starter;
    steps.push({ label: label.value, starter: starter.value });
  }
  if (task.media !== 'video' && task.media !== 'audio') return bad('plan_invalid', `${week}: "media" phải là video hoặc audio.`);
  if (!isInt(task.max_s, 5, 150)) return bad('plan_invalid', `${week}: "max_s" phải là số giây từ 5 đến 150.`);
  if (!isDate(task.due)) return bad('plan_invalid', `${week}: "due" phải có dạng YYYY-MM-DD.`);
  const out = { question: q.value, hint: hint.value, steps, media: task.media, max_s: task.max_s, due: task.due };
  if (task.rubric !== undefined && task.rubric !== null) {
    const rubric = validateRubric(task.rubric, task.max_s, week);
    if (!rubric.ok) return rubric;
    out.rubric = rubric.value;
  }
  return good(out);
}

/** Deck = { title, doc, from?, to? }. from/to are 1-based page numbers, both optional. */
export function validateDeck(deck, week = 'Bài') {
  if (!deck || typeof deck !== 'object') return bad('plan_invalid', `${week}: một bộ slide không đọc được.`);
  const title = textField(deck.title, 'deck.title', { max: 120, min: 1, week });
  if (!title.ok) return title;
  if (typeof deck.doc !== 'string' || !ID.doc.test(deck.doc)) return bad('plan_invalid', `${week}: mã slide ("doc") không hợp lệ.`);
  const out = { title: title.value, doc: deck.doc };
  for (const k of ['from', 'to']) {
    if (deck[k] === undefined || deck[k] === null || deck[k] === '') continue;
    if (!isInt(deck[k], 1, MAX_SLIDES)) return bad('plan_invalid', `${week}: "${k}" phải là số trang từ 1 đến ${MAX_SLIDES}.`);
    out[k] = deck[k];
  }
  if (out.from !== undefined && out.to !== undefined && out.from > out.to) return bad('plan_invalid', `${week}: "from" lớn hơn "to".`);
  return good(out);
}

/** The editable part of a week (everything but opened_at / slides_opened_at, which the server owns). */
export function validateWeek(raw, position) {
  const label = raw && typeof raw.id === 'string' && ID.week.test(raw.id) ? `Tuần ${raw.id}` : `Tuần thứ ${position + 1}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('plan_invalid', `${label}: không đọc được.`);
  if (typeof raw.id !== 'string' || !ID.week.test(raw.id)) return bad('plan_invalid', `${label}: mã tuần phải có dạng w01.`);
  if (!isDate(raw.starts)) return bad('plan_invalid', `${label}: "starts" phải có dạng YYYY-MM-DD.`);
  const title = textField(raw.title, 'title', { max: 120, min: 1, week: label });
  if (!title.ok) return title;
  if (raw.kind !== 'lesson' && raw.kind !== 'mock') return bad('plan_invalid', `${label}: "kind" phải là lesson hoặc mock.`);
  if (!Array.isArray(raw.decks ?? [])) return bad('plan_invalid', `${label}: "decks" phải là danh sách.`);
  const rawDecks = raw.decks ?? [];
  if (rawDecks.length > MAX_DECKS) return bad('plan_invalid', `${label}: tối đa ${MAX_DECKS} bộ slide.`);
  const decks = [];
  for (const d of rawDecks) {
    const v = validateDeck(d, label);
    if (!v.ok) return v;
    decks.push(v.value);
  }
  let task = null;
  if (raw.task !== null && raw.task !== undefined) {
    const t = validateTask(raw.task, label);
    if (!t.ok) return t;
    task = t.value;
  }
  return good({ id: raw.id, starts: raw.starts, title: title.value, kind: raw.kind, decks, task });
}

/** A whole plan: unique ids, at most MAX_WEEKS. Returns the editable weeks (no opened_* yet). */
export function validateWeeks(weeks) {
  if (!Array.isArray(weeks)) return bad('plan_invalid', 'Kế hoạch phải là một danh sách các tuần.');
  if (weeks.length > MAX_WEEKS) return bad('plan_invalid', `Tối đa ${MAX_WEEKS} tuần.`);
  const seen = new Set();
  const out = [];
  for (const [i, raw] of weeks.entries()) {
    const v = validateWeek(raw, i);
    if (!v.ok) return v;
    if (seen.has(v.value.id)) return bad('plan_invalid', `Tuần ${v.value.id}: bị trùng mã.`);
    seen.add(v.value.id);
    out.push(v.value);
  }
  return good(out);
}

function optText(value, label) {
  if (value === undefined || value === null) return good('');
  if (typeof value !== 'string') return bad('mark_invalid', `"${label}" phải là chữ.`);
  const text = cleanText(value);
  if (length(text) > 600) return bad('mark_invalid', `"${label}" dài quá 600 ký tự.`);
  return good(text);
}

/** Mark input: fix required, texts <= 600 characters, the rest optional. */
export function validateMark(input) {
  if (!input || typeof input !== 'object') return bad('mark_invalid', 'Phần chấm bài không đọc được.');
  const fix = optText(input.fix, 'fix');
  if (!fix.ok) return fix;
  if (fix.value === '') return bad('fix_required', 'Thầy viết một điều con cần sửa nhé.');
  const goodText = optText(input.good, 'good');
  if (!goodText.ok) return goodText;
  const level = input.level ?? null;
  if (level !== null && !LEVELS.includes(level)) return bad('mark_invalid', '"level" không đúng.');
  const correct10 = input.correct10 ?? null;
  if (correct10 !== null && !isInt(correct10, 0, 10)) return bad('mark_invalid', '"correct10" phải là số từ 0 đến 10.');
  const weakest = input.weakest ?? null;
  if (weakest !== null && !WEAKEST.includes(weakest)) return bad('mark_invalid', '"weakest" không đúng.');
  let band = input.band ?? null;
  if (band !== null) {
    if (typeof band !== 'string') return bad('mark_invalid', '"band" phải là chữ.');
    band = cleanText(band);
    if (length(band) > 20) return bad('mark_invalid', '"band" quá dài.');
    if (band === '') band = null;
  }
  return good({ good: goodText.value, fix: fix.value, level, correct10, weakest, band });
}

export { cut };
