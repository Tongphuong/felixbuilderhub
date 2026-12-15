// Account-service host of POST /api/read2lead-homework-say (R2L-OSAD-SAY-SOLO, spec 3.2).
// The form is read outside the account queue; ONE short run() does code, assignment and the rate counter (the counter's read and
// write share that run, so two calls at the same moment cannot both slip under the limit); the speech engine and the scoring run
// outside the queue again. The queue is never held while the engine works.
import { completeHomeworkSay, prepareHomeworkSay, readHomeworkSayForm } from '../../api/read2lead-homework-say.js';

/** `media` = the read-only R2 capability (get/list only); `now` = the service clock (a function returning epoch ms). */
export async function accountHomeworkSay({ request, infrastructure, run, media, now }) {
  const read = await readHomeworkSayForm(request);
  if (read.response) return read.response;
  let prepared;
  const initial = await run(async accountEnv => {
    const result = await prepareHomeworkSay({ request, env: { ...infrastructure, ...accountEnv, ...(media ? { R2L_MEDIA: media } : {}) }, now }, read.form);
    if (result instanceof Response) return result;
    prepared = result;
    return new Response(null, { status: 204 });
  });
  if (initial.status !== 204) return initial;
  return completeHomeworkSay({ env: { ...infrastructure, ...(media ? { R2L_MEDIA: media } : {}) } }, prepared);
}
