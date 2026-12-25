// R2L-LIVE-MAKE step 7 "Ghế nóng": one team sits as a story character and answers as "I …", the others ask (pictures M5, M5b).
// One kid: the kid is the character and Coach Felix asks (picture M6).
import { nextAsker, SEAT_MAX } from '../../lib/osad-games/live-mix.mjs';

export function createSeat(c: any) {
  const S = () => c.G().se;
  const data = () => c.T.talk.seat;
  // the Vietnamese label when there is one, else the English name
  const label = () => (data().vi ? c.esc(data().vi) : `<span lang="en">${c.esc(data().who)}</span>`);
  const teamHtml = () => {
    const G = c.G(), R = S(), last = R.k >= G.n - 1;
    const hints = R.hints
      ? `<div class="mk-qs" lang="en"><div class="ld-sub" lang="vi">Câu hỏi gợi ý</div>${data().qs.map((q: string) => `<div class="mk-qh"><b>❓</b>${c.esc(q)}</div>`).join('')}</div>`
      : '<div class="mk-hid mk-hidq">Câu hỏi gợi ý đang ẩn · bấm “Gợi ý câu hỏi” khi lớp cần giúp</div>';
    return `${c.hdr(c.chips(R.k))}
      <div class="ld-row"><div class="mk-char"><span class="fire">🔥 Ghế nóng: ${c.esc(G.names[R.k])}</span>${c.ldPic(0, '', 'height:13.5rem')}<div class="nm">Bạn là ${label()}</div><span class="mk-who">Cả lớp hỏi, bạn trả lời như ${label()}</span></div>
        <div class="ld-card mk-mid"><div class="ld-q mk-askq" lang="en">Ask ${c.esc(data().who)} a question!</div>
        <div class="mk-line"><span class="ld-sub">Trả lời bằng</span><span class="ld-chip st mk-st" lang="en">I …</span></div>${hints}</div></div>
      <div class="ctl"><button class="btn" data-act="se-hint">${R.hints ? '🙈 Ẩn gợi ý' : '💡 Gợi ý câu hỏi'}</button>${c.teamBtn(R.asker, 'se-ask', { label: '+10 Câu hỏi hay', disabled: R.asked >= SEAT_MAX })}${c.teamBtn(R.k, 'se-ans', { label: '+10 Trả lời', disabled: R.answered >= SEAT_MAX })}${c.softBtn('se-again')}<span class="grow"></span>${last ? c.nextBtn() : '<button class="btn sun" data-act="se-next">Đổi người ngồi ▶</button>'}</div>`;
  };
  const soloHtml = () => {
    const G = c.G(), R = S(), done = R.seen.length >= data().qs.length;
    return `${c.hdr(c.chipsListening())}
      <div class="stage solo2"><div class="main"><div class="ld-card mk-solo"><div class="mk-fire">🔥 Ghế nóng · Con là ${label()}</div>
        <div class="ld-sub">Coach Felix hỏi, con trả lời bằng tiếng Anh nhé</div>
        <div class="ld-q mk-soloq" lang="en">${c.esc(data().qs[R.k])}</div>
        <div class="mk-line"><span class="ld-sub">Trả lời bằng</span><span class="ld-chip st mk-st" lang="en">I …</span></div>
        <div class="msgline soft">Quái vật chỉ ngồi nghe thôi: con nói hay thì con được điểm, không ai bị trừ.</div></div></div>
        <div class="den"><div class="say up" role="status">Con nói hay quá!<small>Quái vật thích nghe lắm</small></div>${c.monster('calm', 'mon calm')}</div></div>
      <div class="ctl"><button class="btn" data-act="se-other">💡 Câu hỏi khác</button>${c.teamBtn(0, 'se-ans', { label: '+10 Nói hay!', disabled: R.paid.includes(R.k) })}${c.softBtn('se-again')}<span class="grow"></span>${done ? c.nextBtn() : '<button class="btn sun" data-act="se-next">Câu tiếp ▶</button>'}</div>`;
  };
  return {
    enter() {
      const G = c.G();
      G.se = G.solo ? { k: 0, seen: [0], paid: [] } : { k: 0, asker: nextAsker(0, 0, G.n), asked: 0, answered: 0, hints: false };
      if (!G.solo) G.turn = 0;
      c.render();
    },
    html() { return c.G().solo ? soloHtml() : teamHtml(); },
    ask() {
      const G = c.G(), R = S();
      if (G.solo || R.asked >= SEAT_MAX) return;
      R.asked++; c.pay(R.asker, 10); R.asker = nextAsker(R.asker, R.k, G.n); c.render();
    },
    answer() {
      const G = c.G(), R = S();
      if (G.solo) {
        if (R.paid.includes(R.k)) return;
        R.paid.push(R.k); c.soloPay('seat', 'answer'); c.calm(); c.render(); return;
      }
      if (R.answered >= SEAT_MAX) return;
      R.answered++; c.pay(R.k, 10); c.render();
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo) { if (t === 0) this.answer(); return; }
      if (t === R.k) this.answer(); else if (t === R.asker) this.ask();
    },
    visit(i: number) { const R = S(); R.k = i; if (!R.seen.includes(i)) R.seen.push(i); c.render(); },
    next() {
      const G = c.G(), R = S();
      if (G.solo) {
        const n = data().qs.length;
        for (let d = 1; d <= n; d++) { const i = (R.k + d) % n; if (!R.seen.includes(i)) { this.visit(i); return; } }
        return;
      }
      if (R.k >= G.n - 1) return;
      R.k++; R.asker = nextAsker(R.k, R.k, G.n); R.asked = 0; R.answered = 0; R.hints = false; G.turn = R.k; c.render();
    },
    act(name: string) {
      if (name === 'se-ask') this.ask();
      else if (name === 'se-ans') this.answer();
      else if (name === 'se-next') this.next();
      else if (name === 'se-other') this.visit((S().k + 1) % data().qs.length);
      else if (name === 'se-hint') { S().hints = !S().hints; c.render(); }
      else if (name === 'se-again') c.soft();
    },
    key(k: string) { if (k === 'ArrowRight' || k === ' ') { this.next(); return true; } return false; },
  };
}
