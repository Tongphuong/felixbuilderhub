// The class board for One Story a Day homework (R2L-OSAD-HOMEWORK-PATH, spec 4.7).
//
//   GET /api/admin/classes/{id}/osad-board?week=YYYY-MM-DD   (default: the current Vietnam week)
//     -> { ok, week_start, due_date, weeks:[week_start...], stories:[{task_id, story_key, title, mode, game_ready}],
//          rows:[{code, student_name, stories:{[task_id]:{stations:{pic,boss,fix_mem,say:{best,plays,state}},
//                 video:{status, sub_id?, mark?}}}, listens, owed:[{task_id, story_key, title, week_start}]}],
//          missed:[{task_id, story_key, item, text, answer, kids, of}], summary:{students, passed_all, submitted, unmarked} }
//
// Station states come from the SAME pure function as the kid's week view (stationStates). For a past or future
// week the kid view is evaluated at the week's clamped date (a past week: its due date). `owed` is ALL of the
// kid's owed videos as of today. `missed` text comes from the approved data.json only.
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js. Read-only (media-read).
import { classKv, findClass, json, loadClassStore } from '../../_classes.js';
import {
  classWeekEntries,
  homeworkWeekFor,
  isDateString,
  listGamePackFiles,
  loadOsadAssignments,
  loadOsadCatalogue,
  loadOsadRecord,
  loadWakeStories,
  owedFor,
  weekDueDate,
  weekStartOf,
} from '../../../../lib/read2lead/osad-homework.mjs';
import { gamePackKey, validateGamePack } from '../../../../lib/read2lead/osad-games.mjs';
import { storedTries } from '../../../../lib/read2lead/osad-wake.mjs';
import { resolveNow, vietnamToday } from '../../../../lib/read2lead/osad-listen.mjs';

const MAX_WEEKS = 12;
const MAX_MISSED_ROWS = 6;

async function approvedData(env, storyKey) {
  try {
    const object = await env.R2L_MEDIA.get(gamePackKey(storyKey, 'data.json'));
    if (!object) return null;
    const pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
    return validateGamePack(pack).ok ? pack : null;
  } catch {
    return null;
  }
}

