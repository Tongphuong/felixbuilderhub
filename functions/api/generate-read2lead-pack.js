import { getClientIp, checkCodeRateLimit, recordCodeFailure, rateLimitedResponse } from './_rate-limit.js';
import {
  computeRankLadder,
  isUnlimitedCode,
  loadProgressState,
  PACKS_TO_NEXT_LEVEL,
  spendUse,
  XP_PER_PASSED_PACK,
} from './_read2lead-v2-state.js';
import { reconcileStrandedPack } from './_read2lead-reconcile-stranded.js';
import { assessBookHealth } from '../../src/lib/read2lead-book-health.mjs';
import { bandForReadingLoad, readingLoadOf } from './publish-read2lead-book.js';
import { usesStoryCatalogue, storyCatalogueEnabled, isStoryPack, selectAssignedStory, storyAssignmentPack, storyLessonLink, withStoryRetellRequirement, loadAssignedStory } from '../lib/read2lead/story-catalogue.mjs';

import { isUnfinishedOriginalPack } from '../lib/read2lead/osad-listen.mjs';

const GENERATION_LOCK_STALE_MS = 15 * 60 * 1000;

// Hard cap on how many books we read+assess per assignment request, so a badly
// poisoned pool can't turn one request into an unbounded run of KV reads.
const MAX_HEALTH_ATTEMPTS = 8;

