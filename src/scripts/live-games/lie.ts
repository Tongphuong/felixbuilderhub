// R2L-LIVE-MIX: round "Ai nói dối?". One of 3 real sentences has a word swapped (from the story's own "fix" data).
// Step 1: the team finds the lie. Step 2: the team SAYS the true sentence aloud; the teacher taps "Nói đúng". Never an invented sentence.
import { liePlan, lieTurns } from '../../lib/osad-games/live-mix.mjs';

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createLie(c: any) {
  const S = () => c.G().li;
  const cur = () => S().plan[S().k];
  const sents = () => c.T.pack.sentences;
  // the sentence text as HTML; `mode`: 'plain' (fake word as is), 'fake' (fake word red), 'gap' (a ? in place of the word), 'true' (the true word green)
  function sentHtml(it: any, mode: string) {
    const text = sents()[it.s].text, re = new RegExp(escRe(it.word), 'i'), m = re.exec(text);
    if (!m) return c.esc(text);
    const cap = m[0][0] === m[0][0].toUpperCase();
    const fake = cap ? it.fake[0].toUpperCase() + it.fake.slice(1) : it.fake;
    const a = c.esc(text.slice(0, m.index)), b = c.esc(text.slice(m.index + m[0].length));
    const mid = mode === 'fake' ? `<span class="fake">${c.esc(fake)}</span>` : mode === 'gap' ? '<u>?</u>' : mode === 'true' ? `<u class="got">${c.esc(m[0])}</u>` : c.esc(fake);
    return a + mid + b;
  }
  return {
    enter() {
      const G = c.G(), turns = lieTurns(G.solo ? 1 : G.n, !!G.solo);
      G.li = { plan: liePlan(sents(), c.T.pack.extra.fix, turns, G.seed), k: 0, step: 1, wrong: [], tried: [], base: G.turn, helped: false, paid: false, note: '', pen: false };
      c.render();
    },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo;
      if (!R.plan.length) return `${c.hdr(c.chips(-1))}<div class="stage"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem">Truyện này chưa có câu nào để chơi vòng này. Mình sang vòng tiếp nhé!</div></div><div class="ctl"><span class="grow"></span>${c.nextBtn()}</div>`;
      const it = cur(), last = R.k >= R.plan.length - 1;
      const who = solo ? c.esc(G.names[0]) : c.esc(G.names[G.turn]);
      const rows = it.win.map((si: number, i: number) => {
        const isLie = si === it.s, found = R.step >= 2;
        const body = isLie ? sentHtml(it, found ? 'fake' : 'plain') : c.esc(sents()[si].text);
        const wrongPick = R.wrong.includes(i);
        const cls = found && isLie ? ' pickd' : wrongPick ? ' no' : '';
        const note = found && isLie ? `<small>${solo ? 'Con chọn câu này' : 'Đội ' + who + ' chọn câu này'}</small>` : wrongPick ? '<small class="soft">Chưa phải câu này</small>' : '';
        return `<button class="lie${cls}" data-act="li-pick" data-i="${i}"${found || wrongPick ? ' disabled' : ''}><b>${'ABC'[i]}</b><span lang="en">${body}${note}</span></button>`;
      }).join('');
      const s1 = R.step >= 2;
      const say = R.step === 1 ? '' : `<div class="say2"><span class="label">${solo ? c.esc(G.names[0]) + ' nói' : who + ' nói'} câu đúng</span><span class="big" lang="en">${sentHtml(it, R.step === 3 ? 'true' : 'gap')}</span></div>`;
      const pts = R.helped ? 5 : 10;
      const actions = R.step === 1
        ? `<div class="msgline soft">${R.note || 'Chọn câu bị đổi chữ nhé.'}</div>`
        : `<button class="btn ok" data-act="li-say"${R.step === 3 ? ' disabled' : ''}>✓ Nói đúng +${pts}</button><button class="btn" data-act="li-help"${R.step === 3 ? ' disabled' : ''}>Nghe sách rồi thử lại</button>`;
      const next = last ? c.nextBtn() : '<button class="btn sun" data-act="li-next">Câu tiếp ▶</button>';
      return `${c.hdr(c.chips(solo ? -1 : G.turn))}
        <div class="stage two" style="grid-template-columns:1fr 24rem"><div class="lies">${rows}</div>
        <div class="side"><div class="card box"><div class="step2"><i class="${s1 ? 'd' : ''}">${s1 ? '✓' : '1'}</i>${s1 ? 'Bước 1: tìm câu sai' : '<b>Bước 1: tìm câu sai</b>'}</div><div class="step2"><i class="${R.step === 3 ? 'd' : ''}">${R.step === 3 ? '✓' : '2'}</i>${s1 && R.step < 3 ? '<b>Bước 2: nói lại câu đúng</b>' : 'Bước 2: nói lại câu đúng'}</div>${say}</div>
        <div class="sidepic" style="min-height:9rem;--np:${c.T.np}"><div class="pc" style="--p:${sents()[it.s].si}">${c.crop()}</div></div>${actions}</div></div>
        <div class="ctl"><span class="tip" style="color:var(--ink);text-shadow:none">Chưa đúng cũng không sao: nghe sách rồi thử lại.</span><span class="grow"></span>${next}</div>`;
    },
    pick(i: number) {
      const G = c.G(), R = S();
      if (!R.plan.length || R.step !== 1 || R.wrong.includes(i)) return;
      const it = cur();
      if (!(i >= 0 && i < it.win.length)) return;
      if (it.win[i] === it.s) { R.step = 2; R.note = ''; c.audio.ding(2); c.render(); return; }
      R.wrong.push(i); R.tried.push(G.turn); c.audio.bonk();
      if (R.wrong.length >= 2) { // only the lie is left: show it, nobody is stuck
        R.step = 2; R.note = ''; c.render(); return;
      }
      if (G.solo) { if (!R.pen) { R.pen = true; c.soloPay('lie', 'wrong'); } R.note = 'Chưa phải. Con thử câu khác nhé!'; }
      else { let t = G.turn; for (let k = 0; k < G.n; k++) { t = (t + 1) % G.n; if (!R.tried.includes(t)) break; } G.turn = t; R.note = `Chưa phải. Mời đội ${G.names[t]} thử nhé!`; }
      c.render();
    },
    say() {
      const G = c.G(), R = S();
      if (!R.plan.length || R.step !== 2) return;
      R.step = 3;
      if (G.solo) c.soloPay('lie', R.helped ? 'help' : 'say'); else c.pay(G.turn, R.helped ? 5 : 10);
      c.render();
    },
    help() { const R = S(); if (!R.plan.length || R.step !== 2) return; const s = sents()[cur().s]; R.helped = true; c.audio.playSeg(s.s, s.e, c.G().fast, null, null); c.render(); },
    next() {
      const G = c.G(), R = S();
      if (R.k + 1 >= R.plan.length) return;
      c.stopAll();
      if (!G.solo) G.turn = (R.base + 1) % G.n;
      Object.assign(R, { k: R.k + 1, step: 1, wrong: [], tried: [], base: G.turn, helped: false, note: '', pen: false });
      c.render();
    },
    act(name: string, el: HTMLElement) {
      if (name === 'li-pick') this.pick(+(el.dataset.i as string));
      else if (name === 'li-say') this.say();
      else if (name === 'li-help') this.help();
      else if (name === 'li-next') this.next();
    },
    key(k: string) {
      const x = k.length === 1 ? k.toLowerCase() : k;
      if (/^[1-3]$/.test(x)) { this.pick(+x - 1); return true; }
      if (x === 'a' || x === 'b' || x === 'c') { this.pick('abc'.indexOf(x)); return true; }
      if (x === 'r') { this.say(); return true; }
      if (x === ' ') { this.help(); return true; }
      return false;
    },
  };
}
