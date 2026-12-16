// Account-service host of POST /api/read2lead-homework-say (R2L-OSAD-SAY-SOLO, spec 3.2) and of POST /api/read2lead-self-say
// (R2L-SELF-PATH, spec 9.3): one host, two routes.
// The form is read outside the account queue; ONE short run() does code, assignment (or expiry + story id) and the rate counters (their reads and
// writes share that run, so two calls at the same moment cannot both slip under the limit); the speech engine and the scoring run
// outside the queue again. The queue is never held while the engine works.
import { completeHomeworkSay, prepareHomeworkSay, readHomeworkSayForm } from '../../api/read2lead-homework-say.js';
import { completeSelfSay, prepareSelfSay, readSelfSayForm } from '../../api/read2lead-self-say.js';

async function accountSayHost({ request, infrastructure, run, media, now }, { read: readForm, prepare, complete }) {
  const read = await readForm(request);
  if (read.response) return read.response;
  let prepared;
  const initial = await run(async accountEnv => {
    const result = await prepare({ request, env: { ...infrastructure, ...accountEnv, ...(media ? { R2L_MEDIA: media } : {}) }, now }, read.form);
    if (result instanceof Response) return result;
    prepared = result;
    return new Response(null, { status: 204 });
  });
  if (initial.status !== 204) return initial;
  return complete({ env: { ...infrastructure, ...(media ? { R2L_MEDIA: media } : {}) } }, prepared);
}

/** `media` = the read-only R2 capability (get/list only); `now` = the service clock (a function returning epoch ms). */
export const accountHomeworkSay = (args) => accountSayHost(args, { read: readHomeworkSayForm, prepare: prepareHomeworkSay, complete: completeHomeworkSay });
export const accountSelfSay = (args) => accountSayHost(args, { read: readSelfSayForm, prepare: prepareSelfSay, complete: completeSelfSay });
