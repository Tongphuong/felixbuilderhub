// GET /api/admin/speaking/student?id=  Spec section 4.2: that child's recordings, newest first, with signed media URLs.
import { adminGate, clock, fail, guarded, ok } from '../../../lib/speaking/access.mjs';
import { loadPlan, loadRecord, loadRoster, newestFirst } from '../../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../../lib/speaking/media.mjs';
import { ID } from '../../../lib/speaking/validate.mjs';

/** The first and best tries get a playable URL (the marking page shows them side by side). */
async function adminLoop(loop, urlFor) {
  return {
    ...loop,
    tries: await Promise.all(loop.tries.map(async (t) => ({ ...t, media_url: t.key && (t.n === loop.first || t.n === loop.best) ? await urlFor(t.key) : null }))),
  };
}

export async function onRequestGet(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const id = new URL(context.request.url).searchParams.get('id') ?? '';
    const roster = await loadRoster(bucket);
    const student = ID.student.test(id) ? roster.students.find((s) => s.id === id) : null;
    if (!student) return fail(404, 'student_not_found', 'Không tìm thấy học sinh này.');
    const urlFor = await makeUrlSigner(bucket, clock(context));
    const weeks = newestFirst(await loadPlan(bucket, student.class_id));
    const records = [];
    await Promise.all(weeks.map(async (w, i) => {
      let r;
      try { r = await loadRecord(bucket, student.id, w.id); } catch { r = { state: 'bad' }; }
      if (r.state === 'missing') return;
      records[i] = r.state === 'ok'
        ? { week_id: w.id, title: w.title, ...r.record, ...(r.record.loop ? { loop: await adminLoop(r.record.loop, urlFor) } : {}), media_url: await urlFor(r.record.key) }
        : { week_id: w.id, title: w.title, unreadable: true, message: 'Không đọc được bài này', media_url: null };
    }));
    return ok({ records: records.filter(Boolean) });
  }, { admin: true });
}
