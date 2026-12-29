// POST /api/speaking/heard-wrong?week={id}  (SPK-LOOP §4.3): the child says the machine heard wrong; the latest try goes to Coach.
import { authChild, busy, clock, fail, guarded, ok } from '../../lib/speaking/access.mjs';
import { childRecord, deleteKeys, openTaskWeek, recordKey, recordShapeOk, updateJson } from '../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../lib/speaking/media.mjs';
import { sendLoopAlert } from '../../lib/speaking/alert.mjs';
import { settle } from '../../lib/speaking/loop.mjs';

const nothing = () => fail(409, 'nothing_checked', 'Máy chưa chấm lượt nào của con.');

export async function onRequestPost(context) {
  return guarded(async () => {
    try { context.request.body?.cancel().catch(() => {}); } catch { /* no body expected */ }
    const auth = await authChild(context);
    if (auth.response) return auth.response;
    const { bucket, student, cls } = auth;
    const weekId = new URL(context.request.url).searchParams.get('week') ?? '';
    const week = await openTaskWeek(bucket, cls.id, weekId);
    if (!week) return fail(404, 'task_not_found', 'Tuần này chưa có bài nói. Con quay lại sau nhé.');

    const swap = await updateJson(bucket, recordKey(student.id, weekId), (cur) => {
      if (!cur || !recordShapeOk(cur, student.id, weekId) || !cur.loop) return { abort: nothing() };
      if (cur.loop.state !== 'open') return { abort: fail(409, 'week_done', 'Bài tuần này đã xong rồi.') };
      // Also while the latest try is still waiting ("Chờ lâu quá? Gửi cho Coach Felix").
      if (cur.loop.tries.at(-1).status !== 'pending' && !cur.loop.tries.some((t) => t.status === 'checked')) return { abort: nothing() };
      const out = settle(cur, cur.loop.tries, 'heard_wrong', new Date(clock(context)).toISOString());
      return { write: out.record, result: out.drop };
    });
    if (swap.busy) return busy();
    if (swap.aborted) return swap.result;
    await deleteKeys(bucket, swap.result);
    sendLoopAlert(context, { student, cls, week, record: swap.value });
    return ok({ record: await childRecord(swap.value, await makeUrlSigner(bucket, clock(context))) });
  });
}
