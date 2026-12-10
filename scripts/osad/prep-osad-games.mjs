#!/usr/bin/env node
// prep-osad-games.mjs: One Story a Day story game packs (R2L-OSAD-GAMES, Lead-run).
//
// Turns a story key into a DRAFT pack: sentences with timings, the book voice
// at 100% and 85%, the 5-panel picture, plus 12 meaning questions and 2 "fix
// the story" sets. Never runs in CI or production. The inputs (book text,
// audio, pictures) live OUTSIDE this public repo; nothing here carries them.
//
// Usage:
//   node scripts/osad/prep-osad-games.mjs (--keys L1_Feb_04,L1_Jan_28 | --month L1:Feb)
//     --pack <stories_L1_L2.json> --workspace <pack/workspace> --media <USB copy dir>
//     --out <dir outside the repo> [--content <games/content dir>]
//     [--no-llm] [--model <openrouter id>] [--upload [--apply --bucket <name> [--replace-approved]]]
//
// --upload PRINTS the exact R2 puts and writes nothing. Only --apply with
// --bucket runs them (`wrangler r2 object put ... --remote`). data.json is
// NEVER put: only the approve endpoint writes it. Workers never pass --apply.
// --apply also refuses a story whose approved data.json already exists in the bucket,
// unless --replace-approved is passed (S-2 follow-up 3).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { checksOf, gamePackKey, keyOf, panelCount, toks, validateGamePack } from '../../functions/lib/read2lead/osad-games.mjs';
import { isOsadStoryKey } from '../../functions/lib/read2lead/osad-homework.mjs';

export const SLOW = 0.85;
// Default model: UNCONFIRMED against the live OpenRouter list (see the packet report); override with --model.
export const DEFAULT_MODEL = 'openai/gpt-5.4-mini';
export const COST_CAP_STORY_USD = 0.05;
export const COST_CAP_RUN_USD = 2;
// Deliberately pessimistic per-million-token prices (USD) for the estimate; the real rate is lower.
export const PRICE_IN_PER_M = 2;
export const PRICE_OUT_PER_M = 8;
const EXPECTED_OUT_TOKENS = 3000;

const BREAK = new Set(['and', 'but', 'because', 'so', 'when', 'of', 'to', 'in', 'on', 'at', 'with', 'for', 'from', 'says', 'said']);

// ---------------------------------------------------------------------------
// Windows path -> local path
// ---------------------------------------------------------------------------
const WINDOWS_ROOTS = ['D:\\One Story a Day\\', 'D:\\giáo trình one story a day\\'];
const fold = (s) => s.normalize('NFC').toLowerCase();

/**
 * Maps a Windows path from the builder's json to a file under `mediaRoot`.
 * Segments are matched case-insensitively in NFC form. Returns
 * { path } or { missing: <the path that was looked for> }; never throws.
 */
export function mapWindowsPath(winPath, mediaRoot, { list = (dir) => { try { return readdirSync(dir); } catch { return null; } } } = {}) {
  const text = String(winPath || '').normalize('NFC');
  const root = WINDOWS_ROOTS.find((r) => fold(text).startsWith(fold(r)));
  const rest = (root ? text.slice(root.length) : text.replace(/^[A-Za-z]:\\/, '')).split('\\').filter(Boolean);
  let dir = mediaRoot;
  for (let i = 0; i < rest.length; i++) {
    const entries = list(dir);
    const hit = entries && entries.find((name) => fold(name) === fold(rest[i]));
    if (!hit) return { missing: join(dir, ...rest.slice(i)) };
    dir = join(dir, hit);
  }
  return { path: dir };
}

// ---------------------------------------------------------------------------
// Timing maths (port of build() in the Windows builder)
// ---------------------------------------------------------------------------
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;

/** Sentences the game uses: those with a panel (si >= 0) and a start time. */
export const usableSentences = (orig) => (orig.sentences || []).filter((s) => s.si >= 0 && s.start !== undefined && s.start !== null);

