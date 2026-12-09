// The class's One Story a Day week (R2L-OSAD-HOMEWORK-PATH, spec 4.7).
//
//   GET  /api/admin/classes/{id}/osad-week?week=YYYY-MM-DD
//     -> {ok, week_start, due_date, stories:[{task_id, story_key, mode}]}   (the class entries of that week)
//        Default week: next Monday when today (Vietnam) is Friday..Sunday, otherwise this week's Monday.
//   POST /api/admin/classes/{id}/osad-week   JSON {week_start, stories:[{story_key, mode}]}
//     -> {ok, week_start, due_date, stories, kept}
//        400 validation_failed (error_vi) | invalid_json, 404 class_not_found.
//
// The POST upserts that week: a story already in the week keeps its task_id and assigned_at (its `codes` become
// the union with the class's student_codes, its mode is updated); a new story gets a new task_id; a story no
// longer chosen is removed UNLESS a kid has a submission for its task_id, then it is kept and listed in `kept`.
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
import { classKv, findClass, json, loadClassStore, normalizeCode } from '../../_classes.js';
import { OSAD_MODES, makeOsadTaskId } from '../../../_homework.js';
import {
  OSAD_MAX_ASSIGNMENTS,
  addDays,
  classWeekEntries,
  isDateString,
  isOsadStoryKey,
  loadOsadAssignments,
  loadOsadCatalogue,
  loadOsadRecord,
  osadAssignKey,
  weekDueDate,
  weekStartOf,
} from '../../../../lib/read2lead/osad-homework.mjs';
import { resolveNow, vietnamToday } from '../../../../lib/read2lead/osad-listen.mjs';

const invalid = (error_vi) => json({ ok: false, error: 'validation_failed', error_vi }, 400);
const NO_CLASS = { ok: false, error: 'class_not_found', error_vi: 'Không tìm thấy lớp.' };
const view = (a) => ({ task_id: a.task_id, story_key: a.story_key, mode: a.mode });

/** Next Monday when today is Friday..Sunday, otherwise this week's Monday (spec 4.7). */
export function defaultAssignWeek(today) {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = weekStartOf(today);
  return dow === 5 || dow === 6 || dow === 0 ? addDays(monday, 7) : monday;
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  try {
    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return json(NO_CLASS, 404);
    const today = vietnamToday(resolveNow(context.now));
    const raw = new URL(request.url).searchParams.get('week');
    if (raw && !isDateString(raw)) return invalid('Tuần không hợp lệ.');
    const week_start = raw ? weekStartOf(raw) : defaultAssignWeek(today);
    const entries = classWeekEntries(await loadOsadAssignments(classKv(env), klass.id)).filter((a) => a.week_start === week_start);
    return json({ ok: true, week_start, due_date: weekDueDate(week_start), stories: entries.map(view) });
  } catch (err) {
    return json({ ok: false, error: 'server_error', error_vi: 'Có lỗi hệ thống. Thử lại nhé.', message: err?.message || 'unknown' }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env, params } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'invalid_json', error_vi: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  try {
    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return json(NO_CLASS, 404);

    const nowDate = resolveNow(context.now);
    const thisMonday = weekStartOf(vietnamToday(nowDate));
    const week_start = body.week_start;
    if (!isDateString(week_start) || weekStartOf(week_start) !== week_start) return invalid('Ngày bắt đầu tuần phải là một ngày thứ Hai.');
    if (week_start < addDays(thisMonday, -7) || week_start > addDays(thisMonday, 28)) {
      return invalid('Chỉ giao bài từ tuần trước đến 4 tuần tới.');
    }

    const chosen = Array.isArray(body.stories) ? body.stories : [];
    if (chosen.length < 1 || chosen.length > 2) return invalid('Mỗi tuần giao 1 đến 2 truyện.');
    const keys = chosen.map((s) => String(s?.story_key || ''));
    if (keys.some((k) => !isOsadStoryKey(k))) return invalid('Có truyện chưa được chọn hợp lệ.');
    if (new Set(keys).size !== keys.length) return invalid('Hai truyện trong tuần phải khác nhau.');
    const catalogue = await loadOsadCatalogue(env);
    if (!catalogue) return invalid('Chưa có thư viện truyện One Story a Day. Hãy tải thư viện lên trước.');
    if (keys.some((k) => !catalogue.stories.has(k))) return invalid('Không tìm thấy truyện này trong thư viện.');
    if (chosen.some((s) => !OSAD_MODES.includes(s?.mode))) return invalid('Chọn lồng tiếng hoặc kể lại cho mỗi truyện.');

    const kv = classKv(env);
    const due_date = weekDueDate(week_start);
    const nowIso = nowDate.toISOString();
    const classCodes = klass.student_codes.map(normalizeCode);
    const history = await loadOsadAssignments(kv, klass.id);
    const all = classWeekEntries(history);
    const inWeek = all.filter((a) => a.week_start === week_start);
    const others = all.filter((a) => a.week_start !== week_start);

    const week = chosen.map((s, i) => {
      const prev = inWeek.find((a) => a.story_key === keys[i]);
      return {
        task_id: prev?.task_id || makeOsadTaskId(),
        story_key: keys[i],
        mode: s.mode,
        assigned_at: prev?.assigned_at || nowIso,
        week_start,
        due_date,
        codes: [...new Set([...(prev?.codes || []), ...classCodes])],
      };
    });

    // A story no longer chosen goes, unless a kid already submitted a video for it.
    const kept = [];
    for (const old of inWeek) {
      if (keys.includes(old.story_key)) continue;
      let submitted = false;
      for (const code of new Set([...old.codes, ...classCodes])) {
        const record = await loadOsadRecord(kv, code);
        if (record.submissions.some((s) => s.task_id === old.task_id)) { submitted = true; break; }
      }
      if (submitted) kept.push(old);
    }

    const assignments = [...week, ...kept, ...others].slice(0, OSAD_MAX_ASSIGNMENTS);
    await kv.put(osadAssignKey(klass.id), JSON.stringify({ schema_version: 1, assignments }));
    return json({ ok: true, week_start, due_date, stories: [...week, ...kept].map(view), kept: kept.map(view) });
  } catch (err) {
    return json({ ok: false, error: 'server_error', error_vi: 'Có lỗi hệ thống. Thử lại nhé.', message: err?.message || 'unknown' }, 500);
  }
}
