// R2L-LIVE-MAKE step 7 "Kết thúc mới": the last picture is hidden, every team tells its own ending, the class votes, then the story's own
// ending is shown (pictures M4, M4b, M4c). One kid tells once, then sees the story's ending (no vote).
import { payOnce, endingVote } from '../../lib/osad-games/live-mix.mjs';

export function createEnding(c: any) {
  const S = () => c.G().en;
  const lastLine = () => (c.T.retell && c.T.retell.lines[c.T.np - 1] ? c.T.retell.lines[c.T.np - 1].say : '');
  const tellHtml = () => {
    const G = c.G(), R = S(), np = c.T.np, solo = !!G.solo;
    const pics = Array.from({ length: np - 1 }, (_, i) => c.ldPic(i, '', '', `<b>${i + 1}</b>`)).join('') + '<div class="ld-pic slot" style="--np:' + np + '" aria-label="Tranh cuối đang ẩn">❔</div>';
    const buttons = solo ? c.payBtns('en-team', R.told, '+10 Đã kể') : c.payBtns('en-team', R.told, 'Đã kể ✓ +10');
    const next = solo ? '<button class="btn sun" data-act="en-real">Xem kết thúc của truyện ▶</button>' : '<button class="btn sun" data-act="en-vote">Bình chọn ▶</button>';
    return `${c.hdr(c.chips(-1))}
      <div class="stage"><div class="ld-card mk-head"><div><div class="ld-q" lang="en">Make a new ending!</div><div class="ld-sub">Tranh cuối đang ẩn. ${solo ? 'Con kể một kết thúc của riêng mình.' : 'Mỗi đội kể một kết thúc của riêng mình.'}</div></div><span class="grow"></span><span class="ld-chip st mk-st" lang="en">Then …</span></div>
      <div class="ld-pics">${pics}</div></div>
      <div class="ctl">${buttons}${c.softBtn('en-again')}<span class="grow"></span>${next}</div>`;
  };
  const voteHtml = () => {
    const G = c.G(), R = S(), done = R.win >= 0;
    const cards = G.names.map((n: string, i: number) => `<button class="v t${i + 1}${done ? (R.win === i ? ' win' : ' off') : ''}" data-act="en-win" data-t="${i}"${done ? ' disabled' : ''}><b>${c.TEAMS[i].icon} ${c.esc(n)}</b><span>${done && R.win !== i ? 'Kể hay lắm!' : '🏆 Đội này thắng +10'}</span></button>`).join('');
    return `${c.hdr(c.chips(-1))}
      <div class="stage"><div class="ld-card mk-title"><div class="ld-q">🗳️ Cả lớp bình chọn — giơ tay!</div><div class="ld-sub">(Không bầu cho đội mình)</div></div>
      <div class="mk-vote">${cards}</div></div>
      <div class="ctl"><span class="tip mk-tip">${done ? '' : 'Đếm tay, rồi chạm đội được nhiều tay nhất.'}</span><span class="grow"></span><button class="btn sun" data-act="en-real">Xem kết thúc của truyện ▶</button></div>`;
  };
  const realHtml = () => {
    const np = c.T.np, line = lastLine(), clip = !!(line && c.T.retell.blobs);
    const dots = Array.from({ length: np }, (_, i) => `<i class="${i < np - 1 ? 'd' : 'c'}"></i>`).join('');
    return `${c.hdr(c.chips(-1))}
      <div class="ld-row"><div class="mk-side mk-vstrip">${c.strip(np, c.T.picUrl, [...Array(np).keys()], np - 1, '3.5rem')}</div>
        <div class="mk-side">${c.ldPic(np - 1, '', 'height:26.5rem')}<div class="ld-dots"><span>Tranh ${np}/${np}</span>${dots}</div></div>
        <div class="ld-card mk-mid"><div class="ld-sub">Kết thúc trong truyện</div>${line ? `<div class="ld-q mk-real" lang="en">${c.esc(line)}</div>` : ''}<div class="ld-sub">Kết thúc của ${c.G().solo ? 'con' : 'các con'} hay không kém!</div></div></div>
      <div class="ctl">${clip ? '<button class="btn" data-act="en-hear">🔊 Nghe câu</button>' : ''}<span class="grow"></span>${c.nextBtn()}</div>`;
  };
  return {
    enter() { c.G().en = { stage: 'tell', told: [], win: -1 }; c.render(); },
    head() {
      const R = S(), st = R ? R.stage : 'tell';
      return st === 'vote' ? 'Cả lớp chọn kết thúc hay nhất' : st === 'real' ? 'Kết thúc thật của truyện' : '';
    },
    html() { const st = S().stage; return st === 'vote' ? voteHtml() : st === 'real' ? realHtml() : tellHtml(); },
    tell(t: number) {
      const G = c.G(), R = S();
      if (R.stage !== 'tell' || (G.solo && t !== 0)) return;
      const p = payOnce(R.told, t);
      if (!p.ok) return;
      R.told = p.paid;
      if (G.solo) { c.soloPay('ending', 'tell'); c.calm(); } else c.pay(t, 10);
      c.render();
    },
    win(t: number) {
      const G = c.G(), R = S();
      if (R.stage !== 'vote') return;
      const v = endingVote(R.win, t, G.n);
      if (!v.ok) return;
      R.win = v.win; c.pay(t, 10); c.render();
    },
    team(t: number) { if (S().stage === 'vote') this.win(t); else this.tell(t); },
    vote() { const R = S(); if (c.G().solo || R.stage !== 'tell') return; R.stage = 'vote'; c.render(); },
    real() { const R = S(); if (R.stage === 'real') return; R.stage = 'real'; c.render(); },
    hear() { c.playClip(c.T.np - 1, null); },
    resume() {},
    act(name: string, el: HTMLElement) {
      if (name === 'en-team') this.tell(+(el.dataset.t as string));
      else if (name === 'en-win') this.win(+(el.dataset.t as string));
      else if (name === 'en-vote') this.vote();
      else if (name === 'en-real') this.real();
      else if (name === 'en-hear') this.hear();
      else if (name === 'en-again') c.soft();
    },
    key(k: string) {
      if (k !== 'ArrowRight' && k !== ' ') return false;
      const R = S();
      if (R.stage === 'tell' && !c.G().solo) this.vote(); else this.real();
      return true;
    },
  };
}