// 0-100: how far the child is through the CURRENT level (passed packs / packs
// required for the next level). null when not computable (L5 has no next level,
// or state is missing) — the backend then defaults to mid-level behavior.
export function levelProgressPercent(progressState, level) {
  const required = Number(PACKS_TO_NEXT_LEVEL[level] || 0);
  if (!required) return null;
  const xp = Number(progressState?.xp_in_level ?? progressState?.xp);
  if (!Number.isFinite(xp) || xp < 0) return null;
  const packsDone = Math.floor(xp / XP_PER_PASSED_PACK);
  return Math.max(0, Math.min(100, Math.round((packsDone / required) * 100)));
}
const BACKEND_CHILD_NAME_RE = /^\p{L}[\p{L}\p{M}]*(?:[ \-'’]\p{L}[\p{L}\p{M}]*)*$/u;

export function onRequestPost(context) {
  return assignRead2LeadPack(context);
}

// The account transaction host admits existing catalogue content first. Its
// server-owned option cannot be enabled by a child's request body. The original
// Pages endpoint retains its existing backend-generation default.
export async function assignRead2LeadPack(context, { allowExternalGeneration = true } = {}) {
  const { request, env } = context;

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return json({ ok: false, error: 'Invalid JSON object' }, 400);
  }
  if (data.website) {
    return json({ ok: false, error: 'Spam detected' }, 400);
  }

  const errors = validate(data);
  if (errors.length) {
    return json({ ok: false, error: 'Validation failed', fields: errors }, 400);
  }

  const accessCode = (data.access_code || '').trim().toUpperCase();
  if (!accessCode) {
    return json({ ok: false, error: 'code_missing', message: 'Vui lòng nhập mã học sinh.' }, 400);
  }

  if (!env.READ2LEAD_CODES) {
    console.error('READ2LEAD_CODES KV binding missing');
    return json({ ok: false, error: 'config_error', message: 'Felixar chưa cấu hình mã. Vui lòng nhắn Zalo Felix.' }, 500);
  }

  const clientIp = getClientIp(request);
  const rl = await checkCodeRateLimit(env.READ2LEAD_CODES, clientIp);
  if (rl.blocked) {
    return rateLimitedResponse(rl.retryAfter);
  }

  let codeData = await env.READ2LEAD_CODES.get(accessCode, { type: 'json' });
  if (!codeData) {
    await recordCodeFailure(env.READ2LEAD_CODES, clientIp);
    return json({ ok: false, error: 'code_not_found', message: 'Mã không tồn tại. Kiểm tra lại hoặc nhắn Zalo Felix.' }, 403);
  }

  // A finished-but-stranded pack (1502dd6 outage / old manual-save funnel)
  // must not block a kid from creating their next pack — finish its save
  // from the kid's own recorded work before evaluating the gate.
  ({ codeData } = await reconcileStrandedPack({ env, accessCode, codeData }));

  const availabilityError = checkCodeAvailability(codeData);
  if (availabilityError) return availabilityError;

  const progressState = await loadProgressState(env, accessCode, codeData);
  const progress = normalizeProgress(codeData, progressState);
  const profileError = checkStudentProfile(progress);
  if (profileError) return profileError;
  const selectionAccount = codeData;
  const originalPack = progress.current_pack = await withStoryRetellRequirement(env, codeData, progress.current_pack);
  const support = data.easier_from_pack !== undefined;
  const automatic = data.collection === 'auto';
  let supportLevel;
  if (support) {
    if (originalPack?.support_from_pack === data.easier_from_pack) {
      return assignedResponse(accessCode, originalPack, progress);
    }
    if (!originalPack || originalPack.pack_id !== data.easier_from_pack || originalPack.status === 'generation_in_progress') {
      return json({ok:false,error:'assignment_changed',message:'Bài đang học đã thay đổi. Con mở lại góc đọc sách nhé.'},409);
    }
    const level = /^L[0-5]$/.test(originalPack.level) ? Number(originalPack.level.slice(1)) : Number(progress.current_level.slice(1));
    if (level === 0) return json({ok:false,error:'easier_unavailable',message:'Đây là cấp đầu tiên rồi. Con giữ truyện này và nghe lại từng phần nhé.'},409);
    supportLevel = 'L' + (level - 1);
    // Only an in-memory proposal until selection succeeds. Failure keeps the
    // original account, answers and resume target intact.
    codeData = {...codeData,story_pack_history:{...(codeData.story_pack_history||{}),
      [originalPack.pack_id]:{...originalPack,paused_at:new Date().toISOString()}}};
    progress.current_pack = null;
  }
  // A pinned story remains resumable even if the active catalogue is changed.
  if (isStoryPack(progress.current_pack) && (progress.current_pack.status === 'story_in_progress' ||
      (progress.current_pack.picture_retell_required === true && progress.current_pack.story_session?.picture_retell_complete !== true))) {
    return assignedResponse(accessCode, progress.current_pack, progress);
  }
  // R2L-XMAS-OSAD: the automatic path never starts anything NEW. No original
  // (StoryWeaver) book, and no catalogue Minny lesson: the daily story is the
  // teacher's homework, or the One Story a Day library. Only an already-pinned
  // story (resumed above, e.g. Sky) may still be finished. An unfinished
  // original-book pack is archived (history, parent list and balance kept) and
  // the child gets the existing "no story" answer, which home turns into the
  // homework/library state.
  if (automatic) {
    if (support) {
      return json({ok:false,error:'easier_unavailable',message:'Con giữ truyện này và nghe lại từng phần nhé.'},409);
    }
    const stored = codeData.progress?.current_pack;
    let retired = false;
    if (isUnfinishedOriginalPack(stored)) {
      const history = {...(codeData.story_pack_history||{}), [stored.pack_id]:{...stored,paused_at:new Date().toISOString()}};
      await env.READ2LEAD_CODES.put(accessCode,JSON.stringify({...codeData,story_selection:null,story_pack_history:history,
        progress:{...(codeData.progress||{}),current_pack:null}}));
      retired = true;
    }
    // The account host rolls back every write behind a 5xx answer, so the answer that
    // carries the archive is a 409 (same error code and message; home matches the text).
    return json({ ok: false, error: 'account_generation_job_not_integrated',
      message: 'Chưa có truyện phù hợp lúc này. Bài đã lưu của con vẫn còn. Con quay lại sau nhé.',
      ...(retired ? { original_pack_retired: true } : {}) }, retired ? 409 : 503);
  }
  // Collection selection must never discard an unfinished old lesson, including
  // adult QA/shared accounts that historically allow unrestricted generation.
  const requireReviewBeforeNextPack = data.collection !== undefined
    || env.R2L_CONTENT_SOURCE === 'combined' || shouldRequireReviewBeforeNextPack(codeData);
  if (currentPackBlocksGeneration(progress.current_pack, requireReviewBeforeNextPack)) {
    const isGenerating = progress.current_pack.status === 'generation_in_progress';
    const errorCode = isGenerating ? 'generation_in_progress' : 'previous_pack_needs_review';
    const message = isGenerating
      ? 'Felixar đang tạo bài cho con. Vui lòng đợi thêm một chút, đừng bấm tạo lại.'
      : 'Bài của con sắp xong rồi! Con cần hoàn thành bài cũ trước khi mở bài mới nhé!';
    const lessonLink = isGenerating
      ? null
      : `/read2lead/lesson?code=${encodeURIComponent(accessCode)}&pack_id=${encodeURIComponent(progress.current_pack.pack_id)}`;
    return json(
      {
        ok: false,
        error: errorCode,
        message,
        ...(lessonLink ? { lesson_link: lessonLink } : {}),
        review_link: `/ho-so?code=${encodeURIComponent(accessCode)}`,
        current_pack: publicPack(progress.current_pack),
        progress: publicProgress(progress),
      },
      409,
    );
  }

  const interests = (data.interests || '').toString().trim().slice(0, 120);
  const topic = (data.topic || '').toString().trim().slice(0, 60);
  const levelForPack = supportLevel || normalizeKidLevel(progress.current_level);
  if (automatic) allowExternalGeneration = false;
  let reviewReference;
  const assignStory = async (loaded, reviewOnly=false) => {
    const pack = {...storyAssignmentPack(loaded,levelForPack),...(reviewOnly?{review_only:true}:{})};
    if(support)pack.support_from_pack=originalPack.pack_id;
    const history={...(codeData.story_pack_history||{})};
    if(originalPack?.pack_id)history[originalPack.pack_id]=codeData.story_pack_history?.[originalPack.pack_id]||originalPack;
    const nextProgress={...(codeData.progress||{}),...progress,current_pack:pack,packs_created:(progress.packs_created||0)+1};
    await env.READ2LEAD_CODES.put(accessCode,JSON.stringify({...codeData,story_selection:null,story_pack_history:history,progress:nextProgress}));
    return assignedResponse(accessCode,pack,nextProgress);
  };
  if (usesStoryCatalogue(env,data.collection)||(automatic&&storyCatalogueEnabled(env))) {
    let loaded;
    try {
      if(!storyCatalogueEnabled(env))throw Object.assign(new Error('story_catalogue_unavailable'),{code:'story_catalogue_unavailable'});
      loaded=await selectAssignedStory(env,codeData,levelForPack);
    } catch(error) {
      if(error.code==='story_selection_pending') {
        await env.READ2LEAD_CODES.put(accessCode,JSON.stringify({...selectionAccount,story_selection:error.cursor}));
        return json({ok:true,status:'selecting',message:'Đang tìm truyện phù hợp cho con…'},202);
      }
      reviewReference=error.reviewReference;
      if(!automatic)return json({ok:false,error:error.code||'story_catalogue_unavailable',message:'Truyện đang được chuẩn bị. Con có thể quay lại bài đã lưu nhé.'},409);
    }
    if(loaded)return assignStory(loaded);
  }
  // R2L-XMAS-OSAD (Phuong: "never hand out the old books again"): on a combined host NO collection value
  // (none, 'read2lead', anything else) may start a NEW original book or backend-generated lesson.
  // Resuming/reviewing an assigned pack (handled above) and the explicit story collection are unchanged.
  // Exception: the founder's isolated adult QA host (R2L_PRIVATE_QA='adult-isolated', a server-set env the
  // ordinary child host deletes) keeps the old books so the original lesson flow stays testable.
  if (env.R2L_CONTENT_SOURCE === 'combined' && env.R2L_PRIVATE_QA !== 'adult-isolated') return noStoryResponse();
  const useBookPool = (await loadBookLevels(env)).has(bandForLevel(levelForPack));
  if (!useBookPool && automatic && reviewReference) return assignStory(await loadAssignedStory(env,codeData,reviewReference),true);
  if (!useBookPool && allowExternalGeneration !== true) {
    return json({ ok: false, error: 'account_generation_job_not_integrated',
      message: 'Chưa có truyện phù hợp lúc này. Bài đã lưu của con vẫn còn. Con quay lại sau nhé.' }, 503);
  }
  const backendUrl = env.READ2LEAD_BACKEND_URL;
  const backendSecret = env.READ2LEAD_BACKEND_SECRET;
  if (!useBookPool && !backendUrl) {
    return json({ ok: false, error: 'backend_not_configured', message: 'Backend chưa cấu hình.' }, 500);
  }
  if (!useBookPool && !backendSecret) {
    return json({ ok: false, error: 'backend_auth_not_configured', message: 'Backend chưa cấu hình bảo mật.' }, 500);
  }
  // Preserve the pinned story package when returning to the existing book pool.
  // Both lesson APIs already resolve this archive; no new account field is needed.
  if (progress.current_pack?.pack_id) {
    codeData = { ...codeData, story_pack_history: {
      ...(codeData.story_pack_history || {}),
      [progress.current_pack.pack_id]: progress.current_pack,
    } };
  }
  const lockCreatedAt = new Date().toISOString();
  const pendingPackId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const pendingPack = {
    pack_id: pendingPackId,
    status: 'generation_in_progress',
    created_at: lockCreatedAt,
    topic: topic || '',
    story_title: 'Đang tạo bài Read2Lead',
    level: levelForPack,
    ...(support ? {support_from_pack:originalPack.pack_id} : {}),
  };
  const lockedProgress = {
    ...progress,
    current_level: support ? progress.current_level : levelForPack,
    current_pack: pendingPack,
  };
  if (!support) await env.READ2LEAD_CODES.put(
    accessCode,
    JSON.stringify({
      ...codeData,
      student_profile: {
        ...(codeData.student_profile || {}),
        student_name: progress.student_name,
        age: progress.age,
        level: levelForPack,
        child_gender: progress.child_gender,
      },
      progress: lockedProgress,
    }),
  );

  try {
    if (useBookPool) {
      try {
        return await assignBookPack({
          env,
          accessCode,
          codeData,
          progress,
          lockedProgress,
          pendingPack,
          levelForPack,
          previousPack: originalPack,
          support,
          strictLevel: automatic,
        });
      } catch (err) {
        if(automatic&&err?.code==='book_pool_exhausted') {
          try {
            if(reviewReference)return await assignStory(await loadAssignedStory(env,codeData,reviewReference),true);
            return await assignBookPack({env,accessCode,codeData,progress,lockedProgress,pendingPack,levelForPack,previousPack:originalPack,support,strictLevel:true,reviewOnly:true});
          } catch(reviewError) {err=reviewError;}
        }
        console.error('Book assignment failed:', err?.name || 'BookAssignmentError');
        if (!support) await clearGenerationLock(env.READ2LEAD_CODES, accessCode, pendingPackId);
        return json(
          {
            ok: false,
            error: err?.code || 'book_unavailable',
            message: support ? 'Chưa có truyện dễ hơn phù hợp. Bài đã lưu vẫn còn; con giữ truyện này và nghe lại nhé.' : err?.publicMessage || 'Chưa mở được truyện mới. Con thử lại sau một chút nhé.',
          },
          err?.status || 503,
        );
      }
    }

    const reviewUrl = `${new URL(request.url).origin}/ho-so?code=${encodeURIComponent(accessCode)}`;
    // Challenge dial uses LIFETIME points, never season RP: the W2R ladder
    // soft-resets each season, and pack difficulty must not drop with it.
    const lifetimeRp = progressState?.lifetime_rp ?? progressState?.rank_points;
    const rankPoints = Number.isFinite(Number(lifetimeRp))
      ? Math.max(0, Math.floor(Number(lifetimeRp)))
      : (() => {
        const rankLadder = computeRankLadder(progressState);
        return Number.isFinite(Number(rankLadder?.rank_points))
          ? Math.max(0, Math.floor(Number(rankLadder.rank_points)))
          : null;
      })();
    const upstreamRequestBody = {
      child_name: progress.student_name,
      age: progress.age,
      level: levelForPack,
      child_gender: progress.child_gender,
      interests: interests || undefined,
      topic: topic || undefined,
      review_url: reviewUrl,
    };
    if (rankPoints != null) {
      upstreamRequestBody.rank_points = rankPoints;
    }
    // In-level difficulty ramp (W2R backend leg): tell the generator how far the
    // child is through the CURRENT level so pack language ramps early→mid→late
    // instead of staying flat for 5-35 packs. Old backends ignore the field.
    const levelProgress = levelProgressPercent(progressState, levelForPack);
    if (levelProgress != null) {
      upstreamRequestBody.level_progress_percent = levelProgress;
    }
    const upstream = await fetch(`${backendUrl}/generate-async-v2`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Read2Lead-Secret': backendSecret,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify(upstreamRequestBody),
    });
    if (!upstream.ok) {
      await clearGenerationLock(env.READ2LEAD_CODES, accessCode, pendingPackId);
      const body = await upstream.json().catch(() => ({ ok: false, error: 'backend_error' }));
      return json(mapBackendGenerateError(body), upstream.status);
    }

    const upstreamBody = await upstream.json();
    if (upstreamBody.ok && upstreamBody.pack?.schema_version === 2) {
      const finalPack = buildFinalV2Pack({
        pendingPack,
        pack: upstreamBody.pack,
        createdAt: new Date().toISOString(),
      });
      const nextProgress = {
        ...lockedProgress,
        current_pack: finalPack,
        packs_created: (progress.packs_created || 0) + 1,
      };
      const updatedCode = {
        ...codeData,
        student_profile: {
          ...(codeData.student_profile || {}),
          student_name: progress.student_name,
          age: progress.age,
          level: finalPack.level,
          child_gender: progress.child_gender,
        },
        progress: nextProgress,
        uses_remaining: spendUse(codeData),
        last_used_at: finalPack.created_at.slice(0, 10),
      };
      await env.READ2LEAD_CODES.put(accessCode, JSON.stringify(updatedCode));

      return json({
        ok: true,
        status: 'done',
        pack_id: finalPack.pack_id,
        topic: finalPack.topic,
        story_title: finalPack.story_title,
        child_name: progress.student_name,
        review_link: `/ho-so?code=${encodeURIComponent(accessCode)}`,
        lesson_link: `/read2lead/lesson?code=${encodeURIComponent(accessCode)}&pack_id=${encodeURIComponent(finalPack.pack_id)}`,
        current_pack: publicPack(finalPack),
        progress: publicProgress(nextProgress),
        level: finalPack.level,
      });
    }

    if (!upstreamBody.ok || !upstreamBody.task_id) {
      await clearGenerationLock(env.READ2LEAD_CODES, accessCode, pendingPackId);
      return json({ ok: false, error: 'backend_invalid_response' }, 502);
    }

    const pendingPackWithTaskId = {
      ...pendingPack,
      task_id: upstreamBody.task_id,
    };
    const lockedProgressWithTaskId = {
      ...lockedProgress,
      current_pack: pendingPackWithTaskId,
    };
    const lockedWithTaskId = {
      ...codeData,
      student_profile: {
        ...(codeData.student_profile || {}),
        student_name: progress.student_name,
        age: progress.age,
        level: levelForPack,
        child_gender: progress.child_gender,
      },
      progress: lockedProgressWithTaskId,
    };
    await env.READ2LEAD_CODES.put(accessCode, JSON.stringify(lockedWithTaskId));

    return json({
      ok: true,
      task_id: upstreamBody.task_id,
      status: 'pending',
      current_pack: publicPack(pendingPackWithTaskId),
      progress: publicProgress(lockedProgressWithTaskId),
      level: levelForPack,
    });
  } catch (err) {
    console.error('Backend call failed:', err.message);
    await clearGenerationLock(env.READ2LEAD_CODES, accessCode, pendingPackId);
    return json({ ok: false, error: 'backend_unavailable', message: 'Backend không phản hồi. Thử lại sau.' }, 502);
  }
}


