// R2L-LIVE-MIX: round "Đấu quái vật". The whole class (or the one kid) fights one Monster with the quiz questions.
// Rules in live-mix.mjs (battleInit / battleOptions / battleAnswer / battleNext / battlePay). Never a harsh line, never a child named as the one who lost.
import { battleInit, battleOptions, battleAnswer, battleNext, battlePay, BATTLE_HP } from '../../lib/osad-games/live-mix.mjs';

export function createBattle(c: any) {
  const S = () => c.G().bat;
  const quiz = () => c.T.pack.extra.quiz;
  const qi = () => S().queue[S().k];
  const opts = () => battleOptions(quiz()[qi()].a, c.G().seed, qi());
  return {
    enter() { const G = c.G(); G.bat = battleInit(quiz().length, G.seed, !!G.solo); c.render(); },
    mood() { const R = S(); return R.over === 'win' ? 'ouch' : R.over === 'lose' ? 'yum' : R.res === 'right' ? 'ouch' : 'calm'; },
    bar() {
      const G = c.G(), R = S(), hearts = '❤️'.repeat(R.hearts) + '🤍'.repeat(Math.max(0, (G.solo ? 3 : 5) - R.hearts));
      const who = G.solo ? `<span class="team t1"><i>☀</i>${c.esc(G.names[0])}<span class="pts hearts">${hearts}</span></span>` : `<span class="team t1"><i>👥</i>Cả lớp<span class="pts hearts">${hearts}</span></span>`;
      return c.hdr(`<div class="teams solo" id="teams">${who}<span class="team mn"><i>${c.monster(this.mood(), 'face')}</i>Quái vật</span></div>`);
    },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo, who = solo ? 'con' : 'cả lớp';
      const mood = this.mood();
      const seg = Array.from({ length: BATTLE_HP }, (_, i) => `<i class="${i < R.hp ? 'on' : 'lost'}"></i>`).join('');
      let say = '', card: string;
      if (R.over) {
        const win = R.over === 'win', lose = R.over === 'lose';
        const big = win ? `🎉 Quái vật gục rồi! ${solo ? 'Con giỏi quá!' : 'Cả lớp giỏi quá!'}` : lose ? 'Quái vật thắng lần này, lần sau mình thắng nhé!' : `Hết câu hỏi rồi! Quái vật còn ${R.hp} máu, lần sau mình hạ nó nhé!`;
        const sub = win ? (solo ? 'Con được +10 điểm' : 'Mỗi đội được +10 điểm') : (solo ? 'Con đã cố gắng rất tốt!' : 'Cả lớp đã cố gắng rất tốt!');
        card = `<div class="card q bm over"><div class="bigline${win ? ' good' : ''}">${big}</div><div class="msgline ${win ? 'good' : 'soft'}">${sub}</div></div>`;
        say = win ? `<div class="say dn" role="status">Ui da!<small>Quái vật hết máu rồi</small></div>` : lose ? `<div class="say up" role="status">Hì hì!<small>Mình đấu lại nhé</small></div>` : '';
      } else {
        const q = quiz()[qi()], o = opts();
        const ans = o.map((a: any, i: number) => {
          const cls = R.res ? (a.correct ? ' right' : R.tapped === i ? ' wrong' : '') : '';
          return `<button class="a${cls}" data-act="bat-pick" data-i="${i}"${R.res ? ' disabled' : ''}><b>${'ABC'[i]}</b>${c.esc(a.text)}</button>`;
        }).join('');
        const right = o.find((a: any) => a.correct).text;
        const line = !R.res ? '' : R.res === 'right'
          ? `<div class="msgline good" role="status">✓ Đúng rồi! ${solo ? 'Con' : 'Cả lớp'} giỏi quá, quái vật còn ${R.hp} máu.</div>`
          : `<div class="msgline soft" role="status">Không sao${solo ? ' con' : ''}! Đáp án là “${c.esc(right)}”. Mình chơi tiếp nhé.</div>`;
        card = `<div class="card q bm"><div class="qhead"><span class="qno">${R.k + 1}</span><span class="qtxt">${c.esc(q.q)}</span></div><div class="ans">${ans}</div>${line}</div>`;
        if (R.res === 'right') say = `<div class="say dn" role="status">Ui da!<small>Quái vật mất 1 máu</small></div>`;
        else if (R.res === 'wrong') say = `<div class="say up" role="status">Gần rồi!<small>Thử câu khác nhé</small></div>`;
      }
      const foot = R.over ? `<span class="grow"></span>${c.nextBtn()}`
        : `<span class="tip" style="color:var(--ink);text-shadow:none">Chạm đáp án ${who} chọn</span><span class="grow"></span>${R.res ? '<button class="btn sun" data-act="bat-next">Câu tiếp ▶</button>' : c.nextBtn(true)}`;
      return `${this.bar()}<div class="stage solo2"><div class="main">${card}</div>
        <div class="den"><div class="hp"><div class="l"><b>Máu quái vật</b><span>${R.hp}/${BATTLE_HP}</span></div><div class="seg">${seg}</div></div>${say}${c.monster(mood, 'mon ' + mood)}</div></div>
        <div class="ctl">${foot}</div>`;
    },
    pick(i: number) {
      const G = c.G(), R = S();
      if (R.res || R.over) return;
      const o = opts();
      if (!(i >= 0 && i < o.length)) return;
      G.bat = battleAnswer(R, o, i);
      if (G.bat.res === 'right') c.audio.ding(3); else c.audio.bonk();
      if (G.bat.over === 'win' && !G.bat.paid) { G.scores = battlePay(G.scores, !!G.solo); G.bat.paid = true; c.audio.tada(); }
      c.render();
    },
    next() { const G = c.G(); if (!S().res) return; G.bat = battleNext(S()); c.render(); },
    act(name: string, el: HTMLElement) {
      if (name === 'bat-pick') this.pick(+(el.dataset.i as string));
      else if (name === 'bat-next') this.next();
    },
    // keys 1-3 / a-c choose an answer, Enter or the right arrow goes on
    key(k: string) {
      const x = k.length === 1 ? k.toLowerCase() : k;
      if (/^[1-3]$/.test(x)) { this.pick(+x - 1); return true; }
      if (x === 'a' || x === 'b' || x === 'c') { this.pick('abc'.indexOf(x)); return true; }
      if (x === 'ArrowRight') { this.next(); return true; }
      return false;
    },
  };
}
