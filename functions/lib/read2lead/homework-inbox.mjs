// R2L-HW-ALERT: every homework video still waiting for the teacher's mark, across all classes.
// Pure account-store reads (no network): imported by the transactional submit handler (to count) and
// by the admin inbox route (to list). Keep it free of any outbound call.
import { classKv, loadClassStore } from '../../api/admin/_classes.js';
import { findClassIdForCode, loadOsadCatalogue, loadOsadRecord, publicMark } from './osad-homework.mjs';

/** Walks every kid of every class once. A code listed in two classes is read for its FIRST class only
 * (the same rule as findClassIdForCode). `visit({ klass, code, record })` runs for each kid. */
async function eachKid(env, visit) {
  const store = await loadClassStore(env);
  const kv = classKv(env);
  const seen = new Set();
  for (const klass of store.classes || []) {
    for (const raw of klass.student_codes || []) {
      const code = String(raw || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      await visit({ klass, code, record: await loadOsadRecord(kv, code), kv });
    }
  }
}

const isWaiting = (sub) => publicMark(sub?.mark) === null;
const kidName = (codeData) => String(codeData?.student_profile?.student_name || codeData?.progress?.student_name || '').trim();

/** Every unmarked submission, oldest first: { class_id, class_name, student_name, sub_id, title, mode, submitted_at }.
 * student_name falls back to the access code (admin screen only: never copy this field into a message). */
export async function listWaiting(env, { catalogue } = {}) {
  const stories = catalogue === undefined ? await loadOsadCatalogue(env) : catalogue;
  const rows = [];
  await eachKid(env, async ({ klass, code, record, kv }) => {
    const waiting = record.submissions.filter(isWaiting);
    if (!waiting.length) return;
    const name = kidName(await kv.get(code, { type: 'json' })) || code;
    for (const sub of waiting) {
      rows.push({
        class_id: klass.id,
        class_name: klass.name,
        student_name: name,
        sub_id: sub.id,
        title: stories?.stories?.get(sub.story_key)?.title || sub.story_key,
        mode: sub.mode,
        submitted_at: sub.submitted_at,
      });
    }
  });
  rows.sort((a, b) => String(a.submitted_at ?? '').localeCompare(String(b.submitted_at ?? '')) || String(a.sub_id).localeCompare(String(b.sub_id)));
  return rows;
}

/** How many videos wait. Does not read the story catalogue. */
export async function countWaiting(env) {
  let total = 0;
  await eachKid(env, ({ record }) => { total += record.submissions.filter(isWaiting).length; });
  return total;
}

/** The `alert` object for the finish answer of a saved homework video, or null when it cannot be built.
 * NEVER throws: a saved homework must not turn into an error because of this. No access code inside. */
export async function buildSavedAlert(env, { code, codeRecord, submission, replaced }) {
  try {
    const classId = await findClassIdForCode(env, code);
    if (!classId) return null;
    const klass = ((await loadClassStore(env)).classes || []).find((c) => c.id === classId);
    let title = submission.story_key;
    try { title = (await loadOsadCatalogue(env))?.stories?.get(submission.story_key)?.title || title; } catch { /* the story key stands in */ }
    let waiting = null;
    try { waiting = await countWaiting(env); } catch { waiting = null; }
    return {
      student_name: kidName(codeRecord) || 'Một bạn',
      class_id: classId,
      class_name: klass?.name || '',
      title,
      sub_id: submission.id,
      replaced: replaced === true,
      waiting,
    };
  } catch {
    return null;
  }
}
