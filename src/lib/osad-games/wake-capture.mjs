// R2L-OSAD-WAKE lane U: the child's practice takes. Uses window.R2LRecorder UNCHANGED (it is a protected file).
// Pattern = createStoryCapture(recorder, { keepWarm: true }) in src/scripts/read2lead-story-voice.mjs, ported (that module pulls in
// lesson code): ONE getUserMedia per visit, the WAV engine, the tracks switched off (enabled=false) between takes, everything
// released on pagehide / leaving the view / 60 s hidden. NOTHING is uploaded or stored: the blob is dropped after the next take.

// Local speech-end detection (port of createStorySpeechEndDetector): ends after `silenceMs` of quiet once enough voice was heard.
export function createSpeechEndDetector({ threshold = 4, minimumVoicedMs = 300, silenceMs = 1200, onEnd = () => {} } = {}) {
  let previous = null, lastVoice = null, voiced = 0, ended = false;
  return (level, now) => {
    if (ended || !Number.isFinite(level) || !Number.isFinite(now)) return;
    const elapsed = previous === null ? 0 : Math.max(0, Math.min(200, now - previous)); previous = now;
    if (level >= threshold) { voiced += elapsed; lastVoice = now; }
    else if (voiced >= minimumVoicedMs && lastVoice !== null && now - lastVoice >= silenceMs) { ended = true; onEnd(); }
  };
}

// Why a microphone could not be had: 'denied' (the child or parent said no / it is blocked), 'no_mic' (no device), 'no_recorder'
// (the engine file did not load), 'busy', or 'failed'.
export function micErrorKind(err) {
  const n = String((err && (err.kind || err.name)) || '');
  if (n === 'no_recorder' || n === 'busy') return n;
  if (/NotAllowed|Security|Permission/i.test(n)) return 'denied';
  if (/NotFound|Overconstrained|DevicesNotFound|no_mic/i.test(n)) return 'no_mic';
  return 'failed';
}

// Loads r2l-recorder.js on demand (same origin, so the strict CSP script-src 'self' allows it).
export function loadRecorderScript(win, src, timeoutMs = 8000) {
  if (win.R2LRecorder) return Promise.resolve(win.R2LRecorder);
  return new Promise((ok, no) => {
    const fail = () => no(Object.assign(new Error('no_recorder'), { kind: 'no_recorder' }));
    if (!src || !win.document) return fail();
    const s = win.document.createElement('script');
    const t = setTimeout(fail, timeoutMs);
    s.src = src; s.async = true;
    s.onload = () => { clearTimeout(t); win.R2LRecorder ? ok(win.R2LRecorder) : fail(); };
    s.onerror = () => { clearTimeout(t); fail(); };
    win.document.head.appendChild(s);
  });
}

export function createWakeCapture({ win = globalThis, scriptSrc = '', now = () => (win.performance || performance).now(), hiddenReleaseMs = 60000 } = {}) {
  let rec = null, stream = null, take = null, hiddenTimer = 0, gen = 0;
  const release = s => { try { s && s.getTracks().forEach(t => t.stop()); } catch { /* gone */ } };

  async function recorder() {
    if (!rec) rec = await loadRecorderScript(win, scriptSrc);
    return rec;
  }
  const live = s => !!s && s.getTracks().length > 0 && s.getTracks().every(t => t.readyState === 'live');

  // Ask for the microphone (the ONE getUserMedia of the visit) and park it. Call it inside a tap.
  async function open() {
    const R = await recorder();
    if (!win.navigator || !win.navigator.mediaDevices || !win.navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no_mic'), { kind: 'no_mic' });
    if (live(stream)) return true;
    const s = await R.getStream();
    stream = s;
    s.getTracks().forEach(t => { t.enabled = false; });
    return true;
  }

  // One take. Returns { done: Promise<{blob, voicedMs, available, reason}>, stop(reason) }. Rejects (before returning) on mic errors.
  let starting = false;
  async function start(o = {}) {
    if (take || starting) throw Object.assign(new Error('busy'), { kind: 'busy' }); // synchronous: two taps cannot both pass
    starting = true;
    try { return await startOne(o); } finally { starting = false; }
  }
  async function startOne({ limitMs = 10000, onLevel = () => {} } = {}) {
    await open();
    const R = await recorder(), token = ++gen;
    stream.getTracks().forEach(t => { t.enabled = true; });
    const recording = R.createRecorder(stream, { engine: 'wav' });
    if (recording.engine !== 'wav') { stream.getTracks().forEach(t => { t.enabled = false; }); throw Object.assign(new Error('pcm_capture_unavailable'), { kind: 'failed' }); }
    recording.start();
    let monitor = null, finished = false, resolveDone, timer = 0, reason = 'tap';
    const done = new Promise(r => { resolveDone = r; });
    const finish = async why => {
      if (finished) return; finished = true; reason = why || reason; clearTimeout(timer);
      const m = monitor; monitor = null;
      const info = m && m.available ? { available: true, voicedMs: typeof m.voicedMs === 'function' ? m.voicedMs() : 0 } : { available: false, voicedMs: 0 };
      try { m && m.stop(); } catch { /* closed */ }
      take = null;
      let blob = null;
      try { blob = await recording.stop(); } catch { blob = null; }
      // the microphone goes quiet BEFORE anything is played back
      if (stream) stream.getTracks().forEach(t => { t.enabled = false; });
      resolveDone({ blob: token === gen ? blob : null, voicedMs: info.voicedMs, available: info.available, reason });
    };
    take = { stop: finish };
    timer = setTimeout(() => finish('limit'), limitMs);
    try {
      if (R.startMonitor) {
        const detect = createSpeechEndDetector({ threshold: R.SILENT_LEVEL || 4, onEnd: () => finish('silence') });
        const m = await R.startMonitor(stream, { onLevel: level => { if (!finished) { onLevel(level); detect(level, now()); } } });
        if (finished) { try { m.stop(); } catch { /* closed */ } } else monitor = m;
      }
    } catch { /* the meter is diagnostic: without it only the limit or a tap ends the take */ }
    return { done, stop: why => finish(why || 'tap') };
  }

  // Switch the microphone fully off (no recording light). Safe to call any time.
  function releaseAll() {
    gen++; clearTimeout(hiddenTimer); hiddenTimer = 0;
    const t = take; take = null;
    if (t) { try { t.stop('cancel'); } catch { /* done */ } }
    release(stream); stream = null;
  }
  function onVisibility() {
    const d = win.document;
    if (d && d.hidden) { clearTimeout(hiddenTimer); hiddenTimer = setTimeout(releaseAll, hiddenReleaseMs); }
    else { clearTimeout(hiddenTimer); hiddenTimer = 0; }
  }
  function watch() {
    if (win.document) win.document.addEventListener('visibilitychange', onVisibility);
    win.addEventListener('pagehide', releaseAll);
    return () => { if (win.document) win.document.removeEventListener('visibilitychange', onVisibility); win.removeEventListener('pagehide', releaseAll); };
  }
  return { open, start, releaseAll, watch, get warm() { return live(stream); }, get busy() { return !!take; } };
}
