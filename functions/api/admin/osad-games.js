// GET /api/admin/osad-games?level=1&month=Feb -> { ok, stories:[{key,title,level,month,num,status,approved_at?}] }
// Story game packs (R2L-OSAD-GAMES). Rows come from the private catalogue; the
// status (none | draft | approved) comes from an R2 listing of osad/games/.
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
import { json } from './_classes.js';
import { loadOsadCatalogue, publicOsadStory } from '../../lib/read2lead/osad-homework.mjs';
import { GAMES_PREFIX } from '../../lib/read2lead/osad-games.mjs';

async function listPackStatus(bucket) {
  const status = new Map();
  let cursor;
  do {
    const page = await bucket.list({ prefix: GAMES_PREFIX, cursor });
    for (const object of page?.objects || []) {
      const match = /^osad\/games\/([^/]+)\/(draft|data)\.json$/.exec(object.key || '');
      if (!match) continue;
      const row = status.get(match[1]) || {};
      if (match[2] === 'draft') row.draft = true;
      else { row.approved = true; row.approved_at = object.uploaded ? new Date(object.uploaded).toISOString() : undefined; }
      status.set(match[1], row);
    }
    cursor = page?.truncated ? page.cursor : undefined;
  } while (cursor);
  return status;
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const catalogue = await loadOsadCatalogue(env);
  if (!catalogue) {
    return json({
      ok: false,
      error: 'catalogue_missing',
      error_vi: 'Chưa có thư viện truyện One Story a Day. Hãy tải thư viện lên trước.',
    }, 404);
  }
  const url = new URL(request.url);
  const level = url.searchParams.get('level');
  const month = url.searchParams.get('month');
  let status;
  try {
    status = await listPackStatus(env.R2L_MEDIA);
  } catch {
    return json({ ok: false, error: 'storage_error', error_vi: 'Chưa đọc được kho game truyện. Thử lại nhé.' }, 502);
  }
  const stories = [...catalogue.stories.values()]
    .map(publicOsadStory)
    .filter((s) => (!level || String(s.level) === level) && (!month || s.month === month))
    .map((s) => {
      const row = status.get(s.key) || {};
      const out = { ...s, status: row.approved ? 'approved' : row.draft ? 'draft' : 'none' };
      if (row.approved && row.approved_at) out.approved_at = row.approved_at;
      return out;
    });
  return json({ ok: true, stories });
}
