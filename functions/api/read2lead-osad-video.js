// GET /api/read2lead-osad-video?code=<CODE>&story=<L1_Apr_01>
//
// Streams the One Story a Day video (private R2 object osad/stories/{key}.mp4)
// with HTTP Range support, but ONLY when that story is assigned in the
// child's own class assignment history, any week (R2L-OSAD-HOMEWORK-PATH: current, owed and past).
// Pattern: parent/video.js.
//
// Errors (JSON, Vietnamese): 400 story_invalid, 403 story_not_assigned,
// 404 code_not_found / video_not_found, 429 rate limited, 5xx config/storage.
import { authorizeParentCode, json } from './parent/portfolio.js';
import {
  isOsadStoryKey,
  loadHomeworkAccount,
  osadStoryVideoKey,
  streamR2Video,
} from '../lib/read2lead/osad-homework.mjs';

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;

  const story = String(url.searchParams.get('story') || '').trim();
  if (!isOsadStoryKey(story)) {
    return json({ ok: false, error: 'story_invalid', message: 'Mã truyện không hợp lệ.' }, 400);
  }

  // catalogue: null -> the title lookup is not needed here, only the assignment.
  const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord, { catalogue: null });
  const assigned = account.assignments.some((task) => task.story_key === story);
  if (!assigned) {
    return json(
      { ok: false, error: 'story_not_assigned', message: 'Truyện này chưa được giao cho lớp của con.' },
      403,
    );
  }
  return streamR2Video(env, request, osadStoryVideoKey(story), 'video/mp4');
}
