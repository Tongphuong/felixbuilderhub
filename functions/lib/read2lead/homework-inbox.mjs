// R2L-HW-ALERT: every homework video still waiting for the teacher's mark, across all classes.
// Pure account-store reads (no network): imported by the transactional submit handler (to count) and
// by the admin inbox route (to list). Keep it free of any outbound call.
import { classKv, loadClassStore } from '../../api/admin/_classes.js';
import { findClassIdForCode, loadOsadCatalogue, loadOsadRecord, osadRecordKey, publicMark } from './osad-homework.mjs';

/** Reads one stored value as PLAIN TEXT and parses it here: a `get(..., {type:'json'})` that hits bad JSON marks the
 * whole account transaction as failed, so one damaged row would sink every answer. Resolves { ok, value }:
 * ok:false only when the text cannot be parsed. A store that THROWS still throws (a real failure, never an empty list). */
async function readParsed(kv, key) {
  const raw = await kv.get(key);
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: true, value: raw };
  try { return { ok: true, value: JSON.parse(raw) }; } catch { return { ok: false, value: null }; }
}

/** Walks every kid of every class once. A code listed in two classes is read for its FIRST class only
 * (the same rule as findClassIdForCode). `visit({ klass, code, record, kv })` runs for each kid whose homework row
 * can be read; a kid whose row is damaged is skipped and counted. Resolves the number skipped. */
async function eachKid(env, visit) {
  const store = await loadClassStore(env);
  const kv = classKv(env);
  const seen = new Set();
  let unreadable = 0;
  for (const klass of store.classes || []) {
    for (const raw of klass.student_codes || []) {
      const code = String(raw || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const row = await readParsed(kv, osadRecordKey(code));
      if (!row.ok) { unreadable++; continue; }
      await visit({ klass, code, record: await loadOsadRecord({ get: async () => row.value }, code), kv });
    }
  }
  return unreadable;
}

const isWaiting = (sub) => publicMark(sub?.mark) === null;
const kidName = (codeData) => String(codeData?.student_profile?.student_name || codeData?.progress?.student_name || '').trim();

/** Every unmarked submission, oldest first, plus how many kids were skipped for a damaged row:
 * { rows: [{ class_id, class_name, student_name, sub_id, title, mode, submitted_at }], unreadable }.
 * student_name falls back to the access code (admin screen only: never copy this field into a message). */
export async function inboxSnapshot(env, { catalogue } = {}) {
  const stories = catalogue === undefined ? await loadOsadCatalogue(env) : catalogue;
  const rows = [];
  const unreadable = await eachKid(env, async ({ klass, code, record, kv }) => {
    const waiting = record.submissions.filter(isWaiting);
    if (!waiting.length) return;
    const own = await readParsed(kv, code); // an unreadable kid record only costs the name
    const name = kidName(own.value) || code;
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
  return { rows, unreadable };
}

/** Same as inboxSnapshot, rows only. */
export async function listWaiting(env, options) {
  return (await inboxSnapshot(env, options)).rows;
}

/** How many videos wait (kids with a damaged row are skipped). Does not read the story catalogue. */
export async function countWaiting(env) {
  let total = 0;
  await eachKid(env, ({ record }) => { total += record.submissions.filter(isWaiting).length; });
  return total;
}

/** The teacher's details for a saved homework video (the `alert` phase), or null when they cannot be built.
 * No access code inside. Read-only. */
export async function buildSavedAlert(env, { code, codeRecord, submission }) {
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
      waiting,
    };
  } catch {
    return null;
  }
}
