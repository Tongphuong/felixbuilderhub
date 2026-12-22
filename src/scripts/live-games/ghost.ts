// R2L-LIVE-MIX: round "Từ bóng ma". The book reads a sentence and goes silent just before its LAST content word; the class shouts it.
// The stop time comes from the word timings when the pack has them, else it is spread evenly inside the sentence (live-mix.mjs ghostPlan).
import { ghostPlan, ghostSplit } from '../../lib/osad-games/live-mix.mjs';

export function createGhost(c: any) {
  const S = () => c.G().gh;
  const cur = () => S().plan[S().k];
  const wave = [6, 12, 20, 9, 16, 24, 14, 8, 18, 11, 22, 10, 6].map(h => `<i style="height:${h}px"></i>`).join('');
  return {
    enter() {
      const G = c.G();
      G.gh = { plan: ghostPlan(c.T.pack.sentences, 6), k: 0, phase: 'idle', who: -1 };
      c.render();
      c.T.timer = setTimeout(() => this.play(), 600);
    },
    // phases: 'play' (the book is reading), 'wait' (silent, the class shouts), 'shown' (the word is on screen)
    play() {
      const G = c.G(), R = S(), it = cur();
      if (!it) return;
      c.stopAll();
      R.phase = 'play'; c.render();
      const s = c.T.pack.sentences[it.si];
      c.audio.playSeg(s.s, it.stop, G.fast, null, () => { if (G.gh === R && R.phase === 'play') { R.phase = 'wait'; c.render(); } });
    },
    rest() { // after the word is shown, the book finishes the sentence
      const it = cur(), s = c.T.pack.sentences[it.si];
      c.audio.playSeg(it.stop, s.e, c.G().fast, null, null);
    },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo;
      if (!R.plan.length) {
        return `${c.hdr(c.chips(-1))}<div class="stage"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem">Truyện này chưa có câu nào để chơi vòng này. Mình sang vòng tiếp nhé!</div></div><div class="ctl"><span class="grow"></span>${c.nextBtn()}</div>`;
      }
      const it = cur(), s = c.T.pack.sentences[it.si], sp = ghostSplit(it), last = R.k >= R.plan.length - 1, shown = R.phase === 'shown';
      const gap = shown ? `<span class="gword">${c.esc(sp.word)}</span>` : '<span class="gw-blank">👻 ?????</span>';
      const text = `${c.esc(sp.before)} ${gap}${c.esc(sp.after)}`;
      const bar = R.phase === 'play' ? `<span>🔊 Sách đang đọc…</span><span class="wave live">${wave}</span><span class="stopx">⏸ dừng trước từ cuối</span>`
        : shown ? `<span>✓ Từ còn thiếu là “${c.esc(sp.word)}”</span>` : `<span>🤫 Sách đã im lặng: hô từ còn thiếu!</span><span class="wave">${wave}</span>`;
      const label = solo ? 'Nghe sách, đến chỗ im lặng thì con hô to từ còn thiếu' : 'Nghe sách, đến chỗ im lặng thì hô to từ còn thiếu';
      const btns = solo ? `<button class="btn tm t1${R.who === 0 ? ' chosen' : ''}" data-act="gh-team" data-t="0"${shown ? ' disabled' : ''}><i>☀</i>${c.esc(G.names[0])} +10</button>`
        : G.names.map((_: string, i: number) => c.teamBtn(i, 'gh-team', { label: '+10', disabled: shown, chosen: R.who === i })).join('');
      return `${c.hdr(c.chips(-1))}
        <div class="stage two"><div class="card gtxt"><div class="label">${label}</div><div class="heard" lang="en">${text}</div><div class="sndbar">${bar}</div></div>
        <div class="side"><div class="sidepic" style="--np:${c.T.np}"><div class="pc" style="--p:${s.si}">${c.crop()}</div></div></div></div>
        <div class="ctl"><button class="btn" data-act="gh-again">🔊 Nghe lại</button><button class="btn" data-act="gh-show"${shown ? ' disabled' : ''}>👁 Hiện từ</button>${btns}
        <span class="tip ink">Câu ${R.k + 1}/${R.plan.length}</span><span class="grow"></span>${last ? c.nextBtn() : '<button class="btn sun" data-act="gh-next">Câu tiếp ▶</button>'}</div>`;
    },
    team(t: number) {
      const G = c.G(), R = S();
      if (!R.plan.length || R.phase === 'shown') return;
      c.stopAll();
      if (G.solo) c.soloPay('ghost', 'shout'); else c.pay(t, 10);
      R.who = G.solo ? 0 : t; R.phase = 'shown';
      c.render(); this.rest();
    },
    show() {
      const G = c.G(), R = S();
      if (!R.plan.length || R.phase === 'shown') return;
      c.stopAll();
      if (G.solo) c.soloPay('ghost', 'show'); // the Monster gets the word nobody shouted
      R.who = -1; R.phase = 'shown';
      c.render(); this.rest();
    },
    next() { const R = S(); if (R.k + 1 >= R.plan.length) return; c.stopAll(); R.k++; R.phase = 'idle'; R.who = -1; c.render(); c.T.timer = setTimeout(() => this.play(), 500); },
    act(name: string, el: HTMLElement) {
      if (name === 'gh-team') this.team(+(el.dataset.t as string));
      else if (name === 'gh-again') { if (S().phase !== 'shown') this.play(); else { const it = cur(), s = c.T.pack.sentences[it.si]; c.audio.playSeg(s.s, s.e, c.G().fast, null, null); } }
      else if (name === 'gh-show') this.show();
      else if (name === 'gh-next') this.next();
    },
    key(k: string) { if (k === ' ') { this.act('gh-again', document.body); return true; } if (k === 'ArrowRight') { this.next(); return true; } return false; },
    resume() { const R = S(); if (R && R.phase === 'play') R.phase = 'wait'; },
  };
}