/** The cut window of the recording, in seconds. */
export function cutWindow(orig, sents = usableSentences(orig)) {
  return {
    t0: Math.max(0, sents[0].start - 0.25),
    t1: Math.min(orig.length, sents[sents.length - 1].end + 0.5),
  };
}

/** Sentence start/end on the 100% timeline, relative to the cut start. */
export function sentenceTimes(sent, t0, t1) {
  return { s: r3(Math.max(0, sent.start - 0.08 - t0)), e: r3(Math.min(t1, sent.end + 0.15) - t0) };
}

// ---------------------------------------------------------------------------
// Words and chunks
// ---------------------------------------------------------------------------
/** Spreads the words evenly through [start, end], weighted by character length. */
export function spreadWords(words, start, end) {
  const weights = words.map((w) => Math.max(1, w.length));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let at = start;
  return words.map((_, i) => {
    const from = at;
    at += ((end - start) * weights[i]) / total;
    return [from, i === words.length - 1 ? end : at];
  });
}

/**
 * Word times [start,end][] on the recording's own timeline. Uses heard words
 * ({w,s,e}, from content/words/<KEY>.json) when their token sequence matches
 * the sentence; otherwise spreads the words evenly.
 */
export function wordTimes(sent, heard) {
  const words = toks(sent.text);
  if (Array.isArray(heard) && heard.length) {
    const pool = heard.filter((h) => h.e > sent.start - 0.4 && h.s < sent.end + 0.4);
    const same = pool.length === words.length && pool.every((h, i) => keyOf(h.w) === keyOf(words[i]));
    if (same) return { words, times: pool.map((h) => [Math.max(h.s, sent.start), Math.min(h.e, sent.end)]), source: 'heard' };
  }
  return { words, times: spreadWords(words, sent.start, sent.end), source: 'spread' };
}

/** Port of auto_chunks(): chunk sizes (in words). */
export function autoChunks(ws) {
  const pieces = [];
  let cur = [];
  for (const w of ws) {
    if (cur.length && BREAK.has(keyOf(w))) { pieces.push(cur); cur = []; }
    cur.push(w);
    if (/[,.!?;:]$/.test(w)) { pieces.push(cur); cur = []; }
  }
  if (cur.length) pieces.push(cur);
  const out = [];
  for (let p of pieces) {
    while (p.length > 4) {
      const n = p.length !== 5 ? 3 : 2;
      out.push(p.slice(0, n));
      p = p.slice(n);
    }
    out.push(p);
  }
  const merged = [];
  for (const p of out) {
    const last = merged[merged.length - 1];
    if (last && (p.length === 1 || last.length === 1) && last.length + p.length <= 4 && ws.length > 1) merged[merged.length - 1] = last.concat(p);
    else merged.push(p);
  }
  return merged.map((p) => p.length);
}

/** content/chunks/<KEY>.txt -> lines ('|' = cut). Comment and blank lines are dropped. */
export const parseChunksFile = (text) => String(text).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

/** Chunk sizes for sentence n from a chunks file; throws (the builder's assert) when the words differ. */
export function chunkSizesFromLine(key, n, line, words) {
  const parts = line.split('|').map((p) => p.split(/\s+/).filter(Boolean));
  const flat = parts.flat();
  if (flat.length !== words.length || flat.some((w, i) => w !== words[i])) {
    throw new Error(`${key} line ${n + 1}: ${JSON.stringify(line)} != ${JSON.stringify(words.join(' '))}`);
  }
  return parts.map((p) => p.length);
}

/**
 * Builds the pack sentences from the builder's orig json.
 * `chunkLines` (optional) must have one line per usable sentence.
 */
