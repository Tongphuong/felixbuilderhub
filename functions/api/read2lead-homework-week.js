// GET /api/read2lead-homework-week?code=<CODE>[&task=<task_id>]   (R2L-OSAD-HOMEWORK-PATH, spec 4.4)
//
// The kid's homework week: homeworkWeekFor(...) plus `pack:{ready, audio}` for every story in `stories` and
// `owed` (ONE list() of the story's pack folder each, no get() for existence). `ready` = data.json exists,
// `audio` = a100.mp3 exists. With `task=` it also returns `focus` (a StoryView + pack) for ANY of the kid's
// assignments, past weeks included. 403 task_not_assigned for a task that is not the kid's.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import {
  homeworkWeekFor,
  listGamePackFiles,
  loadHomeworkAccount,
  loadWakeStories,
  storyViewFor,
} from '../lib/read2lead/osad-homework.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;

  try {
    const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord);
    const today = vietnamToday(resolveNow(context.now));
    const wake = await loadWakeStories(env, account.class_id);
    const week = homeworkWeekFor({
      assignments: account.assignments,
      record: account.record,
      code: auth.code,
      catalogue: account.catalogue,
      today,
      wake,
    });

    const wanted = String(url.searchParams.get('task') || '').trim();
    const entry = wanted ? account.assignments.find((a) => a.task_id === wanted) : null;
    if (wanted && !entry) {
      return json({ ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' }, 403);
    }

    const files = new Map();
    const packOf = async (storyKey) => {
      if (!files.has(storyKey)) files.set(storyKey, listGamePackFiles(env, storyKey).catch(() => new Set()));
      const names = await files.get(storyKey);
      return { ready: names.has('data.json'), audio: names.has('a100.mp3') };
    };
    const stories = [];
    for (const story of week.stories) stories.push({ ...story, pack: await packOf(story.story_key) });
    const owed = [];
    for (const row of week.owed) owed.push({ ...row, pack: await packOf(row.story_key) });
    const focus = entry
      ? {
          ...storyViewFor({ entry, record: account.record, submissions: account.submissions, catalogue: account.catalogue, today, wake }),
          pack: await packOf(entry.story_key),
        }
      : undefined;
    return json({ ok: true, ...week, stories, owed, ...(focus ? { focus } : {}) });
  } catch {
    return json({ ok: false, error: 'week_unavailable', message: 'Chưa tải được bài về nhà. Con thử lại nhé.' }, 502);
  }
}
