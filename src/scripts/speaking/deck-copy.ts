// Copy one Google Slides deck into our private storage (SPK-HW spec 6): get the PDF (from the server, or a file the
// teacher picked when the deck is private), draw each page in the browser with pdfjs-dist to WebP 1600 px wide,
// quality 0.82, upload page by page, then ask the server to publish the copy. pdfjs is imported only here, on demand.
export type CopyResult =
  | { ok: true; count: number }
  | { ok: false; reason: 'private' | 'pick' | 'error'; message: string; at?: number; of?: number };

const WIDTH = 1600, QUALITY = 0.82, MAX_PAGES = 120;
const NET = 'Mạng bị gián đoạn lúc chép slide.';

async function adminJson(res: Response) { try { return await res.json(); } catch { return null; } }

async function fetchPdf(doc: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: 'private' | 'pick' | 'error'; message: string }> {
  let res: Response;
  try { res = await fetch('/api/admin/speaking/deck-pdf?doc=' + encodeURIComponent(doc), { cache: 'no-store' }); }
  catch { return { ok: false, reason: 'error', message: NET }; }
  const type = res.headers.get('content-type') || '';
  if (res.ok && /pdf|octet-stream/i.test(type)) return { ok: true, bytes: new Uint8Array(await res.arrayBuffer()) };
  const body = await adminJson(res);
  if (res.status === 422 || body?.error === 'deck_private') return { ok: false, reason: 'private', message: body?.message || 'File này đang để riêng tư. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé.' };
  // Google not reachable (502) or too slow (504): the server's own words end with "hoặc chọn file PDF", so offer the file picker too.
  if (res.status === 502 || res.status === 504 || body?.error === 'fetch_failed' || body?.error === 'deck_timeout') return { ok: false, reason: 'pick', message: body?.message || 'Chưa tải được file từ Google. Thầy chọn file PDF nhé.' };
  return { ok: false, reason: 'error', message: body?.message || 'Chưa lấy được file slide.' };
}

function toWebp(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/webp', QUALITY));
}

export async function copyDeck(doc: string, onProgress: (n: number, of: number) => void, pdfFile?: File | null): Promise<CopyResult> {
  let bytes: Uint8Array;
  if (pdfFile) bytes = new Uint8Array(await pdfFile.arrayBuffer());
  else {
    const got = await fetchPdf(doc);
    if (!got.ok) return got;
    bytes = got.bytes;
  }
  let pdf: any;
  try {
    const pdfjs: any = await import('pdfjs-dist');
    const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    pdf = await pdfjs.getDocument({ data: bytes }).promise;
  } catch { return { ok: false, reason: 'error', message: 'Chưa đọc được file PDF này. Thầy thử tải lại PDF từ Google Slides nhé.' }; }
  const count: number = pdf.numPages;
  if (count > MAX_PAGES) return { ok: false, reason: 'error', message: 'File có ' + count + ' trang, nhiều hơn ' + MAX_PAGES + '. Thầy tách bớt rồi chép lại nhé.' };
  const version = String(Date.now());
  let w = 0, h = 0;
  const kept = new Map<number, Blob>();   // kept so pages the server says are missing can be sent again
  const put = async (n: number, blob: Blob): Promise<string> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch('/api/admin/speaking/slide?doc=' + encodeURIComponent(doc) + '&version=' + version + '&n=' + n, { method: 'PUT', headers: { 'Content-Type': 'image/webp' }, body: blob });
        const body = await adminJson(res);
        if (res.ok && body?.ok) return '';
        if (attempt === 1) return body?.message || 'Chưa lưu được slide ' + n + '.';
      } catch { if (attempt === 1) return NET; }
    }
    return NET;
  };
  for (let n = 1; n <= count; n += 1) {
    onProgress(n, count);
    let blob: Blob | null = null;
    try {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: WIDTH / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
      if (n === 1) { w = canvas.width; h = canvas.height; }
      blob = await toWebp(canvas);
      canvas.width = 1; canvas.height = 1;
    } catch { return { ok: false, reason: 'error', message: 'Chưa vẽ được slide ' + n + '.', at: n, of: count }; }
    if (!blob || blob.type !== 'image/webp') return { ok: false, reason: 'error', message: 'Trình duyệt này chưa xuất được ảnh WebP. Thầy dùng Chrome để chép slide nhé.', at: n, of: count };
    kept.set(n, blob);
    const failed = await put(n, blob);
    if (failed) return { ok: false, reason: 'error', message: failed, at: n, of: count };
  }
  try {
    const publish = async () => { const res = await fetch('/api/admin/speaking/slides', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doc, version, count, w, h }) }); return { res, body: await adminJson(res) }; };
    let { res, body } = await publish();
    if (res.status === 409 && body?.error === 'pages_missing' && Array.isArray(body.missing)) {   // the server lost some pages: send exactly those again
      for (const n of body.missing) { const blob = kept.get(Number(n)); if (blob) { const failed = await put(Number(n), blob); if (failed) return { ok: false, reason: 'error', message: failed, at: Number(n), of: count }; } }
      ({ res, body } = await publish());
    }
    if (res.ok && body?.ok) return { ok: true, count };
    return { ok: false, reason: 'error', message: body?.message || 'Chưa xuất bản được bản chép slide.' };
  } catch { return { ok: false, reason: 'error', message: NET }; }
}
