// POST /api/read2lead-homework-submit  (multipart/form-data, old pages <= 25 MB)
// VID-1: new pages send the raw video to the Pages gateway, which streams it to R2 and calls this handler
// twice with JSON and the trusted header X-R2L-Homework-Upload: begin (checks, issues the key, writes nothing)
// and finish (records the submission). The gateway strips that header from every client request.
//   code     the child's access code
//   task_id  the assignment id (homework_week story / owed task_id)
//   video    the recording: mp4 / webm / mov, at most 80 MB
//   replace  optional "1": re-record an UNMARKED submission (R2L-HOMEWORK-V2)
//
// Stores the video to private R2 at osad/subs/{CODE}/{YYYY-MM-DD}-{id}.{ext},
// records the submission in the account store (key osad_hw:{CODE}). Never pays:
// diamonds come only from the teacher's mark (osad-grade.js).
//
// 201 {ok, already_submitted:false, submission, diamonds_awarded:0, diamonds,
//      door_opened: n|null (Christmas door, first submit only), christmas: view|null}
// 200 {ok, already_submitted:true,  submission, diamonds_awarded:0,  diamonds}
//     (a second submit without replace=1: nothing stored)
// 200 {ok, already_submitted:false, replaced:true, submission, diamonds_awarded:0, diamonds,
//      door_opened:null, christmas}   (replace=1, not marked; the old video is deleted)
// 409 {ok:false, error:'already_marked', message(vi)}   (replace=1 after the mark)
// Errors {ok:false, error, message(vi)}: 400 invalid_form | code_missing |
//   task_required | video_required | video_empty | code_invalid, 403
//   task_not_assigned, 404 code_not_found, 413 video_too_large, 415
//   video_type_invalid, 429 rate limited, 500 config_error, 502 storage_error.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { validateVideoFile } from './admin/portfolio/upload.js';
import { classKv } from './admin/_classes.js';
import { christmasView, openChristmasDoor, resolveNow } from '../lib/read2lead/osad-listen.mjs';
import { loadProgressState } from './_read2lead-v2-state.js';
import { HOMEWORK_UPLOAD_HEADER, VIDEO_ERRORS_VI } from '../lib/read2lead/homework-upload-gateway.mjs';
import { buildSavedAlert } from '../lib/read2lead/homework-inbox.mjs';
import {
  findKidAssignment,
  findSubmission,
  isDateString,
  loadHomeworkAccount,
  loadOsadRecord,
  publicMark,
  saveOsadRecord,
  vnDateFromMs,
} from '../lib/read2lead/osad-homework.mjs';

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function makeSubmissionId() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let value = '';
  for (const byte of bytes) {
    if (byte >= 252) continue;
    value += ID_CHARS[byte % ID_CHARS.length];
    if (value.length === 12) return `sub_${value}`;
  }
  return makeSubmissionId();
}

// MediaRecorder reports types like "video/webm;codecs=vp9"; validateVideoFile
// does an exact lookup, so judge the bare media type.
function bareVideo(video) {
  if (!video || typeof video.type !== 'string') return video;
  return { size: video.size, type: video.type.split(';')[0].trim().toLowerCase() };
}

class MarkedDuringReplace extends Error {}
const markedResponse = () => json({
  ok: false,
  error: 'already_marked',
  message: 'Thầy Felix đã chấm bài này rồi, con không nộp lại được nữa nhé.',
}, 409);

const publicSubmission =(sub) => ({
  id: sub.id,
  task_id: sub.task_id,
  story_key: sub.story_key,
  mode: sub.mode,
  submitted_at: sub.submitted_at,
  size: sub.size,
  content_type: sub.content_type,
});

const wantsReplaceValue = (value) => ['1', 'true'].includes(String(value ?? '').trim().toLowerCase());

/** Every check that runs before anything is stored, shared by the multipart path and begin/finish.
 * Returns {response} to stop, or the resolved state. `afterCode(code)` may veto once the code is known. */
