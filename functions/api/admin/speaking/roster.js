// POST /api/admin/speaking/roster  Spec section 4.3.
// add_class {name, kind, id?} | add_student {class_id, name} | rename {student_id|class_id, name}
// | pause / resume / new_link {student_id}
import { adminGate, badBody, busy, fail, guarded, ok, readBody } from '../../../lib/speaking/access.mjs';
import { randomBase64Url, randomId, updateRoster } from '../../../lib/speaking/store.mjs';
import { ID, KINDS, cleanName } from '../../../lib/speaking/validate.mjs';

const view = (s) => ({ id: s.id, class_id: s.class_id, name: s.name, paused: s.paused === true, link_path: `/bai-noi/#${s.token}` });
const noStudent = () => fail(404, 'student_not_found', 'Không tìm thấy học sinh này.');

function slug(name) {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
  return base.length >= 2 ? base : `lop-${randomId('', 4)}`;
}

export async function onRequestPost(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const body = await readBody(context.request);
    if (!body) return badBody();
    const action = body.action;
    const targetId = body.student_id ?? (typeof body.id === 'string' && body.id.startsWith('s_') ? body.id : undefined);
    const classId = body.class_id ?? (typeof body.id === 'string' && !body.id.startsWith('s_') ? body.id : undefined);

    let name = null;
    if (action === 'add_class' || action === 'add_student' || action === 'rename') {
      const n = cleanName(body.name);
      if (!n.ok) return fail(400, n.error, n.message);
      name = n.value;
    }

    let result;
    if (action === 'add_class') {
      if (!KINDS.includes(body.kind)) return fail(400, 'kind_invalid', 'Loại lớp phải là talk hoặc ielts.');
      if (body.id !== undefined && !ID.cls.test(String(body.id))) return fail(400, 'id_invalid', 'Mã lớp chỉ gồm chữ thường, số và dấu gạch, 2 đến 24 ký tự.');
      result = await updateRoster(bucket, (roster) => {
        let id = body.id ?? slug(name);
        if (body.id !== undefined && roster.classes.some((c) => c.id === id)) return { abort: fail(409, 'class_exists', 'Mã lớp này đã có rồi.') };
        for (let i = 2; roster.classes.some((c) => c.id === id); i++) id = `${slug(name).slice(0, 20)}-${i}`;
        const cls = { id, name, kind: body.kind, order: roster.classes.reduce((m, c) => Math.max(m, c.order ?? 0), 0) + 1 };
        return { write: { ...roster, classes: [...roster.classes, cls] }, result: { class: cls } };
      });
    } else if (action === 'add_student') {
      if (!ID.cls.test(String(classId))) return fail(400, 'id_invalid', 'Mã lớp không đúng.');
      result = await updateRoster(bucket, (roster) => {
        if (!roster.classes.some((c) => c.id === classId)) return { abort: fail(404, 'class_not_found', 'Không tìm thấy lớp này.') };
        const student = { id: randomId('s_', 10), class_id: classId, name, token: randomBase64Url(16), paused: false, created_at: new Date().toISOString() };
        return { write: { ...roster, students: [...roster.students, student] }, result: { student: view(student) } };
      });
    } else if (action === 'rename' && !targetId) {
      result = await updateRoster(bucket, (roster) => {
        if (!roster.classes.some((c) => c.id === classId)) return { abort: fail(404, 'class_not_found', 'Không tìm thấy lớp này.') };
        const classes = roster.classes.map((c) => (c.id === classId ? { ...c, name } : c));
        return { write: { ...roster, classes }, result: { class: classes.find((c) => c.id === classId) } };
      });
    } else if (['rename', 'pause', 'resume', 'new_link'].includes(action)) {
      if (!ID.student.test(String(targetId))) return noStudent();
      result = await updateRoster(bucket, (roster) => {
        const found = roster.students.find((s) => s.id === targetId);
        if (!found) return { abort: noStudent() };
        const next = { ...found };
        if (action === 'rename') next.name = name;
        if (action === 'pause') next.paused = true;
        if (action === 'resume') next.paused = false;
        if (action === 'new_link') next.token = randomBase64Url(16);
        return { write: { ...roster, students: roster.students.map((s) => (s.id === targetId ? next : s)) }, result: { student: view(next) } };
      });
    } else {
      return fail(400, 'action_invalid', 'Thao tác không đúng.');
    }
    if (result.busy) return busy(true);
    if (result.aborted) return result.result;
    return ok(result.result);
  }, { admin: true });
}
