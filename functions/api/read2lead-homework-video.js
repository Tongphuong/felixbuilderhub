// GET /api/read2lead-homework-video?code=<CODE>&task=<task_id>
//
// "Xem lại video của con" (R2L-XMAS-OSAD): streams the child's OWN submitted
// homework video for one assignment, with HTTP Range support (for <video>).
// The R2 key comes from the stored submission record, never from the request.
//
// Errors (JSON, Vietnamese): 400 task_invalid, 403 not_submitted (no
// submission by THIS child for that task, including another child's task id),
// 404 code_not_found / video_not_found, 429 rate limited, 5xx config/storage.
import { authorizeParentCode, json } from './parent/portfolio.js';
import {
  findSubmission,
  loadHomeworkAccount,
  streamR2Video,
} from '../lib/read2lead/osad-homework.mjs';

const TASK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;

  const task = String(url.searchParams.get('task') || '').trim();
  if (!TASK_ID_PATTERN.test(task)) {
    return json({ ok: false, error: 'task_invalid', message: 'Mã bài không hợp lệ.' }, 400);
  }

  // Only this child's own record is read, so another child's task id simply has no submission here.
  const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord, { catalogue: null });
  const sub = findSubmission(account, task);
  if (!sub?.video_key) {
    return json({ ok: false, error: 'not_submitted', message: 'Con chưa nộp bài này.' }, 403);
  }
  return streamR2Video(env, request, sub.video_key, sub.content_type || 'video/mp4');
}
