// R2L-LIVE-MAKE step 7 "Mình cũng vậy!": each team says one true sentence about itself, starting from the starter (pictures M1, M1b).
import { payOnce } from '../../lib/osad-games/live-mix.mjs';

export function createMetoo(c: any) {
  const S = () => c.G().mt;
  const starter = () => c.T.talk.metoo[S().k];
  const blanks = (frame: string) => frame.split('___').map((t: string) => c.esc(t)).join('<span class="mk-bl"></span>');
  // the example with the words that fill the gaps underlined
  const filled = (frame: string, example: string) => {
    const parts = frame.split('___');
    let rest = example, out = '';
    parts.forEach((p: string, i: number) => {
      rest = rest.slice(p.length);
      out += c.esc(p);
      if (i === parts.length - 1) return;
      const next = parts[i + 1];
      const at = i === parts.length - 2 ? rest.length - next.length : rest.indexOf(next);
      out += `<u>${c.esc(rest.slice(0, at))}</u>`;
      rest = rest.slice(at);
    });
    return out;
  };
  return {
    enter() { c.G().mt = { k: 0, ex: false, paid: [[], []] }; c.render(); },
    html() {
      const G = c.G(), R = S(), it = starter(), solo = !!G.solo, last = R.k >= 1, p = last ? c.T.np - 1 : 0;
      const box = R.ex
        ? `<div class="ld-model mk-ex" lang="en"><small lang="vi">Ví dụ</small>${filled(it.frame, it.example)}</div>`
        : `<div class="mk-hid">Ví dụ đang ẩn · bấm “Ví dụ” khi ${solo ? 'con' : 'các con'} cần giúp</div>`;
      return `${c.hdr(c.chips(-1))}
        <div class="ld-row"><div class="mk-side">${c.ldPic(p, '', 'height:15rem')}<span class="cap2">Tranh ${p + 1}</span></div>
          <div class="ld-card mk-mid"><div class="mk-top"><span class="mk-cnt">Câu ${R.k + 1}/2</span><span class="ld-sub">Nói một câu thật về con nhé!</span></div>
          <div class="mk-start" lang="en">${blanks(it.frame)}</div>${box}</div></div>
        <div class="ctl"><button class="btn" data-act="mt-ex">${R.ex ? '🙈 Ẩn ví dụ' : '💡 Ví dụ'}</button><span class="tip mk-tip">${solo ? 'Nói hay thì chạm:' : 'Nói hay! Chạm tên đội:'}</span>${c.payBtns('mt-team', R.paid[R.k], solo ? '+10 Nói hay!' : '+10')}${c.softBtn('mt-again')}<span class="grow"></span>${last ? c.nextBtn() : '<button class="btn sun" data-act="mt-next">Câu tiếp ▶</button>'}</div>`;
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo && t !== 0) return;
      const p = payOnce(R.paid[R.k], t);
      if (!p.ok) return;
      R.paid[R.k] = p.paid;
      if (G.solo) { c.soloPay('metoo', 'say'); c.calm(); } else c.pay(t, 10);
      c.render();
    },
    next() { const R = S(); if (R.k >= 1) return; R.k = 1; R.ex = false; c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'mt-team') this.team(+(el.dataset.t as string));
      else if (name === 'mt-ex') { S().ex = !S().ex; c.render(); }
      else if (name === 'mt-next') this.next();
      else if (name === 'mt-again') c.soft();
    },
    key(k: string) { if (k === 'ArrowRight' || k === ' ') { this.next(); return true; } return false; },
  };
}
