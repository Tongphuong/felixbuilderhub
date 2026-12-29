// Recording for the child page (SPK-HW spec 5). Video: front camera 640x480, ~1 Mbps, mirrored preview only.
// Audio: R2LRecorder (live level, own max seconds). Both stop by themselves at max_s.
// Errors are codes; the page turns them into Vietnamese words and always keeps a way forward (file picker).
import { MAX_SOUND_BYTES, baseType, pickSoundType } from '../../lib/speaking/format.mjs';

export type CaptureError = 'api' | 'denied' | 'nodevice' | 'fail' | 'silent' | 'empty';
export interface CaptureOpts {
  media: 'video' | 'audio'; maxSeconds: number; preview?: HTMLVideoElement | null;
  onTick: (seconds: number) => void; onLevel: (level: number) => void;
  /** Video only: also record a small sound-only copy for the machine to listen to (SPK-LOOP rubric weeks). */
  soundCopy?: boolean;
  onDone: (blob: Blob, seconds: number, sound?: Blob) => void; onError: (code: CaptureError) => void;
  /** Asked after every wait: when true the child already left (e.g. pressed Stop at the permission prompt): release at once, start nothing, say nothing. */
  cancelled?: () => boolean;
}
export interface Capture { stop(): void; cancel(): void; }

const R2L = () => (window as any).R2LRecorder;

function errorCode(err: any): CaptureError {
  const n = String(err?.name || '');
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'denied';
  if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') return 'nodevice';
  return 'fail';
}

function videoMime(): string {
  const MR = (window as any).MediaRecorder;
  for (const m of ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']) {
    try { if (MR?.isTypeSupported?.(m)) return m; } catch { /* next */ }
  }
  return '';
}

/** A second recorder on the same microphone track. Any trouble resolves to "no copy": the video still records. */
function soundRecorder(stream: MediaStream) {
  const none = { start() {}, stop() {}, done: () => Promise.resolve(undefined as Blob | undefined) };
  try {
    const MR = (window as any).MediaRecorder;
    const mime = pickSoundType((t: string) => MR.isTypeSupported(t));
    if (!mime) return none;
    const rec: MediaRecorder = new MR(new MediaStream(stream.getAudioTracks()), { mimeType: mime, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    let ok = true;
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>(resolve => { rec.onstop = () => resolve(); rec.onerror = () => { ok = false; resolve(); }; });
    return {
      start() { try { rec.start(1000); } catch { ok = false; } },
      stop() { try { if (rec.state !== 'inactive') rec.stop(); } catch { /* ignore */ } },
      async done() {
        await Promise.race([stopped, new Promise<void>(r => setTimeout(r, 2000))]);
        const blob = new Blob(chunks, { type: baseType(rec.mimeType || mime) });
        return ok && blob.size && blob.size <= MAX_SOUND_BYTES ? blob : undefined;
      },
    };
  } catch { return none; }
}

/** True when this browser can record at all (otherwise the page shows the file picker straight away). */
export function canRecord(media: 'video' | 'audio'): boolean {
  if (!navigator.mediaDevices?.getUserMedia || !(window as any).MediaRecorder) return false;
  return media === 'video' ? true : !!R2L();
}

export async function startCapture(o: CaptureOpts): Promise<Capture | null> {
  if (!canRecord(o.media)) { o.onError('api'); return null; }
  let stream: MediaStream | null = null;
  let monitor: any = null;
  let timer = 0, startedAt = 0, ended = false;
  const release = () => {
    if (timer) { clearInterval(timer); timer = 0; }
    try { monitor?.stop(); } catch { /* ignore */ }
    try { stream?.getTracks().forEach(t => t.stop()); } catch { /* ignore */ }
    if (o.preview) { o.preview.srcObject = null; }
    stream = null;
  };
  const secondsNow = () => (Date.now() - startedAt) / 1000;
  try {
    if (o.media === 'video') {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, audio: true,
      });
      if (o.cancelled?.()) { release(); return null; }
      if (o.preview) { o.preview.srcObject = stream; o.preview.muted = true; void o.preview.play().catch(() => {}); }
      const mime = videoMime();
      const chunks: Blob[] = [];
      let rec: MediaRecorder;
      try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 64_000 }); }
      catch { release(); o.onError('fail'); return null; }
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const sound = o.soundCopy ? soundRecorder(stream) : null;
      const stopBoth = () => { sound?.stop(); if (rec.state !== 'inactive') rec.stop(); };
      rec.onerror = () => { if (ended) return; ended = true; sound?.stop(); release(); o.onError('fail'); };
      rec.onstop = async () => {
        if (ended) return; ended = true;
        const seconds = Math.round(secondsNow());
        if (timer) { clearInterval(timer); timer = 0; }
        sound?.stop();
        const copy = sound ? await sound.done() : undefined;
        release();
        const blob = new Blob(chunks, { type: baseType(rec.mimeType || mime) || 'video/webm' });
        if (!blob.size) o.onError('empty'); else o.onDone(blob, seconds, copy);
      };
      startedAt = Date.now(); rec.start(1000); sound?.start();
      timer = window.setInterval(() => {
        const s = secondsNow(); o.onTick(s);
        if (s >= o.maxSeconds) stopBoth();
      }, 250);
      return {
        stop() { stopBoth(); },
        cancel() { ended = true; try { stopBoth(); } catch { /* ignore */ } release(); },
      };
    }
    // audio
    stream = await R2L().getStream();
    if (o.cancelled?.()) { release(); return null; }
    monitor = await R2L().startMonitor(stream, { onLevel: (l: number) => o.onLevel(l) });
    if (o.cancelled?.()) { release(); return null; }
    const rec = R2L().createRecorder(stream, { maxSeconds: o.maxSeconds + 5 });
    startedAt = Date.now(); rec.start();
    let stopping = false;
    const finish = async () => {
      if (stopping || ended) return; stopping = true;
      const seconds = Math.round(secondsNow());
      let blob: Blob | null = null;
      try { blob = await rec.stop(); } catch { blob = null; }
      const voiced = R2L().recordingLooksVoiced(monitor, blob?.size || 0);
      if (ended) return; ended = true; release();
      if (!blob || !blob.size) o.onError('empty');
      else if (!voiced) o.onError('silent');
      else o.onDone(blob, seconds);
    };
    timer = window.setInterval(() => { const s = secondsNow(); o.onTick(s); if (s >= o.maxSeconds) void finish(); }, 250);
    return {
      stop() { void finish(); },
      cancel() { ended = true; try { void rec.stop(); } catch { /* ignore */ } release(); },
    };
  } catch (err) {
    release(); if (!o.cancelled?.()) o.onError(errorCode(err)); return null;
  }
}
