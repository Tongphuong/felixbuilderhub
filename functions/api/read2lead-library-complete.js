// R2L-XMAS-OSAD Lane B: "Con nghe xong rồi!" in the One Story a Day library.
// POST { code, story_id } -> every full listen pays 10 diamonds inside the shared 200 a day (R2L-SELF-READ).
// The FIRST listen of a story also credits completed_packs and the weekly reading board like one finished
// book, and opens the next Christmas door in season; a replay answers already_completed with what it paid.
// Runs inside the account transaction (state: "transactional"); the account store is the
// Durable Object SQL, so this never touches the fenced legacy KV.
import { checkCodeRateLimit, getClientIp, rateLimitedResponse, recordCodeFailure } from './_rate-limit.js';
import { loadProgressState, saveProgressState } from './_read2lead-v2-state.js';
import { loadSelfRecord, saveSelfRecord } from '../lib/read2lead/osad-self-read.mjs';
import { applyLibraryCompletion, christmasView, isLibraryStoryId, openChristmasDoor } from '../lib/read2lead/osad-listen.mjs';

const LIBRARY_URL = 'https://preview-assets.invalid/__private/book-library.json';
const LIMIT_VI = 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!';
const libraries = new WeakMap(); // one parse per ASSETS binding (per isolate)

async function loadStory(assets, storyId) {
  if (!assets || typeof assets.fetch !== 'function') throw Error('library_missing');
  if (!libraries.has(assets)) {
    libraries.set(assets, (async () => {
      const response = await assets.fetch(new Request(LIBRARY_URL));
      if (!response.ok) throw Error('library_missing');
      // Bundled, hash-pinned private asset (the host verifies the package that ships it).
      // Light shape check only: importing the full validator would drag the media streamer
      // (which fetches) into this route's dependency set.
      const value = JSON.parse(await response.text());
      if (value?.format !== 'read2lead-book-library-v1' || !Array.isArray(value.stories)) throw Error('library_invalid');
      return value;
    })().catch(error => { libraries.delete(assets); throw error; }));
  }
  const library = await libraries.get(assets);
  const story = library.stories.find(row => row?.id === storyId);
  return story && typeof story.title === 'string' && story.title.trim() ? { id: story.id, title: story.title.trim().slice(0, 200) } : null;
}

/** `context.now` is a test seam (never read from the request); absent in production. */
export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.READ2LEAD_CODES) return json({ ok: false, error: 'config_error', message: 'Felixar chưa cấu hình.' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json', message: 'Không đọc được yêu cầu.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ ok: false, error: 'invalid_json', message: 'Không đọc được yêu cầu.' }, 400);
  const code = String(body.code || body.access_code || '').trim().toUpperCase();
  if (!code) return json({ ok: false, error: 'missing_code', message: 'Thiếu mã học sinh.' }, 400);
  if (!isLibraryStoryId(body.story_id)) return json({ ok: false, error: 'invalid_story_id', message: 'Truyện này không có trong thư viện.' }, 400);

  const ip = getClientIp(request);
  const limit = await checkCodeRateLimit(env.READ2LEAD_CODES, ip);
  if (limit.blocked) return rateLimitedResponse(limit.retryAfter);
  const account = await env.READ2LEAD_CODES.get(code, { type: 'json' });
  if (!account) {
    await recordCodeFailure(env.READ2LEAD_CODES, ip);
    return json({ ok: false, error: 'code_not_found', message: 'Mã học sinh không tồn tại.' }, 404);
  }
  if (account.expires_at && account.expires_at < new Date().toISOString().slice(0, 10)) {
    return json({ ok: false, error: 'code_expired', message: 'Mã đã hết hạn. Vui lòng liên hệ Felix qua Zalo để gia hạn.' }, 403);
  }

  let story;
  try { story = await loadStory(env.ASSETS, body.story_id); }
  catch { return json({ ok: false, error: 'library_unavailable', message: 'Thư viện đang bận. Con thử lại sau một chút nhé.' }, 503); }
  if (!story) return json({ ok: false, error: 'story_not_found', message: 'Truyện này không có trong thư viện.' }, 404);

  const now = context.now;
  const state = await loadProgressState(env, code, account);
  const self = await loadSelfRecord(env.READ2LEAD_CODES, code);
  const done = applyLibraryCompletion({ account, state, story: { id: story.id, title: story.title }, now, self });
  const limitedFields = done.limited ? { daily_limit_reached: true, message: LIMIT_VI } : {};
  if (done.already) {
    if (done.self !== self) {
      await saveSelfRecord(env.READ2LEAD_CODES, code, done.self);
      if (done.paid > 0) await saveProgressState(env, code, done.state);
      await env.READ2LEAD_CODES.put(code, JSON.stringify(done.account));
    }
    return json({ ok: true, already_completed: true, story_id: story.id, diamonds_awarded: done.paid,
      diamonds: done.state.diamonds, day: done.day, christmas: christmasView(done.account, { now }), door_opened: null, ...limitedFields });
  }
  // One door per finished activity (date-limited by §1.6, so the daily pay cap does not apply to doors).
  const door = openChristmasDoor(done.account, { now });
  const nextAccount = door.account;
  await saveSelfRecord(env.READ2LEAD_CODES, code, done.self);
  await saveProgressState(env, code, done.state);
  await env.READ2LEAD_CODES.put(code, JSON.stringify(nextAccount));
  return json({ ok: true, already_completed: false, story_id: story.id, diamonds_awarded: done.paid,
    diamonds: done.state.diamonds, day: done.day, christmas: christmasView(nextAccount, { now }), door_opened: door.ok ? door.door : null,
    ...limitedFields });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
