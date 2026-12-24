// R2L-LIVE-LADDER step 4 "Đúng thì đứng": a story sentence, true or with one word swapped; the class stands (true) or sits (false).
// Items come from the story's own "fix" data, only where the swap really changes the sentence (live-mix.mjs truefalseItems).
// One kid: the kid against the Monster; the teacher taps the sign the kid chose (pictures A4, A4b, A10).
import { truefalseItems, lieLocate, payOnce, BATTLE_HP, battleInit, battleAnswer, battleNext, battlePay } from '../../lib/osad-games/live-mix.mjs';

export function createTrueFalse(c: any) {
  const S = () => c.G().tf;
  const sents = () => c.T.pack.sentences;
  // the sentence with the fake word struck (`strike`) or the real word in green (`mark`)
  function split(it: any) {
    const text = sents()[it.s].text, at = lieLocate(text, it.word);
    if (!at) return { a: c.esc(text), b: '', was: '', fake: '' };
    const was = text.slice(at.i, at.i + at.len), cap = was[0] === was[0].toUpperCase();
    return { a: c.esc(text.slice(0, at.i)), b: c.esc(text.slice(at.i + at.len)), was: c.esc(was), fake: c.esc(cap ? it.fake[0].toUpperCase() + it.fake.slice(1) : it.fake) };
  }
  const sign = (up: boolean, cls = '', tag = 'div', extra = '') => `<${tag} class="ld-sign ${up ? 'up' : 'dn'}${cls}"${extra}><span class="e">${up ? '🧍' : '🪑'}</span><b>${up ? 'ĐỨNG' : 'NGỒI'}</b><span lang="en" style="font-size:2rem;font-weight:700">= ${up ? 'True' : 'False'}</span></${tag}>`;
  const smallSign = (up: boolean, cls = '', tag = 'div', extra = '') => `<${tag} class="ld-sign ${up ? 'up' : 'dn'} sm${cls}"${extra} style="min-height:6.5rem"><span class="e">${up ? '🧍' : '🪑'}</span><div><b>${up ? 'ĐỨNG' : 'NGỒI'}</b><br><span lang="en">${up ? 'True' : 'False'}</span></div></${tag}>`;
  return {
    enter() {
      const G = c.G(), items = truefalseItems(sents(), c.T.pack.extra.fix, G.seed);
      const b = battleInit(items.length, G.seed, !!G.solo);
      const maxHp = Math.max(2, Math.min(BATTLE_HP, items.length - 1)); // fewer sentences than 7: the Monster has fewer lives, so the kid can still win
      G.tf = { items, k: 0, shown: false, paid: [], ...(G.solo ? { b: { ...b, queue: items.map((_: any, i: number) => i), hp: maxHp }, maxHp } : {}) };
      c.render();
    },
    bar() {
      const G = c.G(), R = S();
      if (!G.solo) return c.hdr(c.chips(-1));
      const b = R.b, hearts = '❤️'.repeat(b.hearts) + '🤍'.repeat(Math.max(0, 3 - b.hearts));
      const mood = b.over === 'win' ? 'ouch' : b.over === 'lose' ? 'yum' : b.res === 'right' ? 'ouch' : 'calm';
      return c.hdr(`<div class="teams solo" id="teams"><span class="team t1"><i>☀</i>${c.esc(G.names[0])}<span class="pts hearts">${hearts}</span></span><span class="team mn"><i>${c.monster(mood, 'face')}</i>Quái vật</span></div>`);
    },
    html() {
      const G = c.G(), R = S();
      if (!R.items.length) return `${c.hdr(c.chips(-1))}<div class="stage"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem">Truyện này chưa có câu nào để chơi vòng này. Mình sang vòng tiếp nhé!</div></div><div class="ctl"><span class="grow"></span>${c.nextBtn()}</div>`;
      return G.solo ? this.soloView() : this.teamView();
    },
    teamView() {
      const G = c.G(), R = S(), it = R.items[R.k], n = R.items.length, last = R.k >= n - 1, sp = split(it);
      const pay = c.payBtns('tf-team', R.paid, '+10', -1, !R.shown);
      const foot = `<span class="grow"></span>${last ? c.nextBtn() : `<button class="btn sun" data-act="tf-next">Câu tiếp ▶</button>${c.nextBtn(true)}`}`;
      if (!R.shown) {
        return `${c.hdr(c.chips(-1))}
          <div class="stage"><div class="ld-card" style="flex:none;align-items:center;gap:0.375rem;padding:1.125rem 1.5rem"><div class="ld-sub" style="font-size:1.125rem">Câu ${R.k + 1}/${n} · Cả lớp: đứng hay ngồi?</div><div class="ld-bigs" lang="en">${c.esc(it.shown)}</div></div>
          <div style="display:flex;gap:1.125rem;flex:1;min-height:0">${sign(true)}${sign(false)}</div></div>
          <div class="ctl"><button class="btn" data-act="tf-show">👁 Hiện đáp án</button><span class="tip ink">Cả đội làm đúng thì chạm tên đội +10:</span>${pay}${foot}</div>`;
      }
      const sent = it.isFalse
        ? `<div class="ld-bigs" lang="en">${sp.a}<s>${sp.fake}</s>${sp.b}</div><div class="ld-bigs" lang="en" style="font-size:3.25rem;color:#13843f">${sp.a}<u>${sp.was}</u>${sp.b}</div>`
        : `<div class="ld-bigs" lang="en" style="color:#13843f">${c.esc(it.text)}</div>`;
      const verdict = it.isFalse ? `<span lang="en">FALSE</span> · Câu này sai: cả lớp ngồi là đúng rồi!` : `<span lang="en">TRUE</span> · Câu này đúng: cả lớp đứng là đúng rồi!`;
      const pic = sents()[it.s].si;
      return `${c.hdr(c.chips(-1))}
        <div class="ld-row"><div class="ld-col"><div class="ld-card" style="align-items:center;gap:0.625rem;padding:1.125rem 1.5rem"><div class="ld-sub" style="font-size:1.125rem">Câu ${R.k + 1}/${n}</div>${sent}</div>
         <div style="display:flex;gap:0.875rem;align-items:center"><div class="ld-verdict">${verdict}</div></div>
         <div style="display:flex;gap:1rem;flex:1;min-height:0">${smallSign(true, it.isFalse ? ' dimmed' : ' win')}${smallSign(false, it.isFalse ? ' win' : ' dimmed')}</div></div>
         <div style="display:flex;flex-direction:column;align-items:center;gap:0.5rem">${c.ldPic(pic, '', 'height:23.5rem')}<span class="ld-sub" style="font-size:1rem">Tranh ${pic + 1}${it.isFalse ? `: trong truyện là “<span lang="en">${sp.was}</span>”` : ''}</span></div></div>
        <div class="ctl"><span class="tip ink">Cả đội làm đúng thì chạm tên đội +10:</span>${pay}${foot}</div>`;
    },
    soloView() {
      const G = c.G(), R = S(), b = R.b, it = R.items[b.k], sp = split(it), name = c.esc(G.names[0]);
      const seg = Array.from({ length: R.maxHp }, (_, i) => `<i class="${i < b.hp ? 'on' : 'lost'}"></i>`).join('');
      const mood = b.over === 'win' ? 'ouch' : b.over === 'lose' ? 'yum' : b.res === 'right' ? 'ouch' : 'calm';
      let main: string, say = '';
      if (b.over) {
        const win = b.over === 'win';
        const big = win ? '🎉 Quái vật gục rồi! Con giỏi quá!' : b.over === 'lose' ? 'Quái vật thắng lần này, lần sau mình thắng nhé!' : `Hết câu hỏi rồi! Quái vật còn ${b.hp} máu, lần sau mình hạ nó nhé!`;
        main = `<div class="card q bm over"><div class="bigline${win ? ' good' : ''}">${big}</div><div class="msgline ${win ? 'good' : 'soft'}">${win ? 'Con được +10 điểm' : 'Con đã cố gắng rất tốt!'}</div></div>`;
        say = win ? `<div class="say dn" role="status">Ui da!<small>Quái vật hết máu rồi</small></div>` : b.over === 'lose' ? `<div class="say up" role="status">Hì hì!<small>Mình đấu lại nhé</small></div>` : '';
      } else {
        const done = !!b.res, truth = it.isFalse ? 'sai' : 'đúng';
        const line = !done ? '' : b.res === 'right'
          ? `<div class="msgline good" role="status">✓ Đúng rồi! Quái vật còn ${b.hp} máu.</div>`
          : `<div class="msgline soft" role="status" style="font-size:1.25rem">Không sao con! Câu này ${truth}: ${it.isFalse ? `trong truyện là <b lang="en">${sp.was}</b>` : 'đúng như trong truyện'}. Mình chơi tiếp nhé.</div>`;
        const text = done && it.isFalse ? `${sp.a}<s>${sp.fake}</s>${sp.b}` : c.esc(it.shown);
        const pick = (up: boolean) => {
          const right = up === !it.isFalse, cls = done ? (right ? ' win' : ' dimmed') : '';
          return smallSign(up, cls, 'button', ` data-act="tf-sign" data-v="${up ? 1 : 0}"${done ? ' disabled' : ''}`);
        };
        main = `<div class="ld-card" style="gap:0.875rem"><div class="ld-sub" style="font-size:1.125rem">Câu ${b.k + 1}/${R.items.length} · Con thấy đúng hay sai?</div><div class="ld-bigs" lang="en" style="font-size:3.125rem;line-height:1.1">${text}</div>
          <div style="display:flex;gap:0.875rem">${pick(true)}${pick(false)}</div>${line}</div>`;
        if (b.res === 'right') say = `<div class="say dn" role="status">Ui da!<small>Quái vật mất 1 máu</small></div>`;
        else if (b.res === 'wrong') say = `<div class="say up" role="status">Gần rồi!<small>Thử câu khác nhé</small></div>`;
      }
      const foot = b.over ? `<span class="grow"></span>${c.nextBtn()}` : `<span class="tip ink">Chạm dấu hiệu con chọn</span><span class="grow"></span>${b.res ? '<button class="btn sun" data-act="tf-next">Câu tiếp ▶</button>' : c.nextBtn(true)}`;
      return `${this.bar()}<div class="stage solo2"><div class="main">${main}</div>
        <div class="den"><div class="hp"><div class="l"><b>Máu quái vật</b><span>${b.hp}/${R.maxHp}</span></div><div class="seg">${seg}</div></div>${say}${c.monster(mood, 'mon ' + mood)}</div></div>
        <div class="ctl">${foot}</div>`;
    },
    show() { const R = S(); if (c.G().solo || !R.items.length || R.shown) return; R.shown = true; c.audio.ding(2); c.render(); },
    team(t: number) {
      const G = c.G(), R = S();
      if (G.solo || !R.items.length || !R.shown) return;
      const p = payOnce(R.paid, t);
      if (!p.ok) return;
      R.paid = p.paid; c.pay(t, 10); c.render();
    },
    sign(up: boolean) {
      const G = c.G(), R = S();
      if (!G.solo || !R.items.length || R.b.res || R.b.over) return;
      const it = R.items[R.b.k], opts = [{ correct: !it.isFalse }, { correct: it.isFalse }];
      R.b = battleAnswer(R.b, opts, up ? 0 : 1);
      if (R.b.res === 'right') c.audio.ding(3); else c.audio.bonk();
      if (R.b.over === 'win' && !R.b.paid) { G.scores = battlePay(G.scores, true); R.b.paid = true; c.audio.tada(); }
      c.render();
    },
    next() {
      const G = c.G(), R = S();
      if (!R.items.length) return;
      if (G.solo) { if (!R.b.res) return; R.b = battleNext(R.b); c.render(); return; }
      if (R.k >= R.items.length - 1) return;
      Object.assign(R, { k: R.k + 1, shown: false, paid: [] }); c.render();
    },
    act(name: string, el: HTMLElement) {
      if (name === 'tf-show') this.show();
      else if (name === 'tf-team') this.team(+(el.dataset.t as string));
      else if (name === 'tf-sign') this.sign(el.dataset.v === '1');
      else if (name === 'tf-next') this.next();
    },
    key(k: string) {
      const G = c.G();
      if (k === ' ' && !G.solo) { this.show(); return true; }
      if (k === 'ArrowRight') { this.next(); return true; }
      if (G.solo && (k === '1' || k === 't' || k === 'T')) { this.sign(true); return true; }
      if (G.solo && (k === '2' || k === 'f' || k === 'F')) { this.sign(false); return true; }
      return false;
    },
  };
}
