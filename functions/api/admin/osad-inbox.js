// R2L-HW-ALERT: every homework video still waiting for a mark, all classes, oldest first.
//
//   GET /api/admin/osad-inbox
//     -> { ok, total, waiting: [{class_id, class_name, student_name, sub_id, title, mode, submitted_at}] }
//        `total` is exact; `waiting` holds at most 200 rows. student_name is the access code only for a kid
//        with no name (this admin screen only).
//
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
import { json } from './_classes.js';
import { listWaiting } from '../../lib/read2lead/homework-inbox.mjs';

export const INBOX_MAX_ROWS = 200;

export async function onRequestGet({ env }) {
  try {
    const rows = await listWaiting(env);
    return json({ ok: true, total: rows.length, waiting: rows.slice(0, INBOX_MAX_ROWS) });
  } catch {
    return json({ ok: false, error: 'server_error', error_vi: 'Chưa tải được danh sách chờ chấm.' }, 500);
  }
}
