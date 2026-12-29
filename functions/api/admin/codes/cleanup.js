// POST /api/admin/codes/cleanup
//   {dry_run:true}              -> which codes could go, by group. Deletes nothing.
//   {dry_run:false, codes:[…]}  -> full delete of those codes; each one is checked against the rule again first.

import { isAccessCodeKey } from '../../_read2lead-v2-state.js';
import { json, normalizeCode } from '../_classes.js';
import { CodeFilesError, filesFailed, isProtectedCode, classByCode, cleanupCandidate, deleteCodeRecords, scanCodeKeys } from '../../../lib/read2lead/code-records.mjs';

const MAX_CODES = 200;
const BAD_CODES = { ok: false, error: 'codes_invalid', message: 'Danh sách mã không hợp lệ (tối đa 200 mã mỗi lần).' };

/** The code record, or null when there is none (or it is damaged). */
async function readRecord(kv, code) {
  try {
    return await kv.get(code, { type: 'json' });
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

async function dryRun(env) {
  const kv = env.READ2LEAD_CODES;
  const classes = await classByCode(env);
  const groups = { test: [], expired: [], dormant: [] };
  let cursor;
  do {
    const page = await kv.list({ cursor });
    for (const { name } of page.keys) {
      if (!isAccessCodeKey(name)) continue;
      const found = await cleanupCandidate(env, name, await readRecord(kv, name), classes);
      if (found) groups[found.group].push(found.item);
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  for (const items of Object.values(groups)) items.sort((a, b) => (b.issued_at || '').localeCompare(a.issued_at || ''));
  return json({ ok: true, groups });
}

async function remove(env, codes) {
  const kv = env.READ2LEAD_CODES;
  const classes = await classByCode(env);
  const scanned = await scanCodeKeys(kv, codes);
  const deleted = [];
  const skipped = [];
  let filesRemoved = 0;
  for (const code of codes) {
    const record = isAccessCodeKey(code) ? await readRecord(kv, code) : null;
    if (!record) skipped.push({ code, reason: 'not_found' });
    else if (isProtectedCode(env, code)) skipped.push({ code, reason: 'protected' });
    else if (classes.has(normalizeCode(code))) skipped.push({ code, reason: 'in_class' });
    else if (!await cleanupCandidate(env, code, record, classes)) skipped.push({ code, reason: 'no_longer_matches' });
    else {
      try {
        filesRemoved += (await deleteCodeRecords(env, code, record, scanned)).files_removed;
      } catch (error) {
        if (error instanceof CodeFilesError && filesRemoved > 0) error.partial = true; // earlier codes' videos are gone
        throw error;
      }
      deleted.push(code);
    }
  }
  return json({ ok: true, deleted, skipped, files_removed: filesRemoved });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'KV binding missing' }, 500);

  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'invalid_json', message: 'Dữ liệu gửi lên không hợp lệ.' }, 400);

  // Only an explicit `dry_run:false` may delete.
  const { dry_run: dry, codes } = body;
  if (dry !== true) {
    const valid = dry === false && Array.isArray(codes) && codes.length >= 1 && codes.length <= MAX_CODES
      && codes.every((code) => typeof code === 'string' && code.trim());
    if (!valid) return json(BAD_CODES, 400);
  }

  try {
    return dry === true ? await dryRun(env) : await remove(env, [...new Set(codes.map((code) => code.trim()))]);
  } catch (error) {
    // 5xx: the account host then commits none of this request's record deletes, so it can simply be run again.
    if (error instanceof CodeFilesError) return json(filesFailed(error.partial), 502);
    return json({ ok: false, error: 'server_error', message: 'Chưa dọn được. Thử lại nhé.' }, 500);
  }
}
