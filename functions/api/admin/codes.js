// Admin endpoints for managing Read2Lead access codes.
// POST /api/admin/codes  → create a new code with metadata
// GET  /api/admin/codes  → list all codes (sorted by issued_at desc), with usage and class

import { isAccessCodeKey, loadProgressState } from '../_read2lead-v2-state.js';
import { generateUniqueCodeForName, buildCodeRecord, boolFromFormValue } from '../_code-factory.js';
import { normalizeCode } from './_classes.js';
import { classByCode, loadCodeActivity } from '../../lib/read2lead/code-records.mjs';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'KV binding missing' }, 500);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const parent_name = (body.parent_name || '').trim().slice(0, 100);
  if (!parent_name) return json({ ok: false, error: 'parent_name_required' }, 400);

  const parent_zalo = (body.parent_zalo || '').trim().slice(0, 30);
  const notes = (body.notes || '').trim().slice(0, 500);
  const student_name = (body.student_name || '').trim().slice(0, 50);
  const student_age = parseInt(body.student_age, 10);
  const child_gender = ['boy', 'girl'].includes(body.child_gender) ? body.child_gender : '';
  const uses = parseInt(body.uses, 10);
  const expiry_days = parseInt(body.expiry_days, 10);
  const is_test = boolFromFormValue(body.is_test);
  const is_shared = boolFromFormValue(body.is_shared);

  if (!Number.isFinite(uses) || uses < 1 || uses > 1000) {
    return json({ ok: false, error: 'uses_invalid', message: 'uses must be 1-1000' }, 400);
  }
  if (!Number.isFinite(expiry_days) || expiry_days < 1 || expiry_days > 3650) {
    return json({ ok: false, error: 'expiry_days_invalid', message: 'expiry_days must be 1-3650' }, 400);
  }
  if (!student_name) {
    return json({ ok: false, error: 'student_name_required', message: 'student_name is required' }, 400);
  }
  if (!Number.isFinite(student_age) || student_age < 5 || student_age > 14) {
    return json({ ok: false, error: 'student_age_invalid', message: 'student_age must be 5-14' }, 400);
  }
  if (!child_gender) {
    return json({ ok: false, error: 'child_gender_required', message: 'child_gender is required' }, 400);
  }

  const code = await generateUniqueCodeForName(env.READ2LEAD_CODES, student_name);
  const record = buildCodeRecord({
    parent_name,
    parent_zalo,
    notes,
    student_name,
    student_age,
    child_gender,
    uses_total: uses,
    expiry_days,
    is_test,
    is_shared,
  });
  await env.READ2LEAD_CODES.put(code, JSON.stringify(record));
  return json({ ok: true, code, record });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'KV binding missing' }, 500);

  const url = new URL(request.url);
  const cursor = url.searchParams.get('cursor') || undefined;

  const list = await env.READ2LEAD_CODES.list({ limit: 100, cursor });
  let classes;
  try {
    classes = await classByCode(env);
  } catch {
    classes = new Map(); // a damaged class store never fails the list; delete routes check the class again
  }
  const items = [];
  for (const key of list.keys) {
    if (!isAccessCodeKey(key.name)) continue;
    let value = null;
    try {
      value = await env.READ2LEAD_CODES.get(key.name, { type: 'json' });
    } catch {
      value = null;
    }
    const item = await enrichAdminCodeItem(env, key.name, value || {});
    const activity = await loadCodeActivity(env, key.name, value || {});
    items.push({
      ...item,
      last_active: activity.last_active,
      stories_done: activity.stories_done,
      active_days: activity.active_days,
      in_class: classes.get(normalizeCode(key.name))?.name || null,
    });
  }

  items.sort((a, b) => (b.issued_at || '').localeCompare(a.issued_at || ''));

  return json({
    ok: true,
    items,
    cursor: list.list_complete ? null : list.cursor,
    list_complete: list.list_complete,
  });
}

async function enrichAdminCodeItem(env, code, record) {
  const profile = record.student_profile || {};
  const progress = record.progress || {};
  let v2State = null;
  try {
    v2State = await loadProgressState(env, code, record);
  } catch {
    v2State = null;
  }
  const studentName = (
    profile.student_name
    || progress.student_name
    || v2State?.student_name
    || ''
  ).trim();
  const studentAge = profile.age ?? progress.age ?? null;
  const currentLevel = (
    v2State?.current_level
    || progress.current_level
    || profile.level
    || ''
  );
  return {
    code,
    ...record,
    student_profile: {
      ...profile,
      student_name: studentName || profile.student_name || '',
      age: studentAge ?? profile.age ?? null,
      level: currentLevel || profile.level || '',
    },
    progress: {
      ...progress,
      student_name: studentName || progress.student_name || '',
      age: studentAge ?? progress.age ?? null,
      current_level: currentLevel || progress.current_level || 'L1',
    },
  };
}
