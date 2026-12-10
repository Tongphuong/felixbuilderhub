// GET /api/read2lead-homework-log?code=<CODE>   (R2L-HOMEWORK-V2, spec 3.5)
//
// The weekly homework log for one child, for the kid page and the parent page:
//   200 {ok, weeks:[{task_id, story_key, title, mode, assigned_at, week_start, due_date,
//        status:'todo'|'submitted'|'marked'|'missed', sub_id?, submitted_at?,
//        mark?:{diamonds, note, marked_at}}], totals:{weeks, submitted, marked, diamonds}}
// Newest week first, one row per story. A child sees only assignments that included their code, and not a
// week that has not started yet. todo while today <= due_date, otherwise missed (R2L-OSAD-HOMEWORK-PATH).
// Video playback reuses GET /api/read2lead-homework-video?code=&task=.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import {
  homeworkLogFor,
  loadHomeworkAccount,
} from '../lib/read2lead/osad-homework.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;

  try {
    const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord);
    const log = homeworkLogFor({
      assignments: account.assignments,
      today: vietnamToday(resolveNow(context.now)),
      submissions: account.submissions,
      code: auth.code,
      catalogue: account.catalogue,
    });
    return json({ ok: true, ...log });
  } catch {
    return json({ ok: false, error: 'log_unavailable', message: 'Chưa tải được danh sách bài về nhà. Con thử lại nhé.' }, 502);
  }
}
