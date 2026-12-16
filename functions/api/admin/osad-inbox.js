// R2L-HW-ALERT: every homework video still waiting for a mark, all classes, oldest first.
//
//   GET /api/admin/osad-inbox
//     -> { ok, total, waiting: [{class_id, class_name, student_name, sub_id, title, mode, submitted_at}], unreadable }
//        `total` is exact; `waiting` holds at most 200 rows. student_name is the access code only for a kid
//        with no name (this admin screen only). `unreadable` = how many kids were skipped because their stored
//        homework row is damaged (0 normally). A real storage failure is a 500, never an empty list.
//
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
import { json } from './_classes.js';
import { inboxSnapshot } from '../../lib/read2lead/homework-inbox.mjs';

export const INBOX_MAX_ROWS = 200;

export async function onRequestGet({ env }) {
  try {
    const { rows, unreadable } = await inboxSnapshot(env);
    return json({ ok: true, total: rows.length, waiting: rows.slice(0, INBOX_MAX_ROWS), unreadable });
  } catch {
    return json({ ok: false, error: 'server_error', error_vi: 'Chưa tải được danh sách chờ chấm.' }, 500);
  }
}
