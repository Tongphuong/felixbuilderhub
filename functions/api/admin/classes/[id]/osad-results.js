// How one kid did in the games of a story, for the teacher (R2L-GAME-RESULTS, spec 2.2).
//
//   GET /api/admin/classes/{id}/osad-results?code=<CODE>&task=<task_id>
//     -> { ok, student_name, stories:[one] }                       (the marking screen: any week, also an owed video)
//   GET /api/admin/classes/{id}/osad-results?code=<CODE>&week=YYYY-MM-DD
//     -> { ok, student_name, week_start, due_date, stories:[...] } (the board: the kid's stories of that week, board order)
//   story = see storyResults() in lib/read2lead/game-results.mjs
//
// 404 (error_vi) when the kid is not in the class or the task was not given to that kid; 400 (error_vi) for bad input.
// A damaged kid row or assignment row is read as plain text and answers 200 { ok:true, unreadable:true, stories:[] };
// a damaged or missing game pack only empties `missed`. The answer never holds the access code or a video key, and an
// error never carries an internal message. Basic-Auth is enforced for /api/admin/* by functions/_middleware.js. Read-only.
import { classKv, findClass, json, loadClassStore } from '../../_classes.js';
import {
  isDateString,
  kidAssignments,
  listGamePackFiles,
  loadOsadAssignments,
  loadOsadCatalogue,
  loadOsadRecord,
  loadWakeStories,
  osadAssignKey,
  osadRecordKey,
  storyViewFor,
  weekDueDate,
  weekStartOf,
} from '../../../../lib/read2lead/osad-homework.mjs';
import { gamePackKey, validateGamePack } from '../../../../lib/read2lead/osad-games.mjs';
import { readParsed } from '../../../../lib/read2lead/homework-inbox.mjs';
import { storyResults } from '../../../../lib/read2lead/game-results.mjs';

const CODE_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
const TASK_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const bad = (error_vi) => json({ ok: false, error: 'validation_failed', error_vi }, 400);
const notFound = (error, error_vi) => json({ ok: false, error, error_vi }, 404);

/** The approved data.json of a story, or null when it is missing, damaged or not valid. (Same rule as osad-board.js.) */
async function approvedData(env, storyKey) {
  try {
    const object = await env.R2L_MEDIA.get(gamePackKey(storyKey, 'data.json'));
    if (!object) return null;
    const pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
    return validateGamePack(pack).ok ? pack : null;
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  try {
    const query = new URL(request.url).searchParams;
    const code = String(query.get('code') ?? '').trim().toUpperCase();
    const task = query.get('task');
    const week = query.get('week');
    if (!CODE_PATTERN.test(code)) return bad('Mã học sinh không hợp lệ.');
    if ((task === null) === (week === null)) return bad('Cần chọn một bài hoặc một tuần.');
    if (task !== null && !TASK_PATTERN.test(task)) return bad('Bài không hợp lệ.');
    if (week !== null && !isDateString(week)) return bad('Tuần không hợp lệ.');

    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return notFound('class_not_found', 'Không tìm thấy lớp.');
    if (!klass.student_codes.includes(code)) return notFound('student_not_found', 'Không tìm thấy bạn này trong lớp.');
    const kv = classKv(env);

    // Plain-text reads: a damaged row must not become an account-layer storage error (503 loop).
    const row = await readParsed(kv, osadRecordKey(code));
    const history = await readParsed(kv, osadAssignKey(klass.id));
    if (!row.ok || !history.ok) return json({ ok: true, unreadable: true, stories: [] });
    const record = await loadOsadRecord({ get: async () => row.value }, code);
    const assignments = await loadOsadAssignments({ get: async () => history.value }, klass.id);
    const own = await readParsed(kv, code); // a damaged name row only costs the name
    const profile = own.ok && own.value && typeof own.value === 'object' ? own.value : {};
    const student_name = String(profile.student_profile?.student_name || profile.progress?.student_name || '').trim();

    const mine = kidAssignments(assignments, code);
    const weekStart = task !== null ? null : weekStartOf(week);
    const entries = task !== null ? mine.filter((a) => a.task_id === task) : mine.filter((a) => a.week_start === weekStart);
    if (task !== null && !entries.length) return notFound('task_not_found', 'Bài này chưa được giao cho bạn này.');

    const catalogue = await loadOsadCatalogue(env);
    const wake = await loadWakeStories(env, klass.id);
    const stories = [];
    for (const entry of entries) {
      let files = new Set();
      try { files = await listGamePackFiles(env, entry.story_key); } catch { files = new Set(); }
      const ready = files.has('data.json');
      const pack = ready ? await approvedData(env, entry.story_key) : null;
      const title = catalogue?.stories?.get(entry.story_key)?.title || entry.story_key;
      const view = storyViewFor({ entry, record, submissions: record.submissions, catalogue, today: entry.week_start, wake });
      stories.push(storyResults({ record, entry: { ...entry, title }, weekStart: entry.week_start, wakeOn: wake.has(entry.story_key), pack, gameReady: ready, video: view.video }));
    }
    if (task !== null) return json({ ok: true, student_name, stories });
    return json({ ok: true, student_name, week_start: weekStart, due_date: weekDueDate(weekStart), stories });
  } catch {
    return json({ ok: false, error: 'server_error', error_vi: 'Có lỗi hệ thống. Thử lại nhé.' }, 500);
  }
}