export function parseBookLevels(raw) {
  const allowed = new Set(['L0', 'L1', 'L2', 'L3', 'L4']);
  return new Set(
    String(raw || '')
      .split(',')
      .map((value) => value.trim().toUpperCase())
      .filter((value) => allowed.has(value)),
  );
}

export async function loadBookLevels(env) {
  const configured = parseBookLevels(env.READ2LEAD_BOOK_LEVELS);
  if (configured.size || !env.READ2LEAD_CODES) return configured;
  const stored = await env.READ2LEAD_CODES.get('config:book_levels', { type: 'json' });
  return parseBookLevels(Array.isArray(stored) ? stored.join(',') : stored);
}

// R2L-PAGE-BANDS: kids are served books by PAGE COUNT band, not StoryWeaver
// text level (SPEC_R2L_PAGE_BANDS.md). The five book_index:<L> lists hold
// page-count bands; this maps a kid's learning level onto a shelf. Normalizes
// untrusted level values (admin-typed profiles) so a kid can never fall off
// the shelf map: unknown -> L1's band, L5 -> the longest band.
const BOOK_BAND_LEVELS = new Set(['L0', 'L1', 'L2', 'L3', 'L4']);
const KID_LEVELS = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5']);

// Kid levels come from admin-typed profiles — nothing upstream validates
// them, and a lowercase 'l2' used to 503 deep in the pack path. Normalize
// once at entry; unknown values fall back to L1.
export function normalizeKidLevel(level) {
  const normalized = String(level || '').trim().toUpperCase();
  return KID_LEVELS.has(normalized) ? normalized : 'L1';
}

