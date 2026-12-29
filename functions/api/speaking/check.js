// POST /api/speaking/check?week={id}&try={n}[&reason=reload]  (SPK-LOOP §4.2). Body: the sound copy for video tasks, empty for audio tasks.
// reason=reload + empty body on a video try = the page lost the sound: that try fails, but the child may record again.
// Transcribes and judges a pending try, saves the verdict on it and applies the end rules. Calling it again returns the stored result.
// At most one AI run per try: the try is claimed (checking_at) first. A `pending` answer means "still checking, call again in 3 s";
// a claim older than 180 s can be taken over.
// Never logs a transcript, a quote or audio.
import { authChild, busy, clock, fail, guarded, ok } from '../../lib/speaking/access.mjs';
import { childRecord, deleteKeys, loadRecord, openTaskWeek, recordKey, recordShapeOk, updateJson } from '../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../lib/speaking/media.mjs';
import { sendLoopAlert } from '../../lib/speaking/alert.mjs';
import { MAX_SOUND_BYTES, judgeIdeas, transcribe } from '../../lib/speaking/judge.mjs';
import { MAX_TRIES, anyAllMet, bestN, endState, evaluate, settle } from '../../lib/speaking/loop.mjs';
import { bareType } from '../../lib/speaking/validate.mjs';

const SOUND_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'];
const AGAIN_VI = 'Con tải lại trang rồi gửi lại nhé.';
const CLAIM_MS = 180 * 1000;

/** { blob, empty? } (blob null = no usable sound; empty = nothing was sent) or { response } for a request the client can repeat. */
async function soundCopy(request) {
  const drop = () => { try { request.body?.cancel().catch(() => {}); } catch { /* nothing to cancel */ } };
  const refuse = (status, error) => { drop(); return { response: fail(status, error, AGAIN_VI) }; };
  const header = request.headers.get('content-length');
  if (header === null) return request.body ? refuse(411, 'length_required') : { blob: null, empty: true };
  if (!/^\d+$/.test(header)) return refuse(411, 'length_required');
  const size = Number(header);
  if (size === 0 || size > MAX_SOUND_BYTES) { drop(); return { blob: null, empty: size === 0 }; }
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

/**
 * Puts a verdict on try n. A verdict is never thrown away, even when a newer try exists or the loop has ended meanwhile.
 * Returns { record, drop, ended } (ended = this save closed the loop).
 */
function saveVerdict(cur, n, result, nowIso, lost) {
  const tries = cur.loop.tries.map((x) => {
    if (x.n !== n) return x;
    const { checking_at: _claim, ...rest } = x;
    return { ...rest, ...result };
  });
  // Marked, or the top-level is a later no-rubric send: what Coach sees stays, only the loop learns the verdict.
  if (cur.mark || !tries.some((x) => x.id === cur.id)) {
    return { record: { ...cur, loop: { ...cur.loop, best: bestN(tries), tries } }, drop: [], ended: false };
  }
  const open = cur.loop.state === 'open';
  let state = cur.loop.state;
  // A failed check only ends the loop when it is the latest try; a newer one supersedes it.
  // A sound copy lost to a page reload does not end it either while the child still has a try left.
  const closes = n === tries.length && !(lost && tries.length < MAX_TRIES);
  if (open) state = result.status === 'checked' ? endState(tries) : closes ? 'no_check' : null;
  else if (state === 'help' && anyAllMet(tries)) state = 'done';
  const out = settle(cur, tries, state, open ? nowIso : cur.loop.ended_at);
  return { ...out, ended: open && state !== null };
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
    const waiting = (r) => r.loop.state === 'open' && r.loop.tries[n - 1]?.status === 'pending';
    if (!waiting(record)) { drop(); return answer(record); }

    let blob, lost = false;
    if (week.task.media === 'audio') {
      drop();
      blob = await storedSound(bucket, t);
    } else {
      const sound = await soundCopy(request);
      if (sound.response) return sound.response;
      blob = sound.blob;
      lost = sound.empty === true && url.searchParams.get('reason') === 'reload';
    }

    const update = (mutate) => updateJson(bucket, recordKey(student.id, weekId), (cur) => (
      cur && recordShapeOk(cur, student.id, weekId) && cur.loop?.tries[n - 1]?.id === t.id ? mutate(cur) : { abort: null }));
    const current = (swap) => (swap.result ? answer(swap.result) : fail(404, 'try_not_found', AGAIN_VI));

    const claim = await update((cur) => {
      const at = clock(context);
      const since = Date.parse(cur.loop.tries[n - 1].checking_at ?? '');
      if (!waiting(cur) || at - since < CLAIM_MS) return { abort: cur }; // judged already, or another call is at it
      const tries = cur.loop.tries.map((x) => (x.n === n ? { ...x, checking_at: new Date(at).toISOString() } : x));
      return { write: { ...cur, loop: { ...cur.loop, tries } } };
    });
    if (claim.busy) return busy();
    if (claim.aborted) return current(claim);

    const result = await judge({ ai: context.env.AI, blob, rubric: week.task.rubric, duration_s: t.duration_s });

    const swap = await update((cur) => {
      if (cur.loop.tries[n - 1].status !== 'pending') return { abort: cur }; // a takeover saved it first
      const out = saveVerdict(cur, n, result, new Date(clock(context)).toISOString(), lost);
      return { write: out.record, result: out };
    });
    if (swap.busy) return busy();
    if (swap.aborted) return current(swap);
    await deleteKeys(bucket, swap.result.drop);
    if (swap.result.ended) sendLoopAlert(context, { student, cls, week, record: swap.value });
    return answer(swap.value);
  });
}
