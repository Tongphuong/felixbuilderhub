// POST /api/admin/speaking/mark {student_id, week_id, record_id, good, fix, level, correct10, weakest, band}. Spec section 4.6.
import { adminGate, badBody, busy, clock, fail, guarded, ok, readBody } from '../../../lib/speaking/access.mjs';
import { deleteKeys, loadRoster, recordShapeOk, recordKey, updateJson } from '../../../lib/speaking/store.mjs';
import { settle } from '../../../lib/speaking/loop.mjs';
import { ID, validateMark } from '../../../lib/speaking/validate.mjs';

export async function onRequestPost(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const body = await readBody(context.request);
    if (!body) return badBody();
    if (!ID.student.test(String(body.student_id)) || !ID.week.test(String(body.week_id)) || !ID.rec.test(String(body.record_id))) return fail(400, 'bad_request', 'Mã không đúng.');
    const mark = validateMark(body);
    if (!mark.ok) return fail(400, mark.error, mark.message);
    const roster = await loadRoster(gate.bucket);
    if (!roster.students.some((s) => s.id === body.student_id)) return fail(404, 'student_not_found', 'Không tìm thấy học sinh này.');
    const r = await updateJson(gate.bucket, recordKey(body.student_id, body.week_id), (cur) => {
      if (!cur || !recordShapeOk(cur, body.student_id, body.week_id)) return { abort: fail(404, 'record_unreadable', 'Không đọc được bài này.') };
      if (cur.id !== body.record_id) return { abort: fail(409, 'record_changed', 'Con vừa gửi lại bài khác. Thầy mở lại bài mới nhất rồi chấm nhé.') };
      const now = new Date(clock(context)).toISOString();
      // Coach is never stuck behind a child who walked away: marking an open loop ends it as 'help'.
      const ended = cur.loop?.state === 'open' ? settle(cur, cur.loop.tries, 'help', now) : { record: cur, drop: [] };
      // The mark belongs to the try Coach watched: the top-level stays on it, loop.best is information only.
      const { id, key, type, size, duration_s, sent_at } = cur;
      return { write: { ...ended.record, id, key, type, size, duration_s, sent_at, mark: { ...mark.value, marked_at: now } }, result: ended.drop };
    });
    if (r.busy) return busy(true);
    if (r.aborted) return r.result;
    await deleteKeys(gate.bucket, r.result);
    return ok({ record: r.value });
  }, { admin: true });
}