export function bandForLevel(level) {
  const normalized = String(level || '').trim().toUpperCase();
  if (normalized === 'L5') return 'L4';
  return BOOK_BAND_LEVELS.has(normalized) ? normalized : 'L1';
}

// Shelf order, for asking "is this book graded harder than the shelf it was drawn from?".
const BAND_ORDER = ['L0', 'L1', 'L2', 'L3', 'L4'];

export function selectUnreadBook(
  rawIndex,
  completedBooks = [],
  currentBook = '',
  random = Math.random,
) {
  if (!Array.isArray(rawIndex)) return null;
  const completed = new Set(
    (Array.isArray(completedBooks) ? completedBooks : []).map((value) => String(value)),
  );
  if (currentBook) completed.add(String(currentBook));
  const unread = [...new Set(
    rawIndex
      .map((value) => String(value || '').trim())
      .filter((value) => /^book_[0-9]+$/.test(value)),
  )].filter((slug) => !completed.has(slug));
  if (!unread.length) return null;
  const roll = Number(random());
  const index = Number.isFinite(roll)
    ? Math.min(unread.length - 1, Math.max(0, Math.floor(roll * unread.length)))
    : 0;
  return unread[index];
}

function bookSlugFromPack(pack) {
  return (
    pack?.book_slug
    || pack?.review_context?.book_slug
    || pack?.pack?.book_slug
    || pack?.pack_json?.book_slug
    || ''
  );
}

