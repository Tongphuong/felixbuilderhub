// POST /api/admin/speaking/unmark {student_id, week_id, record_id}: unlocks the recording so the child can send again.
import { adminGate, badBody, busy, fail, guarded, ok, readBody } from '../../../lib/speaking/access.mjs';
import { recordShapeOk, recordKey, updateJson } from '../../../lib/speaking/store.mjs';
import { ID } from '../../../lib/speaking/validate.mjs';

export async function onRequestPost(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const body = await readBody(context.request);
    if (!body) return badBody();
    if (!ID.student.test(String(body.student_id)) || !ID.week.test(String(body.week_id)) || !ID.rec.test(String(body.record_id))) return fail(400, 'bad_request', 'Mã không đúng.');
    const r = await updateJson(gate.bucket, recordKey(body.student_id, body.week_id), (cur) => {
      if (!cur || !recordShapeOk(cur, body.student_id, body.week_id)) return { abort: fail(404, 'record_unreadable', 'Không đọc được bài này.') };
      if (cur.id !== body.record_id) return { abort: fail(409, 'record_changed', 'Con vừa gửi lại bài khác. Thầy mở lại bài mới nhất nhé.') };
      return { write: { ...cur, mark: null } };
    });
    if (r.busy) return busy(true);
    if (r.aborted) return r.result;
    return ok({ record: r.value });
  }, { admin: true });
}
