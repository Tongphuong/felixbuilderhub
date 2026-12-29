// GET /api/speaking/state  (header X-Speaking-Token). Spec: SPEC_SPEAKING_HOMEWORK.md section 3.
import { authChild, clock, fail, guarded, ok } from '../../lib/speaking/access.mjs';
import { childRecord, currentWeek, loadManifest, loadPlan, loadRecord, openedWeeks, slideKey, deckStoreId } from '../../lib/speaking/store.mjs';
import { makeUrlSigner } from '../../lib/speaking/media.mjs';

/** The child sees each check's label only, never the phrases, the meaning or the fixes in advance. */
const childTask = (task) => (task?.rubric ? { ...task, rubric: task.rubric.map((c) => ({ id: c.id, label: c.label })) } : task);

export async function onRequestGet(context) {
  return guarded(async () => {
    const auth = await authChild(context);
    if (auth.response) return auth.response;
    const { bucket, student, cls } = auth;
    const urlFor = await makeUrlSigner(bucket, clock(context));
    const weeks = openedWeeks(await loadPlan(bucket, cls.id));
    const current = currentWeek(weeks);

    const records = await Promise.all(weeks.map(async (w) => {
      try { const r = await loadRecord(bucket, student.id, w.id); return r.state === 'ok' ? r.record : null; } catch { return null; }
    }));

    // One manifest read and one store id per distinct doc, all in parallel.
    const docs = [...new Set(weeks.filter((w) => w.slides_opened_at).flatMap((w) => w.decks.map((d) => d.doc)))];
    const decksByDoc = new Map(await Promise.all(docs.map(async (doc) => {
      const store = await deckStoreId(doc); // once per distinct doc
      const m = await loadManifest(bucket, doc, store).catch(() => null);
      return [doc, { m, store }];
    })));

    const childWeeks = [];
    for (const [i, w] of weeks.entries()) {
      const lessons = [];
      if (w.slides_opened_at) {
        for (const d of w.decks) {
          const { m, store } = decksByDoc.get(d.doc);
          const pages = [];
          if (m) {
            const from = Math.max(1, d.from ?? 1), to = Math.min(m.count, d.to ?? m.count);
            const keys = [];
            for (let n = from; n <= to; n++) keys.push(slideKey(store, m.version, n));
            pages.push(...await Promise.all(keys.map(urlFor)));
          }
          lessons.push({ title: d.title, ready: pages.length > 0, w: m ? m.w : null, h: m ? m.h : null, pages });
        }
      }
      childWeeks.push({
        id: w.id, title: w.title, starts: w.starts, kind: w.kind, task: childTask(w.task),
        record: records[i] ? await childRecord(records[i], urlFor) : null, lessons,
      });
    }

    const at = current ? weeks.findIndex((w) => w.id === current.id) : 0;
    let lastFix = null;
    for (let i = at; i < weeks.length; i++) {
      if (records[i]?.mark) { lastFix = { text: records[i].mark.fix, week_title: weeks[i].title }; break; }
    }
    let lastSeconds = null;
    for (let i = at + 1; i < weeks.length; i++) {
      if (records[i]) { lastSeconds = records[i].duration_s; break; }
    }
    return ok({
      student: { name: student.name }, class: { name: cls.name, kind: cls.kind },
      last_fix: lastFix, last_seconds: lastSeconds, current: current ? current.id : null, weeks: childWeeks,
    });
  });
}
