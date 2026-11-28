#!/usr/bin/env node
// build-osad-catalogue.mjs — One Story a Day catalogue builder (R2L-XMAS-OSAD).
//
// Reads the story pack (a path ARGUMENT; the real file lives OUTSIDE this
// public repo, e.g. ~/work/onestory-data/pack/stories_L1_L2.json) and writes
// a private catalogue JSON:
//   { schema_version: 1, generated_at, stories: [{key, level, month, num,
//     title, text, beats, video_key}] }
// The catalogue and the videos belong in PRIVATE R2 (R2L_MEDIA), never in git.
//
// Usage:
//   node scripts/osad/build-osad-catalogue.mjs <stories.json> <out-catalogue.json>
//        [--upload --keys L1_Apr_01,L1_Apr_02 --videos-dir <dir> [--apply --bucket <name>]]
//
// Without --upload: only writes the catalogue file (a local path you choose).
// With --upload: PRINTS the exact R2 objects it would write and writes
//   NOTHING to R2. Only --apply (plus --bucket) performs the uploads, through
//   `wrangler r2 object put --remote`. Production R2 writes are Elon-only after
//   Phương's OK (AGENTS.md rule 32): workers never pass --apply.
// The catalogue is ALWAYS the full set (re-uploading a subset would erase
// stories); --keys only chooses which story VIDEOS are in the plan.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const KEY_PATTERN = /^L[12]_[A-Z][a-z]{2}_\d{2}$/;
export const CATALOGUE_R2_KEY = 'osad/catalogue/stories.json';
export const storyVideoR2Key = (key) => `osad/stories/${key}.mp4`;

/** Pure: raw pack array -> catalogue object. Throws on a malformed row (never skips silently). */
export function buildCatalogue(rawStories, { now = () => new Date() } = {}) {
  if (!Array.isArray(rawStories)) throw new Error('stories file must be a JSON array');
  const seen = new Set();
  const stories = rawStories.map((row, i) => {
    if (!row || typeof row !== 'object') throw new Error(`row ${i}: not an object`);
    if (!KEY_PATTERN.test(String(row.key || ''))) throw new Error(`row ${i}: bad key "${row.key}"`);
    if (seen.has(row.key)) throw new Error(`row ${i}: duplicate key ${row.key}`);
    seen.add(row.key);
    if (!String(row.title || '').trim()) throw new Error(`row ${i} (${row.key}): empty title`);
    if (!String(row.text || '').trim()) throw new Error(`row ${i} (${row.key}): empty text`);
    return {
      key: row.key,
      level: Number(row.level),
      month: String(row.month),
      num: Number(row.num),
      title: String(row.title).trim(),
      text: String(row.text),
      beats: Array.isArray(row.beats) ? row.beats.map(String) : [],
      video_key: storyVideoR2Key(row.key),
      // The source file name is kept only so the upload plan can find the video; it is not served.
      video_file: row.video_file ? String(row.video_file) : null,
    };
  });
  return { schema_version: 1, generated_at: now().toISOString(), stories };
}

/** The catalogue object as stored in R2: drops the local-only video_file. */
export function publishableCatalogue(catalogue) {
  return {
    schema_version: catalogue.schema_version,
    generated_at: catalogue.generated_at,
    stories: catalogue.stories.map(({ video_file: _local, ...rest }) => rest),
  };
}

/**
 * Pure: the R2 objects an upload would write.
 * [{r2_key, source, bytes|null, content_type, status:'ok'|'missing_video'|'unknown_key'}]
 */
export function planUpload(catalogue, { catalogueFile, keys = [], videosDir, statSize = (p) => (existsSync(p) ? statSync(p).size : null) }) {
  const plan = [{ r2_key: CATALOGUE_R2_KEY, source: catalogueFile, bytes: statSize(catalogueFile), content_type: 'application/json', status: 'ok' }];
  const byKey = new Map(catalogue.stories.map((s) => [s.key, s]));
  for (const key of keys) {
    const story = byKey.get(key);
    if (!story) { plan.push({ r2_key: storyVideoR2Key(key), source: null, bytes: null, content_type: 'video/mp4', status: 'unknown_key' }); continue; }
    const source = story.video_file && videosDir ? join(videosDir, story.video_file) : null;
    const bytes = source ? statSize(source) : null;
    plan.push({ r2_key: story.video_key, source, bytes, content_type: 'video/mp4', status: bytes == null ? 'missing_video' : 'ok' });
  }
  return plan;
}

export function formatPlan(plan, { apply }) {
  const lines = [apply ? 'R2 UPLOAD (--apply)' : 'R2 UPLOAD PLAN (dry run: nothing is written)'];
  for (const item of plan) {
    const size = item.bytes == null ? '-' : `${(item.bytes / 1048576).toFixed(1)} MB`;
    lines.push(`  ${item.status === 'ok' ? 'PUT ' : item.status.toUpperCase()}  ${item.r2_key}  <-  ${item.source ?? '(no source)'}  [${size}]`);
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const positional = [];
  const flags = { upload: false, apply: false, keys: [], videosDir: null, bucket: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--upload') flags.upload = true;
    else if (a === '--apply') flags.apply = true;
    else if (a === '--keys') flags.keys = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--videos-dir') flags.videosDir = argv[++i];
    else if (a === '--bucket') flags.bucket = argv[++i];
    else if (a.startsWith('--')) throw new Error(`unknown flag ${a}`);
    else positional.push(a);
  }
  return { positional, flags };
}

const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The catalogue holds full story text and the repo is PUBLIC: never write it under the repo root. */
export function isInsideRepo(outputPath, repoRoot = DEFAULT_REPO_ROOT) {
  const rel = relative(resolve(repoRoot), resolve(outputPath));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export async function main(argv, { log = console.log, repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const { positional, flags } = parseArgs(argv);
  if (positional.length !== 2) throw new Error('usage: build-osad-catalogue.mjs <stories.json> <out-catalogue.json> [--upload --keys a,b --videos-dir DIR [--apply --bucket NAME]]');
  if (flags.apply && !flags.upload) throw new Error('--apply requires --upload');
  const [inputPath, outputPath] = positional;
  if (isInsideRepo(outputPath, repoRoot)) {
    throw new Error(`refusing to write the catalogue inside the repo (${repoRoot}): it holds full story text and the repo is public. Choose an output path outside it.`);
  }
  const catalogue = buildCatalogue(JSON.parse(readFileSync(inputPath, 'utf8')));
  writeFileSync(outputPath, JSON.stringify(publishableCatalogue(catalogue)));
  log(`catalogue: ${catalogue.stories.length} stories -> ${outputPath}`);
  if (!flags.upload) return { catalogue, plan: null };

  const plan = planUpload(catalogue, { catalogueFile: outputPath, keys: flags.keys, videosDir: flags.videosDir });
  log(formatPlan(plan, { apply: flags.apply }));
  if (!flags.apply) { log('Dry run. Nothing was written. Re-run with --apply --bucket <name> (Elon only, after Phương OK).'); return { catalogue, plan }; }

  if (!flags.bucket) throw new Error('--apply requires --bucket <name>');
  const bad = plan.filter((p) => p.status !== 'ok');
  if (bad.length) throw new Error(`refusing to apply: ${bad.length} item(s) not ready (${bad.map((b) => `${b.r2_key}:${b.status}`).join(', ')})`);
  for (const item of plan) {
    execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${flags.bucket}/${item.r2_key}`, '--file', item.source, '--content-type', item.content_type, '--remote'], { stdio: 'inherit' });
  }
  return { catalogue, plan };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => { console.error(`error: ${err.message}`); process.exit(1); });
}
