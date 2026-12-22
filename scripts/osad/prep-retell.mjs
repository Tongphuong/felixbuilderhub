#!/usr/bin/env node
// prep-retell.mjs: example retells for the film screen (R2L-RETELL-LADDER, Lead-run, never in CI or production).
//
// Usage:
//   node scripts/osad/prep-retell.mjs --src <retell dir> --out <dir outside the repo> (--all | --keys K1,K2)
//     [--np <n>] [--voice [--replace]] [--upload [--apply --bucket <name>]]
//
// Validation always runs first (parseRetell); any problem prints and exits non-zero.
// --voice makes r{i}.mp3 with Workers AI aura-2-en over the Cloudflare REST API (env CLOUDFLARE_ACCOUNT_ID,
//   CLOUDFLARE_API_TOKEN). It prints the character count and cost estimate first and refuses above USD 5.
// --upload PRINTS the R2 puts; --apply --bucket <name> runs them (`wrangler r2 object put ... --remote`).
//   Only retell.json and r*.mp3 are ever put: never data.json / draft.json.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { gamePackKey } from '../../functions/lib/read2lead/osad-games.mjs';
import { isOsadStoryKey } from '../../functions/lib/read2lead/osad-homework.mjs';
import { audioName, keyRanges, parseRetell, startersFor } from '../../src/lib/osad-games/retell.mjs';

export const VOICE_MODEL = '@cf/deepgram/aura-2-en';
export const VOICE_SPEAKER = 'luna'; // same voice as Minny (functions/api/_minny-tts.js)
export const USD_PER_1K_CHARS = 0.03;
export const COST_CAP_USD = 5;
const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function parseArgs(argv) {
  const f = { src: null, out: null, keys: [], all: false, np: 5, voice: false, replace: false, upload: false, apply: false, bucket: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--src') f.src = argv[++i];
    else if (a === '--out') f.out = argv[++i];
    else if (a === '--keys') f.keys = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--all') f.all = true;
    else if (a === '--np') f.np = Number(argv[++i]);
    else if (a === '--voice') f.voice = true;
    else if (a === '--replace') f.replace = true;
    else if (a === '--upload') f.upload = true;
    else if (a === '--apply') f.apply = true;
    else if (a === '--bucket') f.bucket = argv[++i];
    else throw new Error(`unknown argument: ${a}`);
  }
  return f;
}