export function buildSentences(key, orig, { heard = null, chunkLines = null } = {}) {
  const sents = usableSentences(orig);
  if (sents.length < 1) throw new Error(`${key}: no usable sentences`);
  if (chunkLines && chunkLines.length !== sents.length) throw new Error(`${key}: ${chunkLines.length} chunk lines, ${sents.length} sentences`);
  const { t0, t1 } = cutWindow(orig, sents);
  const out = sents.map((sent, n) => {
    const { words, times, source } = wordTimes(sent, heard);
    const sizes = chunkLines ? chunkSizesFromLine(key, n, chunkLines[n], words) : autoChunks(words);
    const edges = [sent.start];
    let i = 0;
    for (const size of sizes.slice(0, -1)) { i += size; edges.push(times[i][0]); }
    edges.push(sent.end);
    const chunks = [];
    i = 0;
    sizes.forEach((size, c) => {
      chunks.push({ text: words.slice(i, i + size).join(' '), s: r3(edges[c] - t0), e: r3(edges[c + 1] - t0) });
      i += size;
    });
    return {
      text: String(sent.text).replace(/\u2019/g, "'"),
      who: sent.who || '',
      si: sent.si,
      words: words.map((w, k) => [w, r2(times[k][0] - t0), r2(times[k][1] - t0)]),
      ...sentenceTimes(sent, t0, t1),
      chunks,
      _wordSource: source,
    };
  });
  return { t0, t1, sentences: out.map(({ _wordSource, ...rest }) => rest), wordSources: out.map((s) => s._wordSource) };
}

// ---------------------------------------------------------------------------
// ffmpeg argument lists
// ---------------------------------------------------------------------------
export function ffmpegAudioArgs(mp3, t0, t1, outFile, { slow = false } = {}) {
  return ['-v', 'error', '-y', '-ss', t0.toFixed(3), '-to', t1.toFixed(3), '-i', mp3, '-ac', '1', '-ar', '44100',
    ...(slow ? ['-filter:a', `atempo=${SLOW}`] : []), '-b:a', '80k', outFile];
}
export const ffmpegPictureArgs = (image, outFile) => ['-v', 'error', '-y', '-i', image, '-vf', 'scale=1600:-2', '-q:v', '5', outFile];

// ---------------------------------------------------------------------------
// Questions: import or ONE LLM call (+ one repair retry)
// ---------------------------------------------------------------------------
export function buildPrompt(story) {
  const lines = story.sentences.map((s, i) => `${i}: ${s.text}`).join('\n');
  return [
    'You write listening/understanding games for a children\'s English class (ages 6-12, A1-A2).',
    'Use ONLY the story below. Do not invent facts beyond it. Plain ASCII English, no markup, no links.',
    '',
    `Story "${story.title}" (sentences are numbered from 0):`,
    lines,
    '',
    'Return ONE JSON object: {"quiz":[...12 items...],"fix":[[...5 items...],[...5 items...]]}',
    '- quiz item: {"q": question 3-160 chars, "a": [correct, wrong, wrong, wrong], "s": sentence index}.',
    '  12 questions about MEANING: include "why" questions, "which is NOT", inference and counting.',
    '  The correct answer is ALWAYS a[0]. Wrong answers must be believable and must not appear word for word in the story.',
    '- fix item: {"s": sentence index, "word": a word that is in that sentence, "fake": a different word that changes the MEANING and keeps the grammar correct, "opts": [word, other, other]}.',
    '  opts[0] must equal word; fake must NOT be in opts. Set 0 is a "listen" set. Set 1 is a "from memory" set: its wrong words sound near the real word.',
    'Four answers per question must be distinct. No "How many" questions.',
  ].join('\n');
}

export function parseLlmReply(text) {
  let body = String(text ?? '').trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(body);
  if (fence) body = fence[1].trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in the reply');
  const parsed = JSON.parse(body.slice(start, end + 1));
  if (!Array.isArray(parsed.quiz) || !Array.isArray(parsed.fix)) throw new Error('reply needs "quiz" and "fix" arrays');
  return { quiz: parsed.quiz, fix: parsed.fix };
}

export function estimateCostUsd(prompt) {
  return ((prompt.length / 4) * PRICE_IN_PER_M + EXPECTED_OUT_TOKENS * PRICE_OUT_PER_M) / 1e6;
}

