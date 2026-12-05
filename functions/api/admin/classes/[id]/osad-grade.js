// Teacher marks one homework video (R2L-HOMEWORK-V2, spec 3.7).
//
//   POST /api/admin/classes/{id}/osad-grade   JSON {code, sub_id, diamonds, note}
//     -> 200 {ok, mark:{diamonds, note, marked_at, paid}, diamonds_applied, read2lead_state}
//     -> 4xx {ok:false, error, error_vi}: 404 class_not_found | submission_not_found,
//        403 not_in_class, 400 invalid_json | invalid_diamonds | invalid_note
//
// diamonds is a whole number 0..100. A later change pays only the difference:
//   delta = diamonds - (mark.paid ?? 0), paid += what rewardStudent really applied
// (a lowered mark on an empty balance applies less). The same values twice pay 0.
// Basic-Auth is enforced for /api/admin/* by functions/_middleware.js.
import { classKv, findClass, json, loadClassStore, normalizeCode, rewardStudent } from '../../_classes.js';
import { loadProgressState, publicProgressState } from '../../../_read2lead-v2-state.js';
import { validateEnglishText } from '../../../_homework.js';
import { loadOsadRecord, saveOsadRecord } from '../../../../lib/read2lead/osad-homework.mjs';
import { resolveNow } from '../../../../lib/read2lead/osad-listen.mjs';

const MAX_NOTE = 200;
const NOT_FOUND_VI = 'Không tìm thấy bài nộp.';

export async function onRequestPost(context) {
  const { request, env, params } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'invalid_json', error_vi: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }
  if (!body || typeof body !== 'object') {
    return json({ ok: false, error: 'invalid_json', error_vi: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  try {
    const store = await loadClassStore(env);
    const klass = findClass(store, params.id);
    if (!klass) return json({ ok: false, error: 'class_not_found', error_vi: 'Không tìm thấy lớp.' }, 404);

    const code = normalizeCode(body.code);
    if (!klass.student_codes.includes(code)) {
      return json({ ok: false, error: 'not_in_class', error_vi: 'Học sinh này không thuộc lớp.' }, 403);
    }

    const kv = classKv(env);
    const record = await loadOsadRecord(kv, code);
    const subId = String(body.sub_id || '').trim();
    const index = record.submissions.findIndex((s) => s.id === subId);
    if (!subId || index < 0) {
      return json({ ok: false, error: 'submission_not_found', error_vi: NOT_FOUND_VI }, 404);
    }

    const diamonds = body.diamonds;
    if (typeof diamonds !== 'number' || !Number.isInteger(diamonds) || diamonds < 0 || diamonds > 100) {
      return json({ ok: false, error: 'invalid_diamonds', error_vi: 'Số kim cương phải là số nguyên từ 0 đến 100.' }, 400);
    }

    const rawNote = body.note ?? '';
    if (typeof rawNote !== 'string') {
      return json({ ok: false, error: 'invalid_note', error_vi: 'Lời nhắn không hợp lệ.' }, 400);
    }
    const note = rawNote.trim();
    if (note.length > MAX_NOTE) {
      return json({ ok: false, error: 'invalid_note', error_vi: 'Lời nhắn tối đa 200 ký tự.' }, 400);
    }
    // Same URL/contact fence as homework text; only the 'url' verdict matters here
    // (the charset check is for English text, the note is Vietnamese).
    if (note && validateEnglishText(note, { maxLength: MAX_NOTE }).reason === 'url') {
      return json({ ok: false, error: 'invalid_note', error_vi: 'Lời nhắn không được chứa đường link.' }, 400);
    }

    const sub = record.submissions[index];
    const alreadyPaid = Number.isInteger(sub.mark?.paid) ? sub.mark.paid : 0;
    const delta = diamonds - alreadyPaid;

    let applied = 0;
    let state;
    if (delta !== 0) {
      const result = await rewardStudent(env, code, { diamondDelta: delta, coinsDelta: 0, reason: 'Bài về nhà', kind: 'positive' });
      if (result.error) {
        return json({ ok: false, error: result.error, error_vi: 'Không cộng được kim cương. Thử lại nhé.' }, result.error === 'code_not_found' ? 404 : 400);
      }
      applied = Number(result.applied?.diamond_delta) || 0;
      state = result.read2lead_state;
    } else {
      const codeData = await kv.get(code, { type: 'json' });
      state = publicProgressState(await loadProgressState(env, code, codeData));
    }

    const mark = {
      diamonds,
      note,
      marked_at: resolveNow(context.now).toISOString(),
      paid: alreadyPaid + applied,
    };
    const submissions = record.submissions.map((s, i) => (i === index ? { ...s, mark } : s));
    await saveOsadRecord(kv, code, { submissions });

    return json({ ok: true, mark, diamonds_applied: applied, read2lead_state: state });
  } catch (err) {
    return json({ ok: false, error: 'server_error', error_vi: 'Có lỗi hệ thống. Thử lại nhé.', message: err?.message || 'unknown' }, 500);
  }
}