export function isInsideRepo(path, repoRoot = DEFAULT_REPO_ROOT) {
  const rel = relative(resolve(repoRoot), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** Read every *.json in the source dir into a Map key -> rows ("_about" and other non-story keys skipped). */
export function loadSource(srcDir) {
  const stories = new Map();
  const problems = [];
  for (const file of readdirSync(srcDir).filter((n) => n.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(readFileSync(join(srcDir, file), 'utf8')); } catch (e) { problems.push(`${file}: not valid JSON`); continue; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { problems.push(`${file}: not an object`); continue; }
    for (const [key, rows] of Object.entries(data)) {
      if (key.startsWith('_')) continue;
      if (stories.has(key)) problems.push(`${key}: appears twice (${file})`);
      stories.set(key, rows);
    }
  }
  return { stories, problems };
}

/** Source rows [[say, keys], ...] -> the retell.json object, or null when the shape is wrong. */
export function toRetellJson(key, rows) {
  if (!Array.isArray(rows)) return null;
  const lines = [];
  for (const r of rows) {
    if (!Array.isArray(r) || typeof r[0] !== 'string' || !Array.isArray(r[1])) return null;
    lines.push({ say: r[0], keys: r[1] });
  }
  return { v: 1, key, lines };
}

export function validateStory(key, rows, np) {
  if (!isOsadStoryKey(key)) return { problem: `${key}: not a story key` };
  const json = toRetellJson(key, rows);
  if (!json) return { problem: `${key}: rows must be [[say, [keys]], ...]` };
  if (json.lines.length !== np) return { problem: `${key}: ${json.lines.length} lines, expected ${np} (use --np to change)` };
  if (!parseRetell(json, np)) return { problem: `${key}: ${explain(json, np)}` };
  return { json };
}

/** Plain-words reason why parseRetell refused a story (same rules, one line at a time). */
function explain(json, np) {
  const starters = startersFor(np);
  for (let i = 0; i < json.lines.length; i++) {
    const { say, keys } = json.lines[i];
    const at = `line ${i + 1}`;
    if (!say.trim() || say.length > 160) return `${at}: sentence must be 1-160 characters`;
    if (!say.startsWith(`${starters[i]},`)) return `${at}: must start with "${starters[i]},"`;
    if (keys.length < 1 || keys.length > 3) return `${at}: needs 1-3 key words (has ${keys.length})`;
    for (const k of keys) {
      if (typeof k !== 'string' || !k.trim() || k.length > 30) return `${at}: key ${JSON.stringify(k)} must be 1-30 characters`;
      if (!keyRanges(say, [k]).some((seg) => seg.key)) return `${at}: key "${k}" is not a whole word of the sentence`;
    }
  }
  return 'does not pass the retell rules';
}

export const charCount = (jsons) => jsons.reduce((n, j) => n + j.lines.reduce((m, l) => m + l.say.length, 0), 0);
export const estimateUsd = (chars) => (chars / 1000) * USD_PER_1K_CHARS;

export async function synthesize(text, { env = process.env, fetchFn = fetch } = {}) {
  const acct = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!acct || !token) throw new Error('--voice needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the environment');
  const res = await fetchFn(`https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/${VOICE_MODEL}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text, speaker: VOICE_SPEAKER, encoding: 'mp3' }),
  });
  if (!res.ok) throw new Error(`voice request failed (${res.status})`);
  let buf = Buffer.from(await res.arrayBuffer());
  if ((res.headers.get('content-type') || '').includes('json')) {
    const b64 = JSON.parse(buf.toString('utf8'))?.result?.audio;
    buf = b64 ? Buffer.from(b64, 'base64') : Buffer.alloc(0);
  }
  if (!buf.length) throw new Error('voice request returned no audio');
  return buf;
}

export function planPuts(key, outDir) {
  const names = ['retell.json'];
  for (let i = 0; i < 12; i++) if (existsSync(join(outDir, key, audioName(i)))) names.push(audioName(i));
  return names.filter((n) => existsSync(join(outDir, key, n))).map((name) => {
    const source = join(outDir, key, name);
    return { r2_key: gamePackKey(key, name), source, bytes: statSync(source).size, content_type: name.endsWith('.json') ? 'application/json' : 'audio/mpeg' };
  });
}

export const wranglerArgs = (bucket, item) => ['wrangler', 'r2', 'object', 'put', `${bucket}/${item.r2_key}`, '--file', item.source, '--content-type', item.content_type, '--remote'];

export async function main(argv, { log = console.log, repoRoot = DEFAULT_REPO_ROOT, env = process.env, fetchFn = fetch, run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' }) } = {}) {
  const f = parseArgs(argv);
  if (!f.src) throw new Error('--src <retell dir> is required');
  if (!f.out) throw new Error('--out <dir outside the repo> is required');
  if (!f.all && !f.keys.length) throw new Error('pass --all or --keys K1,K2');
  if (!Number.isInteger(f.np) || f.np < 1) throw new Error('--np must be a whole number, 1 or more');
  if (f.apply && !f.upload) throw new Error('--apply requires --upload');
  if (f.apply && !f.bucket) throw new Error('--apply requires --bucket <name>');
  if (isInsideRepo(f.out, repoRoot)) throw new Error('--out must be outside the repo (the retell texts and voices stay out of the public repo)');

  const { stories, problems } = loadSource(resolve(f.src));
  const keys = f.all ? [...stories.keys()].sort() : f.keys;
  const good = new Map();
  for (const key of keys) {
    if (!stories.has(key)) { problems.push(`${key}: not in the source dir`); continue; }
    const r = validateStory(key, stories.get(key), f.np);
    if (r.problem) problems.push(r.problem); else good.set(key, r.json);
  }
  log(`Checked ${keys.length} stories: ${good.size} fine, ${problems.length} problem${problems.length === 1 ? '' : 's'}.`);
  if (problems.length) {
    for (const p of problems) log(`  PROBLEM  ${p}`);
    const err = new Error(`${problems.length} problem(s); nothing written`);
    err.problems = problems;
    throw err;
  }

  for (const [key, json] of good) {
    mkdirSync(join(f.out, key), { recursive: true });
    writeFileSync(join(f.out, key, 'retell.json'), `${JSON.stringify(json)}\n`);
  }
  log(`Wrote ${good.size} retell.json file(s) to ${f.out}`);

  if (f.voice) {
    const todo = [];
    for (const [key, json] of good) json.lines.forEach((l, i) => {
      if (f.replace || !existsSync(join(f.out, key, audioName(i)))) todo.push({ key, i, say: l.say });
    });
    const chars = todo.reduce((n, t) => n + t.say.length, 0);
    const usd = estimateUsd(chars);
    log(`Voice: ${todo.length} clips, ${chars} characters, about USD ${usd.toFixed(2)} (USD ${USD_PER_1K_CHARS.toFixed(3)} per 1,000 characters).`);
    if (usd > COST_CAP_USD) throw new Error(`refusing: estimate USD ${usd.toFixed(2)} is above the USD ${COST_CAP_USD} cap`);
    for (const t of todo) {
      writeFileSync(join(f.out, t.key, audioName(t.i)), await synthesize(t.say, { env, fetchFn }));
      log(`  voice  ${t.key}/${audioName(t.i)}`);
    }
  }

  if (!f.upload) return { good, plans: null };
  const plans = [...good.keys()].flatMap((k) => planPuts(k, f.out));
  log(f.apply ? 'R2 UPLOAD (--apply)' : 'R2 UPLOAD PLAN (dry run: nothing is written)');
  for (const p of plans) log(`  PUT  ${p.r2_key}  <-  ${p.source}  [${p.content_type}, ${p.bytes} bytes]`);
  if (!f.apply) { log('Dry run. Nothing was written to R2. Re-run with --apply --bucket <name> (Elon only, after Phương OK).'); return { good, plans }; }
  for (const item of plans) run('npx', wranglerArgs(f.bucket, item));
  return { good, plans };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(`error: ${error.message}`); process.exit(1); });
}