/** text/answer of one missed item from the approved pack, or null when the item does not exist. */
function itemText(pack, item) {
  const quiz = /^quiz\.(\d+)$/.exec(item);
  if (quiz) {
    const q = pack.extra?.quiz?.[Number(quiz[1])];
    return q ? { text: q.q, answer: Array.isArray(q.a) ? q.a[0] : '' } : null;
  }
  const fix = /^fix\.(\d+)\.(\d+)$/.exec(item);
  if (fix) {
    const f = pack.extra?.fix?.[Number(fix[1])]?.[Number(fix[2])];
    return f ? { text: `“${f.fake}” → “${f.word}”`, answer: pack.sentences?.[f.s]?.text ?? '' } : null;
  }
  return null;
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  try {
    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return json({ ok: false, error: 'class_not_found', error_vi: 'Không tìm thấy lớp.' }, 404);
    const kv = classKv(env);
    const today = vietnamToday(resolveNow(context.now));
    const raw = new URL(request.url).searchParams.get('week');
    if (raw && !isDateString(raw)) return json({ ok: false, error: 'validation_failed', error_vi: 'Tuần không hợp lệ.' }, 400);
    const week_start = weekStartOf(raw || today);
    const due_date = weekDueDate(week_start);
    // "Today" for the kid view of that week: the real today clamped into the week (a past week: its due date).
    const clamp = today < week_start ? week_start : today > due_date ? due_date : today;

    const catalogue = await loadOsadCatalogue(env);
    const history = classWeekEntries(await loadOsadAssignments(kv, klass.id));
    const weeks = [...new Set([...history.map((a) => a.week_start), weekStartOf(today)])].sort().reverse().slice(0, MAX_WEEKS);
    const weekEntries = history.filter((a) => a.week_start === week_start);
    const wake = await loadWakeStories(env, klass.id);
    const titleOf = (key) => catalogue?.stories?.get(key)?.title || key;

    // Per-story pack facts: one list() for game_ready, one get() of data.json for the missed texts.
    const packs = new Map();
    for (const key of new Set(weekEntries.map((a) => a.story_key))) {
      const files = await listGamePackFiles(env, key).catch(() => new Set());
      packs.set(key, { ready: files.has('data.json'), data: files.has('data.json') ? await approvedData(env, key) : null });
    }
    const stories = weekEntries.map((a) => ({
      task_id: a.task_id,
      story_key: a.story_key,
      title: titleOf(a.story_key),
      mode: a.mode,
      game_ready: packs.get(a.story_key).ready,
    }));

    const rows = [];
    const counts = new Map(); // `${task_id}|${item}` -> kids
    const playedBy = new Map(); // task_id -> kids with at least one play
    const summary = { students: klass.student_codes.length, passed_all: 0, submitted: 0, unmarked: 0 };
    for (const code of klass.student_codes) {
      const record = await loadOsadRecord(kv, code);
      const codeData = await kv.get(code, { type: 'json' });
      const view = homeworkWeekFor({ assignments: history, record, code, catalogue, today: clamp, wake });
      const cells = {};
      for (const story of view.stories) {
        // R2L-OSAD-SAY-SOLO: the speaking tries of a wake story, only when stored (JSON only, no screen).
        const wakeTries = wake.has(story.story_key) ? storedTries(record.games?.[story.story_key]) : null;
        cells[story.task_id] = {
          ...(wakeTries ? { wake_tries: wakeTries } : {}),
          stations: Object.fromEntries(
            Object.entries(story.stations).map(([name, s]) => [name, { best: s.best, plays: s.plays, state: s.state }]),
          ),
          video: {
            status: story.video.status,
            ...(story.video.sub_id ? { sub_id: story.video.sub_id } : {}),
            ...(story.video.mark ? { mark: story.video.mark } : {}),
          },
        };
      }
      const mine = view.stories;
      if (mine.length) {
        if (mine.every((s) => ['pic', 'boss', 'fix_mem'].every((n) => s.stations[n].state === 'passed'))) summary.passed_all += 1;
        if (mine.every((s) => s.video.status !== 'todo')) summary.submitted += 1;
        summary.unmarked += mine.filter((s) => s.video.status === 'submitted').length;
      }
      for (const story of mine) {
        const games = record.games?.[story.story_key] || {};
        if (Object.values(games).some((g) => Number(g?.plays) >= 1)) {
          playedBy.set(story.task_id, (playedBy.get(story.task_id) || 0) + 1);
          for (const item of record.missed?.[story.story_key] || []) {
            const k = `${story.task_id}|${item}`;
            counts.set(k, (counts.get(k) || 0) + 1);
          }
        }
      }
      rows.push({
        code,
        student_name: codeData?.student_profile?.student_name || codeData?.progress?.student_name || '',
        stories: cells,
        listens: view.listens.count,
        owed: owedFor({ assignments: history, record, code, catalogue, today }).map(({ mode, ...rest }) => rest),
      });
    }

    const missed = [];
    for (const story of stories) {
      const data = packs.get(story.story_key).data;
      if (!data) continue;
      for (const [k, kids] of counts) {
        if (!k.startsWith(`${story.task_id}|`)) continue;
        const item = k.slice(story.task_id.length + 1);
        const text = itemText(data, item);
        if (text) missed.push({ task_id: story.task_id, story_key: story.story_key, item, ...text, kids, of: playedBy.get(story.task_id) || 0 });
      }
    }
    missed.sort((a, b) => b.kids - a.kids || a.task_id.localeCompare(b.task_id) || a.item.localeCompare(b.item));
    return json({
      ok: true,
      week_start,
      due_date,
      weeks,
      stories,
      rows,
      missed: missed.slice(0, MAX_MISSED_ROWS),
      summary,
    });
  } catch (err) {
    return json({ ok: false, error: 'server_error', error_vi: 'Có lỗi hệ thống. Thử lại nhé.', message: err?.message || 'unknown' }, 500);
  }
}