class BookPoolError extends Error {
  constructor(code, publicMessage, status = 503) {
    super(code);
    this.name = 'BookPoolError';
    this.code = code;
    this.publicMessage = publicMessage;
    this.status = status;
  }
}

// --- Book-pool quarantine (lightweight, optional-fail) ---------------------
// A book that fails the finishability gate is remembered per level so we skip it
// cheaply (before any `book:<slug>` read) on the next request, and so ops can see
// which books are broken. Quarantine is only an optimization — the gate re-checks
// every assignment — so a republished-clean book self-heals once its slug leaves
// the set. We quarantine only HARD (unfinishable) failures; a cosmetically-flawed
// but finishable book is never quarantined (it stays available as a last resort).

const QUARANTINE_KEY_PREFIX = 'book_quarantine:';

async function loadQuarantine(env, level) {
  try {
    const stored = await env.READ2LEAD_CODES.get(QUARANTINE_KEY_PREFIX + level, { type: 'json' });
    if (stored && typeof stored === 'object') return new Set(Object.keys(stored));
  } catch (err) {
    console.warn('quarantine_load_failed', level, err?.message || err);
  }
  return new Set();
}

async function quarantineBook(env, level, slug, reasons, now) {
  try {
    const key = QUARANTINE_KEY_PREFIX + level;
    const stored = (await env.READ2LEAD_CODES.get(key, { type: 'json' })) || {};
    stored[slug] = { at: now, reasons: reasons.map((reason) => reason.code) };
    await env.READ2LEAD_CODES.put(key, JSON.stringify(stored));
    console.warn('book_quarantine', JSON.stringify({ slug, level, reasons: stored[slug].reasons }));
  } catch (err) {
    // Never block a student on quarantine bookkeeping.
    console.warn('quarantine_write_failed', level, slug, err?.message || err);
  }
}

