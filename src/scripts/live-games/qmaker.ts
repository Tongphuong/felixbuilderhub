// R2L-LIVE-MAKE step 7 "Đặt câu hỏi": one team asks about the story, the next team answers (picture M3). One kid asks Coach Felix.
import { qmakerTurn, qmakerTurns } from '../../lib/osad-games/live-mix.mjs';

const WORDS = ['Who …?', 'What …?', 'Where …?', 'Why …?', 'How …?'];

export function createQmaker(c: any) {
  const S = () => c.G().qm;
  const turn = () => (c.G().solo ? { asker: 0, answerer: -1 } : qmakerTurn(S().k, c.G().n));
  return {
    enter() { const G = c.G(); G.qm = { k: 0, ask: false, ans: false }; if (!G.solo) G.turn = 0; c.render(); },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo, t = turn(), last = R.k >= qmakerTurns(G.n, solo) - 1;
      const who = solo
        ? `<span class="tm2 t1"><i>☀</i>Con hỏi</span><span class="mk-arr">➜</span><span class="tm2 mn">Coach Felix trả lời</span>`
        : `<span class="tm2 t${t.asker + 1}"><i>${c.TEAMS[t.asker].icon}</i>${c.esc(G.names[t.asker])} hỏi</span><span class="mk-arr">➜</span><span class="tm2 t${t.answerer + 1}"><i>${c.TEAMS[t.answerer].icon}</i>${c.esc(G.names[t.answerer])} trả lời</span>`;
      const buttons = solo
        ? c.teamBtn(0, 'qm-ask', { label: '+10 Câu hỏi hay', disabled: R.ask })
        : c.teamBtn(t.asker, 'qm-ask', { label: '+10 Câu hỏi hay', disabled: R.ask }) + c.teamBtn(t.answerer, 'qm-ans', { label: '+10 Trả lời', disabled: R.ans });
      return `${c.hdr(c.chips(solo ? -1 : t.asker))}
        <div class="stage"><div class="ld-card mk-strip"><span class="ld-sub">Nhìn tranh để nghĩ câu hỏi</span>${c.strip(c.T.np, c.T.picUrl, [...Array(c.T.np).keys()], -1, '4.5rem')}<span class="grow"></span><span class="mk-cnt">Lượt ${R.k + 1}</span></div>
          <div class="ld-card mk-mid mk-ctr"><div class="mk-turn">${who}</div>
          <div class="ld-q mk-ask" lang="en">Ask a question about the story!</div>
          <div class="mk-w" lang="en">${WORDS.map(w => `<span class="ld-chip">${w}</span>`).join('')}</div>
          <div class="mk-line"><span class="ld-sub">Ví dụ câu hỏi</span><span class="ld-chip st mk-st" lang="en">What does … eat?</span></div></div></div>
        <div class="ctl">${buttons}${c.softBtn('qm-again')}<span class="grow"></span>${last ? c.nextBtn() : '<button class="btn sun" data-act="qm-next">Lượt tiếp ▶</button>'}</div>`;
    },
    ask() {
      const G = c.G(), R = S();
      if (R.ask) return;
      R.ask = true;
      if (G.solo) { c.soloPay('qmaker', 'ask'); c.calm(); } else c.pay(turn().asker, 10);
      c.render();
    },
    answer() {
      const G = c.G(), R = S();
      if (G.solo || R.ans) return;
      R.ans = true; c.pay(turn().answerer, 10); c.render();
    },
    team(t: number) {
      const G = c.G(), at = turn();
      if (G.solo) { if (t === 0) this.ask(); return; }
      if (t === at.asker) this.ask(); else if (t === at.answerer) this.answer();
    },
    next() {
      const G = c.G(), R = S();
      if (R.k >= qmakerTurns(G.n, !!G.solo) - 1) return;
      R.k++; R.ask = false; R.ans = false;
      if (!G.solo) G.turn = turn().asker;
      c.render();
    },
    act(name: string) {
      if (name === 'qm-ask') this.ask();
      else if (name === 'qm-ans') this.answer();
      else if (name === 'qm-next') this.next();
      else if (name === 'qm-again') c.soft();
    },
    key(k: string) { if (k === 'ArrowRight' || k === ' ') { this.next(); return true; } return false; },
  };
}
