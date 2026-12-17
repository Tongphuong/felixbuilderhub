// POST /api/admin/speaking/plan {action, class_id, ...}  Spec section 4.4.
// import {weeks} | open {week_id} | close {week_id} | open_slides {week_id} | edit_task {week_id, task} | set_deck {week_id, index, doc, title, from, to}
import { adminGate, badBody, busy, clock, fail, guarded, ok, readBody } from '../../../lib/speaking/access.mjs';
import { loadRoster, readJson, recordKey, updatePlan } from '../../../lib/speaking/store.mjs';
import { ID, MAX_DECKS, validateDeck, validateTask, validateWeeks } from '../../../lib/speaking/validate.mjs';

const noWeek = (id) => fail(404, 'week_not_found', `Không tìm thấy tuần ${id}.`);

export async function onRequestPost(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const body = await readBody(context.request);
    if (!body) return badBody();
    const { action } = body;
    const roster = await loadRoster(bucket);
    if (!ID.cls.test(String(body.class_id)) || !roster.classes.some((c) => c.id === body.class_id)) return fail(404, 'class_not_found', 'Không tìm thấy lớp này.');
    const classId = body.class_id;
    const now = new Date(clock(context)).toISOString();
    const weekId = body.week_id;
    if (action !== 'import' && !(typeof weekId === 'string' && ID.week.test(weekId))) return fail(400, 'week_invalid', 'Mã tuần không đúng.');

    let mutate;
    if (action === 'import') {
      const v = validateWeeks(body.weeks);
      if (!v.ok) return fail(400, v.error, v.message);
      mutate = (weeks) => {
        const old = new Map(weeks.map((w) => [w.id, w]));
        const incoming = new Set(v.value.map((w) => w.id));
        for (const w of weeks) {
          if ((w.opened_at || w.slides_opened_at) && !incoming.has(w.id)) {
            return { abort: fail(409, 'week_opened', `Tuần ${w.id} đã mở cho học sinh nên không thể bỏ khỏi kế hoạch.`) };
          }
        }
        const next = v.value.map((w) => ({
          id: w.id, starts: w.starts, title: w.title, kind: w.kind,
          opened_at: old.get(w.id)?.opened_at ?? null, slides_opened_at: old.get(w.id)?.slides_opened_at ?? null,
          decks: w.decks, task: w.task,
        }));
        return { write: { v: 1, weeks: next }, result: next };
      };
    } else if (['open', 'close', 'open_slides', 'edit_task', 'set_deck'].includes(action)) {
      let task = null, deck = null;
      if (action === 'edit_task') {
        if (body.task !== null) { const t = validateTask(body.task, `Tuần ${weekId}`); if (!t.ok) return fail(400, t.error, t.message); task = t.value; }
      }
      if (action === 'set_deck') {
        const d = validateDeck({ title: body.title, doc: body.doc, from: body.from, to: body.to }, `Tuần ${weekId}`);
        if (!d.ok) return fail(400, d.error, d.message);
        if (!Number.isInteger(body.index) || body.index < 0 || body.index >= MAX_DECKS) return fail(400, 'plan_invalid', 'Số thứ tự bộ slide không đúng.');
        deck = d.value;
      }
      let hasSent = false;
      if (action === 'close') {
        const mine = roster.students.filter((s) => s.class_id === classId);
        const found = await Promise.all(mine.map(async (s) => (await readJson(bucket, recordKey(s.id, weekId))).state !== 'missing'));
        hasSent = found.some(Boolean);
      }
      mutate = (weeks) => {
        const w = weeks.find((x) => x.id === weekId);
        if (!w) return { abort: noWeek(weekId) };
        let next = { ...w };
        if (action === 'open') {
          next.opened_at = w.opened_at ?? now;
          if (w.kind === 'lesson') next.slides_opened_at = w.slides_opened_at ?? now;
        } else if (action === 'close') {
          if (hasSent) return { abort: fail(409, 'has_submissions', 'Đã có học sinh nộp bài tuần này nên thầy không đóng tuần được.') };
          next.opened_at = null; next.slides_opened_at = null;
        } else if (action === 'open_slides') {
          next.slides_opened_at = w.slides_opened_at ?? now;
        } else if (action === 'edit_task') {
          next.task = task;
        } else {
          if (body.index > w.decks.length) return { abort: fail(400, 'plan_invalid', 'Số thứ tự bộ slide không đúng.') };
          const decks = [...w.decks];
          decks[body.index] = deck;
          next.decks = decks;
        }
        return { write: { v: 1, weeks: weeks.map((x) => (x.id === weekId ? next : x)) }, result: null };
      };
    } else {
      return fail(400, 'action_invalid', 'Thao tác không đúng.');
    }

    const r = await updatePlan(bucket, classId, (weeks) => {
      const out = mutate(weeks);
      if (out.write && out.result === null) out.result = out.write.weeks;
      return out;
    });
    if (r.busy) return busy(true);
    if (r.aborted) return r.result;
    return ok({ weeks: r.value.weeks });
  }, { admin: true });
}