async function assignBookPack({
  env,
  accessCode,
  codeData,
  progress,
  lockedProgress,
  pendingPack,
  levelForPack,
  previousPack,
  support = false,
  strictLevel = false,
  reviewOnly = false,
}) {
  const band = bandForLevel(levelForPack);
  let rawIndex = await env.READ2LEAD_CODES.get('book_index:' + band, { type: 'json' });
  if (!Array.isArray(rawIndex)) {
    throw new BookPoolError(
      'book_pool_unavailable',
      'Kho truyện đang được cập nhật. Con thử lại sau một chút nhé.',
    );
  }
  if(reviewOnly)rawIndex=rawIndex.filter(slug=>(codeData.completed_books||[]).includes(slug));
  const rng = typeof env.RNG === 'function' ? env.RNG : Math.random;
  const previousSlug = reviewOnly ? '' : bookSlugFromPack(previousPack);
  const now = new Date().toISOString();
  const quarantined = await loadQuarantine(env, band);
  const excluded = new Set();
  let chosen = null;          // { slug, pack } — a fully healthy book, in-band
  let softFallback = null;    // { slug, pack, reasons } — finishable but cosmetically flawed
  let mishelved = null;       // { slug, pack, graded } — healthy, but grades harder than the shelf

  // Keep drawing unread, un-quarantined books until we find a healthy one (or run
  // out). Quarantined + already-excluded slugs are filtered out of selection, so
  // known-bad books aren't even re-read. Cosmetically-flawed books are set aside
  // as a last resort but we keep looking for a clean one first.
  for (let attempt = 0; attempt < MAX_HEALTH_ATTEMPTS; attempt += 1) {
    const slug = selectUnreadBook(
      rawIndex,
      [...(reviewOnly?[]:(codeData.completed_books || [])), ...excluded, ...quarantined],
      previousSlug,
      rng,
    );
    if (!slug) break;
    const candidatePack = await env.READ2LEAD_CODES.get('book:' + slug, { type: 'json' });
    const health = assessBookHealth(candidatePack, { now, expectedSlug: slug });

    // The shelf is a promise about reading load, so re-grade the book we actually drew and hold
    // it to that promise. Stale shelving is what handed an L0 child a 206-word book: the old
    // alarm compared page count against a band derived from page count, which is tautological,
    // and only warned.
    //
    // This grading runs BEFORE any health branching, deliberately. Health and difficulty are
    // independent axes: a book can be too hard for the child AND have a stray doubled word, and
    // if the grade only ran on spotless books, that book would skip the check entirely and be
    // kept as the cosmetic fallback — which is served in preference to everything below it. The
    // too-hard book would reach the child through the hole in the guard meant to stop it.
    const load = readingLoadOf(candidatePack);
    const graded = bandForReadingLoad(load);
    const tooHard = Boolean(graded) && BAND_ORDER.indexOf(graded) > BAND_ORDER.indexOf(band);

    if (health.ok && !tooHard) {
      chosen = { slug, pack: candidatePack };
      break;
    }

    excluded.add(slug);

    if (tooHard && health.hardOk && candidatePack) {
      // Finishable, but harder than the shelf claims. Keep the gentlest one as a LAST resort: a
      // stale shelf must never cost a child their lesson (before a reindex, most of a shelf can
      // grade over), and serving a too-hard book is what happens today anyway — so this is never
      // worse. It ranks below softFallback, because a book at the child's level with a cosmetic
      // blemish beats a book they cannot read.
      console.warn('book_band_mismatch', JSON.stringify({ slug, shelf: band, graded, ...load }));
      if (!mishelved || BAND_ORDER.indexOf(graded) < BAND_ORDER.indexOf(mishelved.graded)) {
        mishelved = { slug, pack: candidatePack, graded };
      }
      continue;
    }

    if (health.hardOk && candidatePack) {
      // Finishable and in-band, only cosmetic defects — remember the first one, keep hunting.
      if (!softFallback) softFallback = { slug, pack: candidatePack, reasons: health.reasons };
    } else {
      // Genuinely unfinishable — quarantine so we skip it cheaply next time.
      await quarantineBook(env, band, slug, health.reasons, now);
    }
  }

  if (!chosen && softFallback) {
    // Don't strand the child: serve the least-bad finishable book and flag it. A book at the
    // child's level with a cosmetic blemish beats a book they cannot read, so this outranks
    // the mis-shelved fallback below.
    console.warn('book_pool_degraded', JSON.stringify({
      slug: softFallback.slug,
      level: levelForPack,
      reasons: softFallback.reasons.map((reason) => reason.code),
    }));
    chosen = { slug: softFallback.slug, pack: softFallback.pack };
  }

  if (!chosen && mishelved && !strictLevel) {
    // Every healthy book on this shelf grades too hard — the shelf itself is stale and wants a
    // reindex. Serve the gentlest of them rather than failing the child, and say so loudly.
    console.warn('book_shelf_stale', JSON.stringify({
      slug: mishelved.slug,
      shelf: band,
      graded: mishelved.graded,
    }));
    chosen = { slug: mishelved.slug, pack: mishelved.pack };
  }

  if (!chosen) {
    // Distinguish "child has read every book" from "unread books exist but are all
    // broken (failed this pass or already quarantined)". The probe ignores the
    // quarantine + per-pass exclusions and only respects what the child has
    // actually completed, so a fully-quarantined pool reports needs_repair (a
    // human signal), not the misleading "you've read them all" message.
    const hasUnreadBooks = Boolean(selectUnreadBook(
      rawIndex,
      codeData.completed_books || [],
      previousSlug,
      () => 0,
    ));
    if (!hasUnreadBooks) {
      // No unread books remain at this level at all.
      throw new BookPoolError(
        'book_pool_exhausted',
        'Con đã đọc hết truyện ở cấp này rồi. Felix sẽ mở thêm truyện mới sớm nhé.',
        409,
      );
    }
    // Unread books existed but every one is unfinishable — needs a human fix.
    throw new BookPoolError(
      'book_pool_needs_repair',
      'Felix đang chỉnh lại truyện ở cấp này. Con quay lại sau một chút nhé.',
      409,
    );
  }

  const slug = chosen.slug;
  const storedPack = chosen.pack;

  const finalPack = buildFinalV2Pack({
    pendingPack: {...pendingPack,...(reviewOnly?{review_only:true}:{})},
    pack: storedPack,
    createdAt: new Date().toISOString(),
  });
  const nextProgress = {
    ...lockedProgress,
    current_pack: finalPack,
    packs_created: (progress.packs_created || 0) + 1,
  };
  await env.READ2LEAD_CODES.put(
    accessCode,
    JSON.stringify({
      ...codeData,
      story_selection:null,
      student_profile: support || reviewOnly ? codeData.student_profile : {
        ...(codeData.student_profile || {}),
        student_name: progress.student_name,
        age: progress.age,
        level: finalPack.level,
        child_gender: progress.child_gender,
      },
      progress: nextProgress,
      uses_remaining: reviewOnly ? codeData.uses_remaining : spendUse(codeData),
      last_used_at: finalPack.created_at.slice(0, 10),
    }),
  );

  return json({
    ok: true,
    status: 'done',
    pack_id: finalPack.pack_id,
    topic: finalPack.topic,
    story_title: finalPack.story_title,
    child_name: progress.student_name,
    review_link: '/ho-so?code=' + encodeURIComponent(accessCode),
    lesson_link: '/read2lead/lesson?code=' + encodeURIComponent(accessCode)
      + '&pack_id=' + encodeURIComponent(finalPack.pack_id) + (finalPack.review_only?'&review=1':''),
    current_pack: publicPack(finalPack),
    progress: publicProgress(nextProgress),
    level: finalPack.level,
  });
}

