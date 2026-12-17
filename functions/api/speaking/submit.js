// POST /api/speaking/submit?week={id}&d={seconds}  raw body, Content-Length required. Spec section 3.
// The body is NEVER buffered: no arrayBuffer/text/blob/formData/json/clone on it, only a hand-off to R2.
import { authChild, busy, clock, fail, guarded, ok } from '../../lib/speaking/access.mjs';
import { childRecord, loadPlan, loadRecord, randomId, recordKey, updateJson, uploadsKey } from '../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../lib/speaking/media.mjs';
import { sendSpeakingAlert } from '../../lib/speaking/alert.mjs';
import { DAILY_UPLOADS, ID, allowedTypes, bareType, capFor, extFor, vietnamDate } from '../../lib/speaking/validate.mjs';

const RELOAD_VI = 'Con tải lại trang rồi gửi lại nhé.';
const STORAGE_VI = 'Chưa lưu được bài nói. Con bấm “Gửi lại” nhé, bài của con vẫn còn đây.';

export async function onRequestPost(context) {
  const { request } = context;
  const drop = () => { try { request.body?.cancel().catch(() => {}); } catch { /* nothing to cancel */ } };
  const refuse = (status, error, message) => { drop(); return fail(status, error, message); };
  const response = await guarded(async () => {
    const auth = await authChild(context);
    if (auth.response) { drop(); return auth.response; }
    const { bucket, student, cls } = auth;
    const url = new URL(request.url);

    const header = request.headers.get('content-length');
    if (!/^\d+$/.test(header ?? '') || !Number.isSafeInteger(Number(header))) return refuse(411, 'length_required', RELOAD_VI);
    const size = Number(header);

    const weekId = url.searchParams.get('week') ?? '';
    const week = ID.week.test(weekId) ? (await loadPlan(bucket, cls.id)).find((w) => w.id === weekId) : null;
    if (!week || !week.opened_at || !week.task) return refuse(404, 'task_not_found', 'Tuần này chưa có bài nói. Con quay lại sau nhé.');

    const type = bareType(request.headers.get('content-type'));
    if (!allowedTypes(week.task.media).includes(type)) return refuse(415, 'type_invalid', week.task.media === 'video' ? 'Con chọn video MP4, WebM hoặc MOV nhé.' : 'Con chọn tệp ghi âm nhé.');
    if (size > capFor(week.task.media)) return refuse(413, 'too_large', week.task.media === 'video' ? 'Video lớn hơn 80MB. Con quay ngắn hơn nhé.' : 'Bản ghi âm lớn hơn 15MB. Con ghi ngắn hơn nhé.');
    if (size === 0) return refuse(400, 'empty', 'Bài này đang trống. Con quay lại nhé.');

    const old = await loadRecord(bucket, student.id, weekId);
    if (old.record?.mark) return refuse(409, 'already_marked', 'Thầy đã chấm bài này rồi nên con không gửi lại được nữa.');

    const day = vietnamDate(clock(context));
    const counter = uploadsKey(student.id, day);
    const reserve = await updateJson(bucket, counter, (cur) => {
      const n = cur?.n ?? 0;
      return n >= DAILY_UPLOADS ? { abort: 'full' } : { write: { v: 1, n: n + 1 } };
    });
    if (reserve.busy) { drop(); return busy(); }
    if (reserve.aborted) return refuse(429, 'too_many', 'Hôm nay con đã gửi nhiều lần rồi. Con nghỉ một chút, mai gửi tiếp nhé.');
    const refund = async () => { try { await updateJson(bucket, counter, (cur) => ({ write: { v: 1, n: Math.max(0, (cur?.n ?? 1) - 1) } })); } catch { /* best effort */ } };

    const recId = randomId('r_', 12);
    const key = `work/${student.id}/${weekId}/${recId}.${extFor(type)}`;
    const discard = async () => { try { await bucket.delete(key); } catch { /* unreferenced private object */ } };

    let stored = null;
    try { stored = await bucket.put(key, request.body, { httpMetadata: { contentType: type } }); } catch { stored = null; }
    if (!stored || Number(stored.size) !== size) {
      await discard(); await refund();
      return fail(502, 'storage_error', STORAGE_VI);
    }

    const d = Number(url.searchParams.get('d'));
    const duration = Number.isFinite(d) ? Math.min(Math.max(Math.round(d), 0), week.task.max_s + 10) : 0;
    const swap = await updateJson(bucket, recordKey(student.id, weekId), async (cur) => {
      const fresh = (await loadPlan(bucket, cls.id)).find((x) => x.id === weekId); // the teacher may have closed the week meanwhile
      if (!fresh?.opened_at || !fresh.task) return { abort: 'closed' };
      if (cur?.mark) return { abort: 'marked' };
      return { write: { v: 1, id: recId, key, type, size, duration_s: duration, sent_at: new Date(clock(context)).toISOString(), tries: (cur?.tries ?? 0) + 1, mark: null }, result: cur?.key ?? null };
    });
    if (swap.aborted && swap.result === 'closed') { await discard(); await refund(); return fail(404, 'task_not_found', 'Tuần này vừa đóng. Con quay lại sau nhé.'); }
    if (swap.aborted) { await discard(); await refund(); return fail(409, 'already_marked', 'Thầy vừa chấm bài này nên con không gửi lại được nữa.'); }
    if (swap.busy) { await discard(); await refund(); return busy(); }
    if (swap.result && swap.result !== key) { try { await bucket.delete(swap.result); } catch { /* best effort */ } }

    const record = swap.value;
    const body = ok({ record: await childRecord(record, await makeUrlSigner(bucket, clock(context))) });
    const alert = sendSpeakingAlert({
      env: context.env, fetchImpl: context.fetchImpl ?? globalThis.fetch, origin: url.origin,
      info: { name: student.name, class_name: cls.name, week_title: week.title, week_id: weekId, student_id: student.id, duration_s: duration, replaced: record.tries > 1 },
    });
    try { context.waitUntil?.(alert); } catch { /* the alert never costs the child an answer */ }
    return body;
  });
  return response;
}
