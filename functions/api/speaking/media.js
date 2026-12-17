// GET /api/speaking/media?k=&e=&s=  (no token: the HMAC signature is the key). Spec section 3.
import { clock, fail, guarded, requireStorage } from '../../lib/speaking/access.mjs';
import { mediaTypeFor, streamObject, verifySignature } from '../../lib/speaking/media.mjs';

const refused = () => fail(403, 'link_invalid', 'Đường dẫn này đã hết hạn hoặc không đúng.');

export async function onRequestGet(context) {
  return guarded(async () => {
    const stor = requireStorage(context.env);
    if (stor.response) return stor.response;
    const q = new URL(context.request.url).searchParams;
    const k = q.get('k'), e = q.get('e'), s = q.get('s');
    if (!(await verifySignature(stor.bucket, { k, e, s }, clock(context)))) return refused();
    return streamObject(stor.bucket, context.request, k, mediaTypeFor(k));
  });
}
