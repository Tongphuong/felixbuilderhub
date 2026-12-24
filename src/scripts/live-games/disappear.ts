// R2L-LIVE-LADDER step 5 "Truyện biến mất": the class reads the story's 5 short lines aloud; each tap more words disappear, until only the
// pictures are left (pictures A6, A6b). Stage 1 full, 2 key words hidden, 3 + half of the other words, 4 only the starters, 5 empty.
// Reaching stage 5 pays every team +10 once (the kid +10 when solo).
import { disTokens, disHidden } from '../../lib/osad-games/live-mix.mjs';

export function createDisappear(c: any) {
  const S = () => c.G().di;
  const lines = () => (c.T.retell ? c.T.retell.lines : []);
  const canPlay = () => !!(c.T.retell && c.T.retell.blobs);
  function playFrom(i: number, tok: number) {
    const R = S();
    if (i >= lines().length || tok !== R.tok) { R.playing = false; c.render(); return; }
    c.playClip(i, () => { if (S() && tok === S().tok) playFrom(i + 1, tok); });
  }
  const bar = (w: number, rest: boolean) => `<span class="ld-bl${rest ? ' r' : ''}" style="width:${Math.max(2.5, w * 0.72).toFixed(1)}rem"></span>`;
  function lineHtml(i: number, stage: number) {
    const ln = lines()[i], tk = disTokens(ln.say, ln.keys), hid = disHidden(tk, stage, c.G().seed, i);
    if (stage >= 5) return '';
    const out: string[] = [];
    let run = 0, runKey = false;
    const flush = () => { if (run) { out.push(bar(run, !runKey)); run = 0; } };
    tk.forEach((t: any, k: number) => {
      if (hid[k]) { if (run && runKey !== t.key) flush(); runKey = t.key; run += t.w.length + 1; return; }
      flush();
      out.push(stage === 4 && t.starter ? `<span class="ld-st">${c.esc(t.w)}</span>` : c.esc(t.w));
    });
    flush();
    return out.join(' ');
  }
  return {
    enter() { const G = c.G(); G.di = { stage: 1, paid: false, playing: false, tok: 0 }; c.render(); },
    resume() { const R = S(); R.playing = false; },
    html() {
      const G = c.G(), R = S(), np = c.T.np, st = R.stage, solo = !!G.solo;
      const size = np > 5 ? '1.625rem' : '2.125rem';
      const rows = lines().map((_: any, i: number) => `<div class="ld-sl" style="font-size:${size};min-height:${np > 5 ? '3.5rem' : '4.25rem'}"><span class="ld-sq" style="--p:${i};--w:3.25rem;--np:${np};--img:url('${c.T.picUrl}')"></span><div lang="en">${lineHtml(i, st)}</div></div>`).join('');
      const sub = st >= 5 ? `Giỏi quá! ${solo ? 'Con kể lại' : 'Cả lớp kể lại'} cả truyện, chỉ nhìn tranh nhé` : solo ? 'Con đọc to, nhìn tranh để nhớ' : 'Cả lớp đọc to cùng nhau, nhìn tranh để nhớ';
      const dots = [1, 2, 3, 4, 5].map(i => `<i class="${i < st ? 'd' : i === st ? 'c' : ''}"></i>`).join('');
      return `${c.hdr(c.chips(-1))}
        <div class="stage"><div class="ld-card" style="flex:1;gap:0.5rem;justify-content:center;padding:0.75rem 1.125rem"><div class="ld-sub" style="font-size:1.125rem;color:var(--ink)">${sub}</div>${rows}</div></div>
        <div class="ctl">${canPlay() ? `<button class="btn" data-act="di-play">${R.playing ? '❚❚ Dừng' : '🔊 Nghe câu'}</button>` : ''}<button class="btn" data-act="di-back"${st <= 1 ? ' disabled' : ''}>← Hiện lại</button>
         <div class="ld-dots" style="background:#ffffffcc;border-radius:62.4375rem;padding:0.375rem 0.875rem"><span>Lần ${st}/5</span>${dots}</div><span class="grow"></span>${st >= 5 ? c.nextBtn() : `<button class="btn sun" data-act="di-more">Xoá thêm ➜</button>${c.nextBtn(true)}`}</div>`;
    },
    more() {
      const G = c.G(), R = S();
      if (R.stage >= 5) return;
      c.stopAll(); R.playing = false; R.tok++;
      R.stage++;
      if (R.stage >= 5 && !R.paid) {
        R.paid = true;
        if (G.solo) c.soloPay('disappear', 'done'); else G.names.forEach((_: string, i: number) => c.pay(i, 10));
        c.audio.tada();
      }
      c.render();
    },
    back() { const R = S(); if (R.stage <= 1) return; c.stopAll(); R.playing = false; R.tok++; R.stage--; c.render(); },
    play() {
      const R = S();
      if (!canPlay()) return;
      if (R.playing) { c.stopAll(); R.playing = false; R.tok++; c.render(); return; }
      R.playing = true; R.tok++; c.render();
      playFrom(0, R.tok);
    },
    act(name: string) {
      if (name === 'di-more') this.more(); else if (name === 'di-back') this.back(); else if (name === 'di-play') this.play();
    },
    key(k: string) {
      if (k === 'ArrowRight' || k === ' ') { this.more(); return true; }
      if (k === 'ArrowLeft') { this.back(); return true; }
      return false;
    },
  };
}
