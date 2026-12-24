// R2L-LIVE-LADDER step 1 "Nhớ truyện hôm trước": 3 questions from YESTERDAY's quiz, with yesterday's pictures on top (picture A1).
// Never touches the page or storage itself: it gets the helper object `c` (see osad-live.ts).
import { shuffleSeeded, mixSeed, answerOrder } from '../../lib/osad-games/engine.mjs';
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createRecall(c: any) {
  const S = () => c.G().rc;
  return {
    enter() {
      const G = c.G(), y = c.T.yst, quiz = (y && y.pack && y.pack.extra && y.pack.extra.quiz) || [];
      const qs = shuffleSeeded(quiz.map((_: any, i: number) => i), mixSeed(G.seed, 'recall-q', 0)).slice(0, 3).map((qi: number) => ({
        q: quiz[qi].q, opts: answerOrder(quiz[qi].a, mixSeed(G.seed, 'recall-a', qi)),
      }));
      G.rc = { key: y ? y.key : '', title: y ? y.title : '', np: y ? y.np : 5, qs, k: 0, shown: false, paid: [], pick: -1 };
      c.render();
    },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo, n = R.qs.length;
      if (!n) return `${c.hdr(c.chips(-1))}<div class="stage"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem">Hôm nay mình chưa có truyện hôm trước để nhớ lại. Mình sang vòng tiếp nhé!</div></div><div class="ctl"><span class="grow"></span>${c.nextBtn()}</div>`;
      const q = R.qs[R.k], last = R.k >= n - 1;
      const strip = c.strip(R.np, c.T.yst ? c.T.yst.picUrl : '', [0, 1, 2, 3, 4, 5, 6, 7].filter(i => i < R.np), -1, '3.5rem');
      const ans = q.opts.map((a: any, i: number) => {
        const cls = R.shown ? (a.correct ? ' right' : R.pick === i ? ' wrong' : '') : '';
        const body = `<b style="width:3rem;height:3rem;border-radius:0.875rem;background:#fff;display:grid;place-items:center;font-size:1.625rem">${'ABCD'[i]}</b>${c.esc(a.text)}`;
        return solo && !R.shown
          ? `<button class="a" data-act="rc-pick" data-i="${i}" style="font-size:2.375rem;min-height:5.75rem" lang="en">${body}</button>`
          : `<div class="a${cls}" style="font-size:2.375rem;min-height:5.75rem" lang="en">${body}</div>`;
      }).join('');
      const right = q.opts.find((a: any) => a.correct).text;
      const msg = !solo || !R.shown ? '' : R.pick >= 0 && q.opts[R.pick].correct
        ? `<div class="msgline good" role="status">✓ Đúng rồi! Con giỏi quá.</div>`
        : `<div class="msgline soft" role="status">Không sao con! Đáp án là “<span lang="en">${c.esc(right)}</span>”. Mình chơi tiếp nhé.</div>`;
      const pay = solo ? '' : c.payBtns('rc-team', R.paid, '+10', -1, !R.shown);
      return `${c.hdr(c.chips(-1))}
        <div class="stage"><div class="ld-card" style="flex-direction:row;align-items:center;gap:1.125rem;padding:0.625rem 1.125rem"><span class="ld-sub" style="font-size:1.125rem;color:var(--ink)">Truyện hôm trước</span>${strip}<b lang="en" style="font-size:1.5rem">${c.esc(R.title)}</b><span class="grow"></span><span class="chip" style="font-size:1rem">Câu ${R.k + 1}/${n}</span></div>
        <div class="ld-card" style="flex:1;justify-content:center;gap:1.125rem"><div class="qhead"><span class="qno">${R.k + 1}</span><span class="ld-q" lang="en" style="font-size:3.25rem">${c.esc(q.q)}</span></div>
        <div class="ans" style="gap:0.875rem">${ans}</div>${msg}</div></div>
        <div class="ctl">${solo ? `<span class="tip ink">Chạm đáp án con chọn</span>` : `<button class="btn" data-act="rc-show"${R.shown ? ' disabled' : ''}>👁 Hiện đáp án</button>${pay}`}<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="rc-next">Câu tiếp ▶</button>${c.nextBtn(true)}`}</div>`;
    },
    show() { const R = S(); if (!R.qs.length || R.shown) return; R.shown = true; c.audio.ding(2); c.render(); },
    pick(i: number) {
      const G = c.G(), R = S();
      if (!G.solo || !R.qs.length || R.shown || !(i >= 0 && i < R.qs[R.k].opts.length)) return;
      R.shown = true; R.pick = i;
      if (R.qs[R.k].opts[i].correct) c.soloPay('recall', 'right'); else c.audio.bonk();
      c.render();
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo || !R.qs.length || !R.shown) return;
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid; c.pay(t, 10); c.render();
    },
    next() { const R = S(); if (!R.qs.length || R.k >= R.qs.length - 1) return; Object.assign(R, { k: R.k + 1, shown: false, paid: [], pick: -1 }); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'rc-show') this.show();
      else if (name === 'rc-pick') this.pick(+(el.dataset.i as string));
      else if (name === 'rc-team') this.team(+(el.dataset.t as string));
      else if (name === 'rc-next') this.next();
    },
    key(k: string) {
      const G = c.G(), x = k.length === 1 ? k.toLowerCase() : k;
      if (G.solo && /^[1-4]$/.test(x)) { this.pick(+x - 1); return true; }
      if (G.solo && 'abcd'.includes(x) && x.length === 1) { this.pick('abcd'.indexOf(x)); return true; }
      if (x === ' ') { this.show(); return true; }
      if (x === 'ArrowRight') { this.next(); return true; }
      return false;
    },
  };
}