/**
 * ONE draft call plus at most one repair retry. `call(messages)` returns the
 * reply text (injected for tests). Returns {extra, calls} or {errors, calls}.
 */
export async function draftQuestions(story, call) {
  const prompt = buildPrompt(story);
  const messages = [{ role: 'user', content: prompt }];
  let calls = 0;
  let lastErrors = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    calls++;
    let reply;
    try { reply = await call(messages); } catch (error) { return { errors: [{ item: 'llm', msg_vi: `Gọi mô hình lỗi: ${error.message}` }], calls }; }
    let extra;
    try { extra = parseLlmReply(reply); } catch (error) {
      lastErrors = [{ item: 'reply', msg_vi: `Không đọc được câu trả lời: ${error.message}` }];
      messages.push({ role: 'assistant', content: String(reply ?? '') }, { role: 'user', content: `That was not valid. ${error.message}. Return ONLY the JSON object.` });
      continue;
    }
    const result = validateGamePack({ ...story, extra });
    if (result.ok) return { extra, calls, warnings: result.warnings };
    lastErrors = result.errors;
    messages.push({ role: 'assistant', content: String(reply) }, {
      role: 'user',
      content: `Fix these problems and return ONLY the corrected JSON object:\n${result.errors.map((e) => `${e.item}: ${e.msg_vi}`).join('\n')}`,
    });
  }
  return { errors: lastErrors, calls };
}

