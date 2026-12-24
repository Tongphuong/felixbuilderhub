// R2L-LIVE-LADDER step 3 "Nghe và đoán": the story is played as in "Nghe truyện" but pauses before the first sentence of picture
// floor(np/2) and of picture np-1; the class guesses what happens next (picture A3). The round ends when the story has finished.
import { stopPlan, stopChoices, payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createStops(c: any) {
  const S = () => c.G().sp;
  const sents = () => c.T.pack.sentences;
  const lines = () => (c.T.retell ? c.T.retell.lines : []);
  // play sentence si, or stop first when it is the first sentence of a stop picture that has not been handled yet
  function go(si: number) {
    c.stopAll();
    const G = c.G(), R = S(), n = sents().length;
    const at = R.stops.findIndex((x: any) => x.si === si);
    if (at >= 0 && !R.done.includes(at) && lines().length) {
      Object.assign(R, { phase: 'stop', at, si, opts: stopChoices(lines(), R.stops[at].pic, G.seed), shown: false, paid: [], pick: -1 });
      c.render();
      return;
    }
    R.si = si; R.phase = 'play';
    c.render();
    const s = sents()[si];
    c.audio.playSeg(s.s, s.e, G.fast, c.lightChunks, () => {
      if (si + 1 < n) c.T.timer = setTimeout(() => go(si + 1), 250);
      else { G.listened++; R.phase = 'done'; c.render(); }
    });
  }
  return {
    enter() {
      const G = c.G();
      G.sp = { si: 0, phase: 'play', stops: stopPlan(sents(), c.T.np), done: [], at: -1, opts: [], shown: false, paid: [], pick: -1 };
      c.render();
      c.T.timer = setTimeout(() => go(0), 500);
    },
    resume() { const R = S(); if (R.phase === 'play') R.phase = 'pause'; },
    html() {
      const G = c.G(), R = S(), n = sents().length, solo = !!G.solo, np = c.T.np;
      if (R.phase === 'stop') {
        const st = R.stops[R.at], heard = [...Array(np).keys()].filter(i => i < st.pic);
        const strip = c.strip(np, c.T.picUrl, heard, -1, '3.5rem');
        const ch = R.opts.map((o: any, i: number) => {
          const cls = R.shown ? (o.correct ? ' right' : R.pick === i ? ' wrong' : '') : '';
          const body = `<b>${'ABC'[i]}</b>${c.esc(o.text)}`;
          return solo && !R.shown ? `<button class="ld-ch" data-act="sp-pick" data-i="${i}" lang="en">${body}</button>` : `<div class="ld-ch${cls}" lang="en">${body}</div>`;
        }).join('');
        const msg = !solo || !R.shown ? '' : R.pick >= 0 && R.opts[R.pick].correct ? `<div class="msgline good" role="status">✓ Đúng rồi! Con đoán giỏi quá.</div>` : `<div class="msgline soft" role="status">Không sao con! Mình nghe tiếp để xem nhé.</div>`;
        return `${c.hdr(c.chips(-1))}
          <div class="stage"><div class="ld-card" style="flex-direction:row;align-items:center;gap:1.125rem;padding:0.625rem 1.125rem"><span class="ld-sub" style="font-size:1.125rem;color:var(--ink)">Đã nghe đến tranh ${st.pic}</span>${strip}<span class="grow"></span><span class="ld-chip st" style="font-size:1.125rem">⏸ Truyện đang dừng</span></div>
          <div class="ld-card" style="flex:1;justify-content:center;gap:1rem"><div class="ld-q" lang="en" style="font-size:3.25rem">⏸ What happens next?</div>${ch}${msg}</div></div>
          <div class="ctl">${solo ? `<span class="tip ink">Chạm câu con chọn</span>` : `<button class="btn" data-act="sp-show"${R.shown ? ' disabled' : ''}>👁 Hiện đáp án</button>${c.payBtns('sp-team', R.paid, '+10', -1, !R.shown)}`}<span class="grow"></span><button class="btn sun" data-act="sp-go">▶ Nghe tiếp</button>${c.nextBtn(true)}</div>`;
      }
      const s = sents()[R.si];
      if (R.phase === 'done') {
        return `${c.hdr(c.chips(-1))}<div class="stage">${c.picBox(s.si)}<div class="card line" id="line"><span class="turn-say">✓ Hết truyện</span>Mình nghe hết truyện rồi! <span class="vi">· Truyện đoán đúng chưa nhỉ?</span></div>${c.dots(n - 1, n)}</div>
          <div class="ctl"><button class="btn" data-act="sp-again">↻ Nghe lại</button><span class="grow"></span>${c.nextBtn()}</div>`;
      }
      const pb = R.phase === 'play' ? '❚❚ Tạm dừng' : '▶ Nghe tiếp';
      return `${c.hdr(c.chips(-1))}<div class="stage">${c.picBox(s.si)}<div class="card line" id="line">${c.chunksHtml(s, R.phase === 'play' ? 'todo' : 'done')}</div>${c.dots(R.si, n)}</div>
        <div class="ctl"><button class="btn sun" data-act="sp-pause">${pb} <span class="key">space</span></button><span class="tip">Truyện sẽ dừng ${R.stops.length > 1 ? '2 lần' : '1 lần'} để ${G.solo ? 'con' : 'cả lớp'} đoán</span><span class="grow"></span>${c.nextBtn(true)}</div>`;
    },
    pause() {
      const R = S();
      if (R.phase === 'play') { c.stopAll(); R.phase = 'pause'; c.render(); }
      else if (R.phase === 'pause') go(R.si);
      else if (R.phase === 'stop') this.cont();
    },
    show() { const R = S(); if (R.phase !== 'stop' || R.shown) return; R.shown = true; c.audio.ding(2); c.render(); },
    pick(i: number) {
      const G = c.G(), R = S();
      if (!G.solo || R.phase !== 'stop' || R.shown || !(i >= 0 && i < R.opts.length)) return;
      R.shown = true; R.pick = i;
      if (R.opts[i].correct) c.soloPay('stops', 'right'); else c.audio.bonk();
      c.render();
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo || R.phase !== 'stop' || !R.shown) return;
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid; c.pay(t, 10); c.render();
    },
    cont() { const R = S(); if (R.phase !== 'stop') return; R.done.push(R.at); go(R.stops[R.at].si); },
    again() { const R = S(); R.done = []; go(0); },
    act(name: string, el: HTMLElement) {
      if (name === 'sp-pause') this.pause();
      else if (name === 'sp-show') this.show();
      else if (name === 'sp-pick') this.pick(+(el.dataset.i as string));
      else if (name === 'sp-team') this.team(+(el.dataset.t as string));
      else if (name === 'sp-go') this.cont();
      else if (name === 'sp-again') this.again();
    },
    key(k: string) {
      const G = c.G(), R = S(), x = k.length === 1 ? k.toLowerCase() : k;
      if (x === ' ') { this.pause(); return true; }
      if (x === 'ArrowRight' && R.phase === 'stop') { this.cont(); return true; }
      if (R.phase === 'stop' && G.solo && /^[1-3]$/.test(x)) { this.pick(+x - 1); return true; }
      return false;
    },
  };
}
