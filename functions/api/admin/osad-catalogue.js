// GET /api/admin/osad-catalogue -> { ok, stories: [{key, level, month, num, title}] }
// Feeds the admin homework story picker (level -> month -> story). Never
// returns story text or beats. Basic-Auth is enforced for /api/admin/* by
// functions/_middleware.js. Phase 2 adds its account-routes.mjs entry.
import { json } from './_classes.js';
import { loadOsadCatalogue, publicOsadStory } from '../../lib/read2lead/osad-homework.mjs';

export async function onRequestGet(context) {
  const catalogue = await loadOsadCatalogue(context.env);
  if (!catalogue) {
    return json({
      ok: false,
      error: 'catalogue_missing',
      error_vi: 'Chưa có thư viện truyện One Story a Day. Hãy tải thư viện lên trước.',
    }, 404);
  }
  const stories = [...catalogue.stories.values()].map(publicOsadStory);
  return json({ ok: true, stories });
}
