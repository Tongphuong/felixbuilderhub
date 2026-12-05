// Admin view of a class's One Story a Day video submissions (R2L-XMAS-OSAD).
//
//   GET /api/admin/classes/{id}/osad-submissions
//     -> { ok, class_id, submissions: [{code, student_name, id, task_id,
//          story_key, title, mode, submitted_at, size, content_type,
//          mark: {diamonds, note, marked_at}|null}],       newest first
//          assignments: [{task_id, story_key, mode, assigned_at, due_date?}],  (class history, no codes)
//          students: [{code, student_name}] }  (R2L-HOMEWORK-V2)
//   GET /api/admin/classes/{id}/osad-submissions?code=<CODE>&sub=<sub id>
//     -> the recording itself, streamed with Range support (for <video>).
//
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
// Phase 2 adds the account-routes.mjs entry (media-read).
import { classKv, findClass, json, loadClassStore, normalizeCode } from '../../_classes.js';
import {
  loadOsadAssignments,
  loadOsadCatalogue,
  loadOsadRecord,
  publicMark,
  streamR2Video,
} from '../../../../lib/read2lead/osad-homework.mjs';

export async function onRequestGet(context) {
  const { request, env, params } = context;
  try {
    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return json({ ok: false, error: 'class_not_found' }, 404);
    const kv = classKv(env);
    const url = new URL(request.url);

    const wantCode = normalizeCode(url.searchParams.get('code'));
    const wantSub = String(url.searchParams.get('sub') || '').trim();
    if (wantCode || wantSub) {
      if (!klass.student_codes.includes(wantCode) || !wantSub) {
        return json({ ok: false, error: 'submission_not_found', error_vi: 'Không tìm thấy bài nộp.' }, 404);
      }
      const record = await loadOsadRecord(kv, wantCode);
      const sub = record.submissions.find((s) => s.id === wantSub);
      if (!sub?.video_key) {
        return json({ ok: false, error: 'submission_not_found', error_vi: 'Không tìm thấy bài nộp.' }, 404);
      }
      return streamR2Video(env, request, sub.video_key, sub.content_type || 'video/mp4');
    }

    const catalogue = await loadOsadCatalogue(env);
    const rows = [];
    const students = [];
    for (const code of klass.student_codes) {
      const record = await loadOsadRecord(kv, code);
      const codeData = await kv.get(code, { type: 'json' });
      const student_name = codeData?.student_profile?.student_name || codeData?.progress?.student_name || '';
      students.push({ code, student_name });
      for (const sub of record.submissions) {
        rows.push({
          code,
          student_name,
          id: sub.id,
          task_id: sub.task_id,
          story_key: sub.story_key,
          title: catalogue?.stories.get(sub.story_key)?.title || sub.story_key,
          mode: sub.mode,
          submitted_at: sub.submitted_at,
          size: sub.size,
          content_type: sub.content_type,
          mark: publicMark(sub.mark),
        });
      }
    }
    rows.sort((a, b) => String(b.submitted_at).localeCompare(String(a.submitted_at)));
    // Class history without `codes` (the marking screen lists "not submitted yet" from students[]).
    const assignments = (await loadOsadAssignments(kv, klass.id)).map(({ codes, ...rest }) => rest);
    return json({ ok: true, class_id: klass.id, submissions: rows, assignments, students });
  } catch (err) {
    return json({ ok: false, error: 'server_error', message: err?.message || 'unknown' }, 500);
  }
}