async function prepare(context, { rawCode, rawTaskId, wantsReplace, clock, afterCode }) {
  const { env } = context;
  const auth = await authorizeParentCode(context, rawCode);
  if (auth.response) return { response: auth.response };
  const code = auth.code;
  // The code becomes an R2 key segment: refuse anything path-like.
  if (!/^[A-Z0-9_-]{3,64}$/.test(code)) {
    return { response: json({ ok: false, error: 'code_invalid', message: 'Mã học sinh không hợp lệ.' }, 400) };
  }
  const vetoed = afterCode?.(code);
  if (vetoed) return { response: vetoed };

  const taskId = String(rawTaskId || '').trim();
  if (!taskId) {
    return { response: json({ ok: false, error: 'task_required', message: 'Thiếu bài tập. Con quay lại trang chủ và mở bài nhé.' }, 400) };
  }

  const account = await loadHomeworkAccount(env, code, auth.codeRecord, { catalogue: null });
  const task = findKidAssignment(account, taskId); // ANY of the kid's assignments: current, owed (even hidden) or past
  if (!task) {
    return { response: json({ ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' }, 403) };
  }

  // Already submitted. Without replace=1 this is the double-tap guard: nothing is stored again.
  const existing = findSubmission(account, taskId);
  if (existing && wantsReplace && existing.mark && typeof existing.mark === 'object') {
    // Marked = locked (R2L-HOMEWORK-V2 3.2).
    return { response: markedResponse() };
  }
  if (existing && !wantsReplace) {
    const state = await loadProgressState(env, code, auth.codeRecord);
    return { response: json({
      ok: true,
      already_submitted: true,
      submission: publicSubmission(existing),
      diamonds_awarded: 0,
      diamonds: Number(state.diamonds) || 0,
      door_opened: null, // a replay never opens a door
      christmas: christmasView(auth.codeRecord, { now: clock }),
    }, 200) };
  }
  return { auth, code, taskId, task, existing };
}

/** Everything after the video is in R2: record, replace, old-video delete, Christmas door. `rollbackKey` is
 * deleted on failure (multipart path only; in finish the gateway owns the object it uploaded). */
async function commitSubmission(context, { auth, code, taskId, existing, submission, videoKey, rollbackKey, clock }) {
  const { env } = context;
  let diamonds, doorOpened = null, christmas = null, oldKey = existing?.video_key;
  try {
    const kv = classKv(env);
    const record = await loadOsadRecord(kv, code);
    if (existing) {
      // Replace (not marked): same position, new video, then the old object goes.
      // Race guard: the pre-upload check is not enough; re-read the target from the fresh record.
      const target = record.submissions.find((s) => s.task_id === taskId);
      if (!target) throw new Error('replace_target_missing');
      if (publicMark(target.mark) || (target.mark && typeof target.mark === 'object')) {
        throw new MarkedDuringReplace();
      }
      oldKey = target.video_key;
      await saveOsadRecord(kv, code, {
        ...record,
        submissions: record.submissions.map((s) => (s.task_id === taskId ? submission : s)),
      });
    } else {
      await saveOsadRecord(kv, code, { ...record, submissions: [submission, ...record.submissions] });
    }
    const state = await loadProgressState(env, code, auth.codeRecord);
    diamonds = Number(state.diamonds) || 0;
    const fresh = (await kv.get(code, { type: 'json' })) || auth.codeRecord;
    if (existing) {
      christmas = christmasView(fresh, { now: clock }); // a replacement never opens a door
    } else {
      // First submit of this assignment only. One door per activity; out of season /
      // door not yet / all open -> no door, no error.
      const door = openChristmasDoor(fresh, { now: clock });
      if (door.ok) {
        await kv.put(code, JSON.stringify(door.account));
        doorOpened = door.door;
        christmas = christmasView(door.account, { now: clock });
      } else {
        christmas = christmasView(fresh, { now: clock });
      }
    }
  } catch (err) {
    // Roll the object back (best effort; the gateway's media effects also do).
    if (rollbackKey) { try { await env.R2L_MEDIA.delete(rollbackKey); } catch { /* unreferenced private object */ } }
    if (err instanceof MarkedDuringReplace) return markedResponse();
    return json({ ok: false, error: 'storage_error', message: 'Chưa lưu được bài nộp. Con thử lại nhé.' }, 502);
  }

  if (existing) {
    // Saved first, so a failed delete only leaves an unreferenced private object.
    if (oldKey && oldKey !== videoKey) {
      try { await env.R2L_MEDIA.delete(oldKey); } catch { /* best effort */ }
    }
    return json({
      ok: true,
      already_submitted: false,
      replaced: true,
      submission: publicSubmission(submission),
      diamonds_awarded: 0,
      diamonds,
      door_opened: null,
      christmas,
    }, 200);
  }

  return json({
    ok: true,
    already_submitted: false,
    submission: publicSubmission(submission),
    diamonds_awarded: 0,
    diamonds,
    door_opened: doorOpened,
    christmas,
  }, 201);
}

const newSubmission = ({ id, taskId, task, nowMs, videoKey, size, contentType }) => ({
  id,
  task_id: taskId,
  story_key: task.story_key,
  mode: task.mode,
  submitted_at: new Date(nowMs).toISOString(),
  video_key: videoKey,
  size,
  content_type: contentType,
  diamonds_paid: 0, // nothing is paid on submit; the mark pays (R2L-HOMEWORK-V2)
});

const invalidForm = () => json({ ok: false, error: 'invalid_form', message: 'Không đọc được bài nộp. Con thử lại nhé.' }, 400);
const videoRefusal = (validation) => json({ ok: false, error: validation.error, message: VIDEO_ERRORS_VI[validation.error] }, validation.status);

/** Trusted begin/finish phases, sent only by the Pages gateway (it strips the header from every client request). */
async function handleUploadPhase(context, phase, clock) {
  const { request } = context;
  let body;
  try { body = await request.json(); } catch { return invalidForm(); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalidForm();
  const size = body.size, contentType = typeof body.content_type === 'string' ? body.content_type : '';
  const validation = validateVideoFile({ size: typeof size === 'number' && Number.isSafeInteger(size) ? size : 0, type: contentType });
  const wantsReplace = body.replace === true || wantsReplaceValue(body.replace);

  if (phase === 'begin') {
    const prep = await prepare(context, { rawCode: body.code ?? body.access_code, rawTaskId: body.task_id, wantsReplace, clock });
    if (prep.response) return prep.response;
    if (!validation.ok) return videoRefusal(validation);
    const nowMs = resolveNow(clock).getTime();
    const id = makeSubmissionId();
    return json({ ok: true, upload: {
      id,
      video_key: `osad/subs/${prep.code}/${vnDateFromMs(nowMs)}-${id}.${validation.extension}`,
      content_type: contentType,
    } }, 200); // writes nothing
  }

  // finish: the key must be exactly the one begin would have issued for THIS code.
  const id = typeof body.id === 'string' ? body.id : '';
  const videoKey = typeof body.video_key === 'string' ? body.video_key : '';
  const keyProblem = (code) => {
    const rest = videoKey.startsWith(`osad/subs/${code}/`) ? videoKey.slice(`osad/subs/${code}/`.length) : '';
    const match = /^(\d{4}-\d{2}-\d{2})-(sub_[a-z0-9]{12})\.(mp4|webm|mov)$/.exec(rest);
    if (!match || !isDateString(match[1]) || match[2] !== id || !validation.ok || match[3] !== validation.extension) {
      return json({ ok: false, error: 'invalid_form', message: 'Không đọc được bài nộp. Con thử lại nhé.' }, 400);
    }
    return null;
  };
  const prep = await prepare(context, { rawCode: body.code ?? body.access_code, rawTaskId: body.task_id, wantsReplace, clock, afterCode: keyProblem });
  if (prep.response) return prep.response;
  const nowMs = resolveNow(clock).getTime();
  const submission = newSubmission({ id, taskId: prep.taskId, task: prep.task, nowMs, videoKey, size, contentType });
  return commitSubmission(context, { ...prep, submission, videoKey, rollbackKey: null, clock });
}

/** Trusted phase `alert` (R2L-HW-ALERT): the teacher's details for a saved video. READ-ONLY: no rate-limit counter,
 * no write. Runs in its own transaction after the kid already has her answer. */
async function handleAlertPhase(context) {
  const notFound = () => json({ ok: false, error: 'submission_not_found' }, 404);
  let body;
  try { body = await context.request.json(); } catch { return invalidForm(); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalidForm();
  const code = String(body.code ?? body.access_code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,64}$/.test(code)) return json({ ok: false, error: 'code_invalid', message: 'Mã học sinh không hợp lệ.' }, 400);
  const id = typeof body.id === 'string' ? body.id : '';
  const kv = classKv(context.env);
  const codeRecord = id && kv ? await kv.get(code, { type: 'json' }) : null;
  if (!codeRecord) return notFound();
  const submission = (await loadOsadRecord(kv, code)).submissions.find((s) => s.id === id);
  if (!submission) return notFound();
  const alert = await buildSavedAlert(context.env, { code, codeRecord, submission, basic: body.basic === true });
  return alert ? json({ ok: true, alert }, 200) : notFound();
}

/** `context.now` (a Date, ms, ISO string or function) is the test clock seam; production never sets it. */
export async function handleSubmit(context, { now = () => Date.now() } = {}) {
  const clock = context.now ?? now;
  const { request, env } = context;
  if (!env.R2L_MEDIA) {
    return json({ ok: false, error: 'config_error', message: 'Hệ thống video chưa được cấu hình.' }, 500);
  }

  const phase = request.headers?.get?.(HOMEWORK_UPLOAD_HEADER);
  if (phase) {
    if (phase === 'alert') return handleAlertPhase(context);
    if (phase !== 'begin' && phase !== 'finish') return invalidForm();
    return handleUploadPhase(context, phase, clock);
  }
  const type = String(request.headers?.get?.('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type.startsWith('video/')) {
    // A raw video that did not come through the gateway: Pages is not released yet.
    return json({ ok: false, error: 'upload_busy', message: 'Mạng đang bận một chút. Con bấm “Gửi lại” nhé, video của con vẫn còn đây.' }, 503);
  }
  if (type === 'application/json') return invalidForm(); // JSON phases need the trusted header

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return invalidForm();
  }

  const wantsReplace = wantsReplaceValue(formData.get('replace'));
  const prep = await prepare(context, {
    rawCode: formData.get('code') ?? formData.get('access_code'),
    rawTaskId: formData.get('task_id'),
    wantsReplace,
    clock,
  });
  if (prep.response) return prep.response;

  const video = formData.get('video');
  const validation = validateVideoFile(bareVideo(video));
  if (!validation.ok) return videoRefusal(validation);

  const nowMs = resolveNow(clock).getTime();
  const id = makeSubmissionId();
  const videoKey = `osad/subs/${prep.code}/${vnDateFromMs(nowMs)}-${id}.${validation.extension}`;
  const contentType = String(video.type).split(';')[0].trim().toLowerCase();

  try {
    await env.R2L_MEDIA.put(videoKey, video, { httpMetadata: { contentType } });
  } catch {
    return json({ ok: false, error: 'storage_error', message: 'Chưa lưu được video. Con thử lại nhé.' }, 502);
  }

  const submission = newSubmission({ id, taskId: prep.taskId, task: prep.task, nowMs, videoKey, size: video.size, contentType });
  return commitSubmission(context, { ...prep, submission, videoKey, rollbackKey: videoKey, clock });
}

export async function onRequestPost(context) {
  return handleSubmit(context);
}
