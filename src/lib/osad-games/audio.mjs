// R2L-OSAD-GAMES lane U: the Web Audio engine for Live mode, ported from story_games.html
// (unlock / decode / playSeg / MUTE). `window.MUTE = true` silences everything (gain 0).
// Times are seconds on the 100% recording. A player at speed k plays [s/k, e/k] of the matching file.

export function createAudio({ win = globalThis, slow = 0.85, raf, caf } = {}) {
  let ctx = null, out = null, buf = { slow: null, fast: null }, src = null, frame = 0, blobTok = 0, rate = slow;
  const requestFrame = raf || (f => (win.requestAnimationFrame ? win.requestAnimationFrame(f) : setTimeout(f, 16)));
  const cancelFrame = caf || (h => (win.cancelAnimationFrame ? win.cancelAnimationFrame(h) : clearTimeout(h)));

  const applyMute = () => { if (out) out.gain.value = win.MUTE ? 0 : 1; };

  function init() {
    if (!ctx) {
      const AC = win.AudioContext || win.webkitAudioContext;
      if (!AC) throw new Error('no_audio');
      ctx = new AC();
      out = ctx.createGain();
      out.connect(ctx.destination);
    }
    return ctx;
  }

  function decode(ab) {
    return new Promise((ok, no) => {
      const p = ctx.decodeAudioData(ab, ok, no);
      if (p && p.then) p.then(ok, no);
    });
  }

  // Decode both recordings (ArrayBuffers). Done at load time, before Start is enabled.
  async function load({ a100, a85 }, speed) {
    init();
    if (speed) rate = speed;
    const [s, f] = await Promise.all([decode(a85), decode(a100)]);
    buf = { slow: s, fast: f };
  }

  // Must run inside the first click (browsers keep audio locked until a tap). Never hangs the game.
  async function unlock() {
    init();
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
    }
  }

  function stop() {
    blobTok++;
    if (src) { src.onended = null; try { src.stop(); } catch (e) { /* already stopped */ } src = null; }
    cancelFrame(frame);
  }

  // Play [s, e] of the 100% recording; `fast` = the normal-speed file, otherwise the 85% file.
  // onTime(t) gets the reading position in 100% seconds, and -1 at the end. Returns the seconds it will take.
  function playSeg(s, e, fast, onTime, done) {
    stop();
    const k = fast ? 1 : rate, node = ctx.createBufferSource();
    node.buffer = fast ? buf.fast : buf.slow;
    applyMute();
    node.connect(out);
    const t0 = ctx.currentTime + 0.05;
    node.start(t0, s / k, (e - s) / k);
    src = node;
    node.onended = () => {
      if (src === node) { src = null; cancelFrame(frame); if (onTime) onTime(-1); if (done) done(); }
    };
    if (onTime) {
      const tick = () => { onTime(s + (ctx.currentTime - t0) * k); frame = requestFrame(tick); };
      tick();
    }
    return (e - s) / k;
  }

  // Wake the Story (additive): play a recorded Blob (the child's take, a WAV) through THIS same unlocked context, never a fresh
  // <audio> element (iOS keeps those locked). Resolves with the seconds it lasts; `done` runs when it ends or cannot play.
  async function playBlob(blob, done) {
    stop();
    const tok = blobTok;
    try {
      init();
      const buffer = await decode(await blob.arrayBuffer());
      if (tok !== blobTok) return 0; // stop() or another play came while this was decoding: it must not start now
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      applyMute();
      node.connect(out);
      src = node;
      node.onended = () => { if (src === node) { src = null; if (done) done(); } };
      node.start(ctx.currentTime + 0.03);
      return buffer.duration;
    } catch (e) {
      src = null;
      if (done) done();
      return 0;
    }
  }

  function beep(f1, f2, dur, type, gain) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    applyMute();
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur);
  }
  const ding = c => beep(660 + c * 40, 1320 + c * 60, 0.18, 'triangle', 0.16);
  const bonk = () => beep(220, 110, 0.22, 'square', 0.07);
  const tada = () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, f, 0.18, 'triangle', 0.14), i * 110));
  // Story Train whistle (homework games, additive).
  const toot = () => { beep(392, 392, 0.25, 'sawtooth', 0.06); setTimeout(() => beep(330, 330, 0.4, 'sawtooth', 0.06), 300); };

  return {
    init, load, unlock, stop, playSeg, playBlob, ding, bonk, tada, toot,
    get playing() { return !!src; },
    get context() { return ctx; },
  };
}