export function openRouterCaller({ model, apiKey, fetchFn = fetch }) {
  return async (messages) => {
    const res = await fetchFn('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.4, response_format: { type: 'json_object' } }),
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const body = await res.json();
    return body?.choices?.[0]?.message?.content ?? '';
  };
}

/** Imported content/games/<KEY>.json -> extra (the "note" field is dropped). */
export const importExtra = (raw) => ({ quiz: raw.quiz, fix: raw.fix });

// ---------------------------------------------------------------------------
// Upload plan (draft + audio + picture only: NEVER data.json)
// ---------------------------------------------------------------------------
export function planPuts(key, outDir, { size = (p) => (existsSync(p) ? statSync(p).size : null) } = {}) {
  const files = [['draft.json', 'application/json'], ['a100.mp3', 'audio/mpeg'], ['a85.mp3', 'audio/mpeg'], ['pic.jpg', 'image/jpeg']];
  return files.map(([name, contentType]) => {
    const source = join(outDir, key, name);
    return { r2_key: gamePackKey(key, name), source, bytes: size(source), content_type: contentType };
  });
}

export const wranglerArgs = (bucket, item) => ['wrangler', 'r2', 'object', 'put', `${bucket}/${item.r2_key}`, '--file', item.source, '--content-type', item.content_type, '--remote'];

export function formatPuts(plan, { apply }) {
  const lines = [apply ? 'R2 UPLOAD (--apply)' : 'R2 UPLOAD PLAN (dry run: nothing is written)'];
  for (const item of plan) lines.push(`  PUT  ${item.r2_key}  <-  ${item.source}  [${item.content_type}, ${item.bytes ?? '-'} bytes]`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export function isInsideRepo(path, repoRoot = DEFAULT_REPO_ROOT) {
  const rel = relative(resolve(repoRoot), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function parseArgs(argv) {
  const f = { keys: [], month: null, pack: null, workspace: null, media: null, content: null, out: null, noLlm: false, model: DEFAULT_MODEL, upload: false, apply: false, replaceApproved: false, bucket: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--keys') f.keys = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--month') f.month = argv[++i];
    else if (a === '--pack') f.pack = argv[++i];
    else if (a === '--workspace') f.workspace = argv[++i];
    else if (a === '--media') f.media = argv[++i];
    else if (a === '--content') f.content = argv[++i];
    else if (a === '--out') f.out = argv[++i];
    else if (a === '--no-llm') f.noLlm = true;
    else if (a === '--model') f.model = argv[++i];
    else if (a === '--upload') f.upload = true;
    else if (a === '--apply') f.apply = true;
    else if (a === '--replace-approved') f.replaceApproved = true;
    else if (a === '--bucket') f.bucket = argv[++i];
    else throw new Error(`unknown flag ${a}`);
  }
  return f;
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Resolves --keys / --month L1:Feb against the story pack. */
export function selectKeys(flags, packRows) {
  if (flags.keys.length) return flags.keys;
  const m = /^L([12]):([A-Z][a-z]{2})$/.exec(String(flags.month || ''));
  if (!m) throw new Error('give --keys A,B or --month L1:Feb');
  return packRows.filter((r) => String(r.level) === m[1] && r.month === m[2]).map((r) => r.key);
}

/**
 * Does the approved data.json of a story exist in the bucket? (S-2 follow-up 3.) Fails CLOSED: only wrangler's
 * "not found" answer means no; any other failure (network, auth) throws, so --apply never runs on a guess.
 */
export function r2DataExists(bucket, key) {
  try {
    execFileSync('npx', ['wrangler', 'r2', 'object', 'get', `${bucket}/${gamePackKey(key, 'data.json')}`, '--pipe', '--remote'], { stdio: ['ignore', 'ignore', 'pipe'] });
    return true;
  } catch (error) {
    const text = `${error?.stderr ?? ''} ${error?.message ?? ''}`;
    if (/does not exist|not found|10007/i.test(text)) return false;
    throw new Error(`could not check whether ${gamePackKey(key, 'data.json')} exists (${String(error?.message || error).split('\n')[0]}); not applying`);
  }
}

export async function main(argv, { log = console.log, repoRoot = DEFAULT_REPO_ROOT, run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' }), dataExists = r2DataExists, llmFor = null, env = process.env } = {}) {
  const flags = parseArgs(argv);
  if (flags.apply && !flags.upload) throw new Error('--apply requires --upload');
  if (flags.apply && !flags.bucket) throw new Error('--apply requires --bucket <name>');
  for (const need of ['pack', 'workspace', 'media', 'out']) if (!flags[need]) throw new Error(`--${need} is required`);
  if (isInsideRepo(flags.out, repoRoot)) throw new Error(`refusing to write inside the repo (${repoRoot}): packs hold book text and the repo is public`);
  const packRows = readJson(flags.pack);
  const keys = selectKeys(flags, packRows);
  for (const k of keys) if (!isOsadStoryKey(k)) throw new Error(`bad key ${k}`);
  const video = join(flags.workspace, '_build_video');

  let runCost = 0;
  const summary = [];
  const plans = [];
  for (const key of keys) {
    try {
      const orig = readJson(join(video, 'orig', `${key}.json`));
      const src = readJson(join(video, 'sources', `${key}.json`));
      const mp3 = mapWindowsPath(orig.mp3, flags.media);
      const image = mapWindowsPath(src.image, flags.media);
      const missing = [mp3, image].filter((m) => m.missing).map((m) => m.missing);
      if (missing.length) { log(`SKIP ${key}: file not found: ${missing.join(' | ')}`); summary.push({ key, skipped: 'missing file' }); continue; }

      const cdir = flags.content;
      const heardPath = cdir && join(cdir, 'words', `${key}.json`);
      const chunksPath = cdir && join(cdir, 'chunks', `${key}.txt`);
      const gamesPath = cdir && join(cdir, 'games', `${key}.json`);
      const heard = heardPath && existsSync(heardPath) ? readJson(heardPath) : null;
      const chunkLines = chunksPath && existsSync(chunksPath) ? parseChunksFile(readFileSync(chunksPath, 'utf8')) : null;
      const built = buildSentences(key, orig, { heard, chunkLines });
      const pack = {
        schema_version: 1, key, title: src.title, level: Number(src.level), month: src.month_full, num: Number(src.num),
        slow: SLOW, sentences: built.sentences, extra: null, status: 'draft', source: 'imported', drafted_at: new Date().toISOString(), checks: [],
      };
      let cost = 0;
      if (gamesPath && existsSync(gamesPath)) pack.extra = importExtra(readJson(gamesPath));
      else if (flags.noLlm) { log(`SKIP ${key}: no imported questions and --no-llm`); summary.push({ key, skipped: 'no questions' }); continue; }
      else {
        const estimate = estimateCostUsd(buildPrompt(pack));
        log(`${key}: estimated LLM cost USD ${estimate.toFixed(4)} (caps: ${COST_CAP_STORY_USD}/story, ${COST_CAP_RUN_USD}/run; model ${flags.model})`);
        if (estimate > COST_CAP_STORY_USD || runCost + estimate > COST_CAP_RUN_USD) { log(`SKIP ${key}: over the cost cap`); summary.push({ key, skipped: 'cost cap' }); continue; }
        const call = llmFor ? llmFor(flags.model) : openRouterCaller({ model: flags.model, apiKey: env.OPENROUTER_API_KEY || (() => { throw new Error('OPENROUTER_API_KEY is not set'); })() });
        const drafted = await draftQuestions(pack, call);
        cost = estimate * drafted.calls;
        runCost += cost;
        if (!drafted.extra) { log(`SKIP ${key}: questions failed validation: ${drafted.errors.map((e) => `${e.item} ${e.msg_vi}`).join('; ')}`); summary.push({ key, skipped: 'invalid questions' }); continue; }
        pack.extra = drafted.extra;
        pack.source = 'llm';
      }
      const result = validateGamePack(pack);
      pack.checks = checksOf(result);
      if (!result.ok) log(`NOTE ${key}: draft has ${result.errors.length} error(s) the admin must fix before approving`);

      const dir = join(flags.out, key);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'draft.json'), JSON.stringify(pack, null, 1));
      run('ffmpeg', ffmpegAudioArgs(mp3.path, built.t0, built.t1, join(dir, 'a100.mp3')));
      run('ffmpeg', ffmpegAudioArgs(mp3.path, built.t0, built.t1, join(dir, 'a85.mp3'), { slow: true }));
      run('ffmpeg', ffmpegPictureArgs(image.path, join(dir, 'pic.jpg')));
      summary.push({ key, sentences: pack.sentences.length, np: panelCount(pack.sentences), quiz: pack.extra.quiz.length, fix: pack.extra.fix.length, warnings: result.warnings.length, source: pack.source, cost });
      plans.push(...planPuts(key, flags.out));
    } catch (error) {
      log(`SKIP ${key}: ${error.message}`);
      summary.push({ key, skipped: error.message });
    }
  }
  for (const row of summary) log(row.skipped ? `  ${row.key}: skipped (${row.skipped})` : `  ${row.key}: ${row.sentences} sentences, NP ${row.np}, quiz ${row.quiz}, fix sets ${row.fix}, warnings ${row.warnings}, source ${row.source}, cost USD ${row.cost.toFixed(4)}`);
  if (!flags.upload) return { summary, plans: null };
  log(formatPuts(plans, { apply: flags.apply }));
  if (!flags.apply) { log('Dry run. Nothing was written to R2. Re-run with --apply --bucket <name> (Elon only, after Phương OK).'); return { summary, plans }; }
  // An approved pack (data.json) is Phương's work: --apply refuses to put a new draft over a story that has one,
  // unless --replace-approved says it is meant. data.json itself is never written by this tool.
  if (!flags.replaceApproved) {
    const approved = [...new Set(plans.map((p) => p.r2_key.split('/')[2]))].filter((key) => dataExists(flags.bucket, key));
    if (approved.length) {
      throw new Error(`refusing --apply: ${approved.join(', ')} already ${approved.length === 1 ? 'has' : 'have'} an approved data.json in the bucket. Re-run with --replace-approved only if replacing the draft and audio is intended.`);
    }
  }
  for (const item of plans) run('npx', wranglerArgs(flags.bucket, item));
  return { summary, plans };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(`error: ${error.message}`); process.exit(1); });
}
