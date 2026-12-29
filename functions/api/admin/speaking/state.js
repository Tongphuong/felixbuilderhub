// GET /api/admin/speaking/state. Spec section 4.1. (The middleware asks for the admin password.)
import { adminGate, guarded, ok } from '../../../lib/speaking/access.mjs';
import { currentWeek, loadManifest, loadPlan, loadRecord, loadRoster, newestFirst } from '../../../lib/speaking/store.mjs';

export async function onRequestGet(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const roster = await loadRoster(bucket);
    const ordered = [...roster.classes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const plans = await Promise.all(ordered.map(async (cls) => newestFirst(await loadPlan(bucket, cls.id))));
    const docs = [...new Set(plans.flatMap((weeks) => weeks.flatMap((w) => w.decks.map((d) => d.doc))))];
    const manifests = new Map(await Promise.all(docs.map(async (doc) => [doc, await loadManifest(bucket, doc).catch(() => null)])));
    const classes = [];
    const currentByClass = new Map();
    ordered.forEach((cls, i) => {
      const weeks = plans[i];
      const out = weeks.map((w) => ({
        ...w,
        decks: w.decks.map((d) => { const m = manifests.get(d.doc); return { ...d, slides: m ? { count: m.count, updated_at: m.updated_at ?? null } : null }; }),
      }));
      const current = currentWeek(weeks);
      currentByClass.set(cls.id, current);
      classes.push({ id: cls.id, name: cls.name, kind: cls.kind, weeks: out, current: current ? current.id : null });
    });
    const students = await Promise.all(roster.students.map(async (s) => {
      const week = currentByClass.get(s.class_id);
      let status = 'none', sentAt = null, tryN = null;
      if (week) {
        try {
          const r = await loadRecord(bucket, s.id, week.id);
          if (r.state === 'bad') status = 'unreadable';
          else if (r.record) {
            const { mark, loop } = r.record;
            status = mark ? 'marked' : !loop ? 'sent' : loop.state === 'open' ? 'loop_open' : loop.state;
            if (status === 'loop_open') tryN = loop.tries.length;
            sentAt = r.record.sent_at;
          }
        } catch { status = 'unreadable'; }
      }
      return {
        id: s.id, class_id: s.class_id, name: s.name, paused: s.paused === true, link_path: `/bai-noi/#${s.token}`,
        current: { week_id: week ? week.id : null, status, sent_at: sentAt, ...(tryN ? { try_n: tryN } : {}) },
      };
    }));
    return ok({ storage: true, classes, students });
  }, { admin: true });
}
