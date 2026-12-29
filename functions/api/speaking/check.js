// POST /api/speaking/check?week={id}&try={n}  (SPK-LOOP §4.2). Body: the sound copy for video tasks, empty for audio tasks.
// Transcribes and judges the latest pending try, applies the end rules. Calling it again returns the stored result.
// Never logs a transcript, a quote or audio.
import { authChild, busy, clock, fail, guarded, ok } from '../../lib/speaking/access.mjs';
import { childRecord, deleteKeys, loadRecord, openTaskWeek, recordKey, recordShapeOk, updateJson } from '../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../lib/speaking/media.mjs';
import { sendLoopAlert } from '../../lib/speaking/alert.mjs';
import { MAX_SOUND_BYTES, judgeIdeas, transcribe } from '../../lib/speaking/judge.mjs';
import { endAfter, evaluate, settle } from '../../lib/speaking/loop.mjs';
import { bareType } from '../../lib/speaking/validate.mjs';

const SOUND_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'];
const AGAIN_VI = 'Con tải lại trang rồi gửi lại nhé.';

/** { blob } (null = no usable sound) or { response } for a request the client can repeat. */
async function soundCopy(request) {
  const drop = () => { try { request.body?.cancel().catch(() => {}); } catch { /* nothing to cancel */ } };
  const refuse = (status, error) => { drop(); return { response: fail(status, error, AGAIN_VI) }; };
  const header = request.headers.get('content-length');
  if (header === null) return request.body ? refuse(411, 'length_required') : { blob: null };
  if (!/^\d+$/.test(header)) return refuse(411, 'length_required');
  const size = Number(header);
  if (size === 0 || size > MAX_SOUND_BYTES) { drop(); return { blob: null }; }
  const type = bareType(request.headers.get('content-type'));
  if (!SOUND_TYPES.includes(type)) return refuse(415, 'type_invalid');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== size) return refuse(400, 'upload_incomplete');
  return { blob: new Blob([bytes], { type }) };
}

/** The stored try file of an audio task, or null when it is missing or too big for Whisper. */
async function storedSound(bucket, t) {
  const obj = t.key ? await bucket.get(t.key) : null;
  if (!obj || obj.size > MAX_SOUND_BYTES) return null;
  return new Blob([await new Response(obj.body).arrayBuffer()], { type: t.type });
}

/** { status, transcript, checks, fix }; any missing sound or AI failure is check_failed, so the try still reaches Coach. */
async function judge({ ai, blob, rubric, duration_s }) {
  let transcript = null;
  try {
    if (!ai || !blob || !rubric) throw new Error('no_check');
    transcript = await transcribe({ ai, blob, rubric });
    const tooShort = evaluate(rubric, { transcript, duration_s }).fix?.unclear;
    const ideas = tooShort ? new Map() : await judgeIdeas({ ai, transcript, rubric });
    return { status: 'checked', transcript, ...evaluate(rubric, { transcript, duration_s, ideas }) };
  } catch {
    return { status: 'check_failed', transcript, checks: null, fix: null };
  }
}

export async function onRequestPost(context) {
  const { request } = context;
  const drop = () => { try { request.body?.cancel().catch(() => {}); } catch { /* nothing to cancel */ } };
  return guarded(async () => {
    const auth = await authChild(context);
    if (auth.response) { drop(); return auth.response; }
    const { bucket, student, cls } = auth;
    const url = new URL(request.url);
    const weekId = url.searchParams.get('week') ?? '';
    const week = await openTaskWeek(bucket, cls.id, weekId);
    if (!week) { drop(); return fail(404, 'task_not_found', 'Tuần này chưa có bài nói. Con quay lại sau nhé.'); }

    const n = Number(url.searchParams.get('try'));
    const { record } = await loadRecord(bucket, student.id, weekId);
    const t = record?.loop?.tries.find((x) => x.n === n);
    if (!t) { drop(); return fail(404, 'try_not_found', AGAIN_VI); }
    const answer = async (r) => ok({ record: await childRecord(r, await makeUrlSigner(bucket, clock(context))) });
    const waiting = (r) => r.loop.state === 'open' && r.loop.tries.length === n && r.loop.tries[n - 1].status === 'pending';
    if (!waiting(record)) { drop(); return answer(record); }

    let blob;
    if (week.task.media === 'audio') {
      drop();
      blob = await storedSound(bucket, t);
    } else {
      const sound = await soundCopy(request);
      if (sound.response) return sound.response;
      blob = sound.blob;
    }
    const result = await judge({ ai: context.env.AI, blob, rubric: week.task.rubric, duration_s: t.duration_s });

    const swap = await updateJson(bucket, recordKey(student.id, weekId), (cur) => {
      if (!cur || !recordShapeOk(cur, student.id, weekId) || !cur.loop) return { abort: null };
      if (cur.loop.tries[n - 1]?.id !== t.id || !waiting(cur)) return { abort: cur }; // another call was first
      const tries = [...cur.loop.tries.slice(0, -1), { ...cur.loop.tries[n - 1], ...result }];
      const state = result.status === 'checked' ? endAfter(tries[n - 1]) : 'no_check';
      const out = settle(cur, tries, state, new Date(clock(context)).toISOString());
      return { write: out.record, result: out.drop };
    });
    if (swap.busy) return busy();
    if (swap.aborted) return swap.result ? answer(swap.result) : fail(404, 'try_not_found', AGAIN_VI);
    await deleteKeys(bucket, swap.result);
    if (swap.value.loop.state !== 'open') sendLoopAlert(context, { student, cls, week, record: swap.value });
    return answer(swap.value);
  });
}
