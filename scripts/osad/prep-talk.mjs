#!/usr/bin/env node
// prep-talk.mjs: the "Tự nói" files for the live screen (R2L-LIVE-MAKE lane M, Lead-run, never in CI or production).
//
// Usage:
//   node scripts/osad/prep-talk.mjs --src <talk dir> --out <dir outside the repo> (--all | --keys K1,K2)
//     [--upload [--apply --bucket <name>]]
//
// Source dir: *.json files { "_about": "...", "<KEY>": { "metoo": [...], "whatif": [...], "seat": {...} }, ... }.
// Validation always runs first (parseTalk); any problem prints and exits non-zero.
// --upload PRINTS the R2 puts; --apply --bucket <name> runs them (`wrangler r2 object put ... --remote`).
//   Only talk.json is ever put.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { gamePackKey } from '../../functions/lib/read2lead/osad-games.mjs';
import { isOsadStoryKey } from '../../functions/lib/read2lead/osad-homework.mjs';
import { parseTalk, rowsToTalk } from '../../src/lib/osad-games/talk.mjs';

const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function parseArgs(argv) {
  const f = { src: null, out: null, keys: [], all: false, upload: false, apply: false, bucket: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--src') f.src = argv[++i];
    else if (a === '--out') f.out = argv[++i];
    else if (a === '--keys') f.keys = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--all') f.all = true;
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

/** Read every *.json in the source dir into a Map key -> entry ("_about" and other "_" keys skipped). */
export function loadSource(srcDir) {
  const stories = new Map();
  const problems = [];
  for (const file of readdirSync(srcDir).filter((n) => n.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(readFileSync(join(srcDir, file), 'utf8')); } catch (e) { problems.push(`${file}: not valid JSON`); continue; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { problems.push(`${file}: not an object`); continue; }
    for (const [key, entry] of Object.entries(data)) {
      if (key.startsWith('_')) continue;
      if (stories.has(key)) problems.push(`${key}: appears twice (${file})`);
      stories.set(key, entry);
    }
  }
  return { stories, problems };
}

export function validateStory(key, entry) {
  if (!isOsadStoryKey(key)) return { problem: `${key}: not a story key` };
  const json = rowsToTalk(entry);
  if (!json) return { problem: `${key}: must be { "metoo": [...], "whatif": [...], "seat": {...} }` };
  if (!parseTalk(json)) return { problem: `${key}: ${explain(json)}` };
  return { json };
}

/** A known-good entry: swapping one part into it tells which part parseTalk refused. */
const GOOD = {
  v: 1,
  metoo: [{ frame: 'I like ___.', example: 'I like cats.' }, { frame: 'I see ___.', example: 'I see cats.' }],
  whatif: ['What if cats could fly?', 'What if dogs could talk?'],
  seat: { who: 'the boy', qs: ['Are you happy?', 'Are you sad?', 'Are you here?'] },
};
const RULES = {
  metoo: '2 starters; frame 8-60 characters with 1 or 2 "___", ending . ! ?; example 4-60 characters filling each gap with 1-3 words',
  whatif: '2 strings of 10-70 characters, "What if ...?"',
  seat: 'who 1-30 characters, vi 0-40, qs 3 questions of 6-60 characters ending ?',
};

/** Plain-words reason why parseTalk refused a story. */
function explain(json) {
  const bad = Object.keys(RULES).filter((part) => !parseTalk({ ...GOOD, [part]: json[part] }));
  if (!bad.length) return 'does not pass the talk rules (v must be 1)';
  return bad.map((part) => `${part} (needs ${RULES[part]})`).join('; ');
}

export function planPuts(key, outDir) {
  const source = join(outDir, key, 'talk.json');
  return [{ r2_key: gamePackKey(key, 'talk.json'), source, bytes: statSync(source).size, content_type: 'application/json' }];
}

export const wranglerArgs = (bucket, item) => ['wrangler', 'r2', 'object', 'put', `${bucket}/${item.r2_key}`, '--file', item.source, '--content-type', item.content_type, '--remote'];

export async function main(argv, { log = console.log, repoRoot = DEFAULT_REPO_ROOT, run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' }) } = {}) {
  const f = parseArgs(argv);
  if (!f.src) throw new Error('--src <talk dir> is required');
  if (!f.out) throw new Error('--out <dir outside the repo> is required');
  if (!f.all && !f.keys.length) throw new Error('pass --all or --keys K1,K2');
  if (f.apply && !f.upload) throw new Error('--apply requires --upload');
  if (f.apply && !f.bucket) throw new Error('--apply requires --bucket <name>');
  if (isInsideRepo(f.out, repoRoot)) throw new Error('--out must be outside the repo (the story talk texts stay out of the public repo)');

  const { stories, problems } = loadSource(resolve(f.src));
  const keys = f.all ? [...stories.keys()].sort() : f.keys;
  const good = new Map();
  for (const key of keys) {
    if (!stories.has(key)) { problems.push(`${key}: not in the source dir`); continue; }
    const r = validateStory(key, stories.get(key));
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
    writeFileSync(join(f.out, key, 'talk.json'), `${JSON.stringify(json, null, 2)}\n`);
  }
  log(`Wrote ${good.size} talk.json file(s) to ${f.out}`);

  if (!f.upload) return { good, plans: null };
  const plans = [...good.keys()].flatMap((k) => planPuts(k, f.out));
  log(f.apply ? 'R2 UPLOAD (--apply)' : 'R2 UPLOAD PLAN (dry run: nothing is written)');
  for (const p of plans) log(`  wrangler r2 object put <bucket>/${p.r2_key} --file ${p.source} --content-type ${p.content_type} --remote  [${p.bytes} bytes]`);
  if (!f.apply) { log('Dry run. Nothing was written to R2. Re-run with --apply --bucket <name> (Elon only, after Phương OK).'); return { good, plans }; }
  for (const item of plans) run('npx', wranglerArgs(f.bucket, item));
  return { good, plans };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(`error: ${error.message}`); process.exit(1); });
}
