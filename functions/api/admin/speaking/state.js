// GET /api/admin/speaking/state. Spec section 4.1. (The middleware asks for the admin password.)
import { adminGate, guarded, ok } from '../../../lib/speaking/access.mjs';
import { currentWeek, deckStoreId, loadManifest, loadPlan, loadRecord, loadRoster, newestFirst } from '../../../lib/speaking/store.mjs';

export async function onRequestGet(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const roster = await loadRoster(bucket);
    const classes = [];
    const currentByClass = new Map();
    for (const cls of [...roster.classes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const weeks = newestFirst(await loadPlan(bucket, cls.id));
      const out = [];
      for (const w of weeks) {
        const decks = [];
        for (const d of w.decks) {
          let m = null;
          try { m = await loadManifest(bucket, d.doc); } catch { m = null; }
          decks.push({ ...d, slides: m ? { count: m.count, updated_at: m.updated_at ?? null } : null });
        }
        out.push({ ...w, decks });
      }
      const current = currentWeek(weeks);
      currentByClass.set(cls.id, current);
      classes.push({ id: cls.id, name: cls.name, kind: cls.kind, weeks: out, current: current ? current.id : null });
    }
    const students = await Promise.all(roster.students.map(async (s) => {
      const week = currentByClass.get(s.class_id);
      let status = 'none', sentAt = null;
      if (week) {
        try {
          const r = await loadRecord(bucket, s.id, week.id);
          if (r.state === 'bad') status = 'unreadable';
          else if (r.record) { status = r.record.mark ? 'marked' : 'sent'; sentAt = r.record.sent_at; }
        } catch { status = 'unreadable'; }
      }
      return {
        id: s.id, class_id: s.class_id, name: s.name, paused: s.paused === true, link_path: `/bai-noi/#${s.token}`,
        current: { week_id: week ? week.id : null, status, sent_at: sentAt },
      };
    }));
    return ok({ storage: true, classes, students });
  }, { admin: true });
}