function validate(data) {
  const errors = [];
  if (data.easier_from_pack !== undefined && (data.collection !== 'auto' || typeof data.easier_from_pack !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.easier_from_pack))) errors.push('easier_from_pack');
  if (data.collection !== undefined && !['read2lead', 'one-story-a-day', 'auto'].includes(data.collection)) {
    errors.push('collection');
  }
  return errors;
}

function checkStudentProfile(progress) {
  if (!progress.student_name) {
    return json({ ok: false, error: 'student_profile_missing', message: 'Tên của con chưa được lưu. Con nhờ ba mẹ hoặc Coach Felix kiểm tra lại link nhé.' }, 400);
  }
  if (!isValidBackendChildName(progress.student_name)) {
    return json(
      {
        ok: false,
        error: 'student_name_invalid',
        message:
          'Tên của con cần được kiểm tra lại. Con nhờ ba mẹ hoặc Coach Felix giúp nhé.',
      },
      400,
    );
  }
  if (!Number.isFinite(progress.age) || progress.age < 5 || progress.age > 14) {
    return json({ ok: false, error: 'student_age_missing', message: 'Mã này chưa có tuổi học sinh. Vào admin/codes để cập nhật tuổi con trước khi tạo bài.' }, 400);
  }
  if (!['boy', 'girl'].includes(progress.child_gender)) {
    return json({ ok: false, error: 'student_gender_missing', message: 'Mã này chưa có giới tính học sinh. Vào admin/codes để cập nhật trước khi tạo bài.' }, 400);
  }
  return null;
}

function checkCodeAvailability(codeData) {
  // Unlimited (test) codes never run out of uses. Expiry is still enforced for them:
  // it is the only time-based kill switch on a code that has no credit ceiling, so a
  // leaked test code cannot generate for ever — an admin bumps the date to keep one
  // alive. (Buffet's call, 2026-07-13; the reported bug was exhausted uses, not expiry.)
  if (codeData.expires_at) {
    const today = new Date().toISOString().slice(0, 10);
    if (codeData.expires_at < today) {
      return json({ ok: false, error: 'code_expired', message: 'Mã đã hết hạn. Vui lòng liên hệ Felix qua Zalo để gia hạn.' }, 403);
    }
  }

  if (!isUnlimitedCode(codeData) && (codeData.uses_remaining ?? 0) <= 0) {
    return json({ ok: false, error: 'code_exhausted', message: 'Mã đã hết lượt. Vui lòng liên hệ Felix qua Zalo để gia hạn.' }, 403);
  }
  return null;
}

function normalizeProgress(codeData, progressState = null) {
  const profile = codeData.student_profile || {};
  const progress = codeData.progress || {};
  const reviewHistory = Array.isArray(progress.review_history) ? progress.review_history : [];
  return {
    student_name: profile.student_name || progressState?.student_name || progress.student_name || '',
    age: Number.isFinite(profile.age) ? profile.age : (Number.isFinite(progress.age) ? progress.age : null),
    child_gender: profile.child_gender || progress.child_gender || '',
    current_level: normalizeKidLevel(progressState?.current_level || earnedCurrentLevel(progress, reviewHistory)),
    packs_created: progress.packs_created || 0,
    completed_packs: progress.completed_packs || reviewHistory.length || 0,
    weekly_completed_count: progress.weekly_completed_count || 0,
    weekly_key: progress.weekly_key || '',
    streak_days: progress.streak_days || 0,
    last_activity_at: progress.last_activity_at || null,
    last_level_recommendation: progress.last_level_recommendation || 'stay',
    current_pack: progress.current_pack || null,
    review_history: reviewHistory,
  };
}

