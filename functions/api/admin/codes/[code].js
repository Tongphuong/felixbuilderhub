import { isStoryPack } from '../../../lib/read2lead/story-catalogue.mjs';
import { CodeFilesError, filesFailed, isProtectedCode, classByCode, deleteCodeRecords, scanCodeKeys } from '../../../lib/read2lead/code-records.mjs';
import { isAccessCodeKey } from '../../_read2lead-v2-state.js';
import { normalizeCode } from '../_classes.js';
// Per-code admin endpoints.
// PATCH  /api/admin/codes/:code  → update parent info / uses / expiry / notes
// DELETE /api/admin/codes/:code  → delete the code and every record of that child (refused while in a class)

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const EDITABLE_STRING_FIELDS = ['parent_name', 'parent_zalo', 'notes', 'expires_at'];
const EDITABLE_BOOLEAN_FIELDS = ['is_test', 'is_shared'];

function boolFromBodyValue(value) {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

export async function onRequestPatch(context) {
  const { request, env, params } = context;
  const code = params.code;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'KV binding missing' }, 500);

  const existing = await env.READ2LEAD_CODES.get(code, { type: 'json' });
  if (!existing) return json({ ok: false, error: 'not_found' }, 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const updated = { ...existing };

  for (const field of EDITABLE_STRING_FIELDS) {
    if (typeof body[field] === 'string') {
      updated[field] = body[field].trim().slice(0, 500);
    }
  }

  for (const field of EDITABLE_BOOLEAN_FIELDS) {
    if (body[field] !== undefined) {
      updated[field] = boolFromBodyValue(body[field]);
    }
  }

  if (body.uses_remaining !== undefined) {
    const n = parseInt(body.uses_remaining, 10);
    if (Number.isFinite(n) && n >= 0 && n <= 10000) {
      updated.uses_remaining = n;
    } else {
      return json({ ok: false, error: 'uses_remaining_invalid' }, 400);
    }
  }

  if (body.uses_total !== undefined) {
    const n = parseInt(body.uses_total, 10);
    if (Number.isFinite(n) && n >= 0 && n <= 10000) {
      updated.uses_total = n;
    } else {
      return json({ ok: false, error: 'uses_total_invalid' }, 400);
    }
  }

  // Adult QA may select a revised story without losing its previous session.
  // Existing pack lookup already resolves story_pack_history by pack_id.
  if (body.archive_current_story === true) {
    const previousPack = updated.progress?.current_pack;
    if (existing.is_test !== true || body.clear_current_pack === true ||
        !isStoryPack(previousPack) || !previousPack.pack_id) {
      return json({ ok: false, error: 'test_story_archive_refused' }, 409);
    }
    const history = { ...(updated.story_pack_history || {}) };
    if (history[previousPack.pack_id] && JSON.stringify(history[previousPack.pack_id]) !== JSON.stringify(previousPack)) {
      return json({ ok: false, error: 'story_archive_conflict' }, 409);
    }
    history[previousPack.pack_id] = previousPack;
    updated.story_pack_history = history;
    updated.progress = { ...updated.progress, current_pack: null };
  }

  if (body.clear_current_pack === true) {
    const previousPack = updated.progress?.current_pack || null;
    updated.progress = {
      ...(updated.progress || {}),
      current_pack: null,
    };
    if (previousPack?.task_id || previousPack?.generation_task_id) {
      const taskId = previousPack.task_id || previousPack.generation_task_id;
      try {
        await env.READ2LEAD_CODES.delete(`task:${taskId}`);
      } catch {
        // Non-fatal.
      }
    }
  }

  if (body.student_profile && typeof body.student_profile === 'object') {
    const existingProfile = updated.student_profile || {};
    const profile = { ...existingProfile };
    if (typeof body.student_profile.student_name === 'string') {
      profile.student_name = body.student_profile.student_name.trim().slice(0, 50);
    }
    if (body.student_profile.age !== undefined) {
      const age = parseInt(body.student_profile.age, 10);
      if (!Number.isFinite(age) || age < 5 || age > 14) return json({ ok: false, error: 'student_age_invalid' }, 400);
      profile.age = age;
    }
    if (body.student_profile.child_gender !== undefined) {
      if (!['boy', 'girl'].includes(body.student_profile.child_gender)) return json({ ok: false, error: 'child_gender_invalid' }, 400);
      profile.child_gender = body.student_profile.child_gender;
    }
    updated.student_profile = profile;
    updated.progress = {
      ...(updated.progress || {}),
      student_name: profile.student_name || updated.progress?.student_name || '',
      age: profile.age || updated.progress?.age || null,
      child_gender: profile.child_gender || updated.progress?.child_gender || '',
      current_level: updated.progress?.current_level || 'L1',
      rank_title: updated.progress?.rank_title || 'Đồng',
      rank_asset_url: updated.progress?.rank_asset_url || '/assets/r2l/ranks/rank-l1-bronze.svg',
      packs_created: updated.progress?.packs_created || 0,
      current_pack: updated.progress?.current_pack || null,
      review_history: Array.isArray(updated.progress?.review_history) ? updated.progress.review_history : [],
    };
  }

  await env.READ2LEAD_CODES.put(code, JSON.stringify(updated));
  return json({ ok: true, code, record: updated });
}

export async function onRequestDelete(context) {
  const { env, params } = context;
  const code = params.code;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'KV binding missing' }, 500);
  const notFound = () => json({ ok: false, error: 'not_found', message: 'Không tìm thấy mã này.' }, 404);
  if (!isAccessCodeKey(code)) return notFound(); // never let this route reach a system key

  try {
    const raw = await env.READ2LEAD_CODES.get(code);
    if (raw === null) return notFound();
    if (isProtectedCode(env, code)) {
      return json({ ok: false, error: 'code_protected', message: 'Mã này là mã quản trị, không xóa được.' }, 409);
    }
    const klass = (await classByCode(env)).get(normalizeCode(code));
    if (klass) {
      return json({ ok: false, error: 'code_in_class', class_id: klass.id, class_name: klass.name,
        message: `Mã này đang ở lớp ${klass.name}. Hãy xóa khỏi lớp trước.` }, 409);
    }
    let record = null;
    try {
      record = JSON.parse(raw);
    } catch {
      record = null; // a damaged record can still be deleted
    }
    const counts = await deleteCodeRecords(env, code, record, await scanCodeKeys(env.READ2LEAD_CODES, [code]));
    return json({ ok: true, code, ...counts });
  } catch (error) {
    if (error instanceof CodeFilesError) return json(filesFailed(error.partial), 502);
    return json({ ok: false, error: 'server_error', message: 'Chưa xóa được. Thử lại nhé.' }, 500);
  }
}