function isPackReviewed(pack) {
  return ['reviewed_pass', 'reviewed_retry', 'reviewed_pass_web', 'reviewed_retry_web', 'reviewed_pass_web_v2'].includes(pack.status);
}

function shouldRequireReviewBeforeNextPack(codeData) {
  return !(codeData.is_test === true || codeData.is_shared === true);
}

function currentPackBlocksGeneration(pack, requireReviewBeforeNextPack = true) {
  if (!pack) return false;

  if (pack.status !== 'generation_in_progress') {
    if (!isV2Pack(pack)) return false;
    return requireReviewBeforeNextPack && !isPackReviewed(pack);
  }

  const startedAt = Date.parse(pack.created_at || '');
  if (!Number.isFinite(startedAt)) return false;
  return Date.now() - startedAt < GENERATION_LOCK_STALE_MS;
}

function isV2Pack(pack) {
  return Boolean(
    pack?.schema_version === 2 ||
      pack?.review_context?.schema_version === 2 ||
      pack?.pack?.schema_version === 2 ||
      pack?.pack_json?.schema_version === 2,
  );
}

function earnedCurrentLevel(progress, reviewHistory = []) {
  const completedPacks = numberOrZero(progress.completed_packs) || reviewHistory.length;
  if (completedPacks > 0 && ['L1', 'L2', 'L3'].includes(progress.current_level)) {
    return progress.current_level;
  }
  return 'L1';
}

function buildFinalV2Pack({ pendingPack, pack, createdAt }) {
  return {
    ...pendingPack,
    status: 'awaiting_review',
    created_at: createdAt,
    topic: pack.topic || pendingPack.topic || '',
    story_title: pack.story?.title || pack.story_title || 'Read2Lead V2 Mission',
    // The child drew this book from their own shelf, so the pack reports THAT lane. It used to
    // prefer the book's StoryWeaver tag — a different axis entirely — and that tag rides into
    // review_history and out to the parent's "Truyện đã đọc" list. It is why a parent saw
    // "Cấp 4" under an L0 child. The book's own tag is kept, just not as the child's level.
    level: pendingPack.level || pack.level,
    book_level: pack.level || null,
    schema_version: 2,
    review_context: pack,
  };
}

async function clearGenerationLock(kv, accessCode, pendingPackId) {
  const current = await kv.get(accessCode, { type: 'json' });
  if (!current?.progress?.current_pack || current.progress.current_pack.pack_id !== pendingPackId) return;

  await kv.put(
    accessCode,
    JSON.stringify({
      ...current,
      progress: {
        ...current.progress,
        current_pack: null,
      },
    }),
  );
}

function publicPack(pack) {
  if (!pack) return null;
  return {
    pack_id: pack.pack_id,
    review_only:pack.review_only===true,
    status: pack.status,
    topic: pack.topic,
    story_title: pack.story_title,
    level: pack.level,
    schema_version: pack.schema_version || pack.review_context?.schema_version || null,
  };
}

function noStoryResponse(status = 503, extra = {}) {
  return json({ ok: false, error: 'account_generation_job_not_integrated',
    message: 'Chưa có truyện phù hợp lúc này. Bài đã lưu của con vẫn còn. Con quay lại sau nhé.', ...extra }, status);
}

function assignedResponse(accessCode, pack, progress) {
  return json({ok:true,status:'done',pack_id:pack.pack_id,story_title:pack.story_title,
    current_pack:publicPack(pack),child_name:progress.student_name,topic:pack.topic,level:pack.level,
    lesson_link:isStoryPack(pack)?storyLessonLink(accessCode,pack):`/read2lead/lesson?code=${encodeURIComponent(accessCode)}&pack_id=${encodeURIComponent(pack.pack_id)}${pack.review_only?'&review=1':''}`,
    progress:publicProgress(progress)});
}

function publicProgress(progress) {
  return {
    student_name: progress.student_name,
    current_level: progress.current_level,
    completed_packs: progress.completed_packs || 0,
    weekly_completed_count: progress.weekly_completed_count || 0,
    streak_days: progress.streak_days || 0,
    last_activity_at: progress.last_activity_at || null,
    last_level_recommendation: progress.last_level_recommendation || 'stay',
    current_pack: publicPack(progress.current_pack),
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function isValidBackendChildName(name) {
  const trimmed = String(name || '').normalize('NFC').trim();
  return trimmed.length > 0 && trimmed.length <= 50 && BACKEND_CHILD_NAME_RE.test(trimmed);
}

function mapBackendGenerateError(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'backend_error' };
  if (body.error === 'Invalid child_name') {
    return {
      ...body,
      error: 'student_name_invalid',
      message:
        'Tên của con cần được kiểm tra lại. Con nhờ ba mẹ hoặc Coach Felix giúp nhé.',
    };
  }
  return body;
}
