// R2L-LIVE-MIX: round "Giọng ngộ nghĩnh" (a speaking round). A book sentence + a voice spun at random; the team reads it together in that voice.
// 2 sentences per team (solo: 6). Rules in live-mix.mjs (VOICES / spinVoice / voicesPlan / voicesTeam).
import { VOICES, spinVoice, voicesPlan, voicesTurns, voicesTeam } from '../../lib/osad-games/live-mix.mjs';

export function createVoices(c: any) {
  const S = () => c.G().vo;
  const unit = () => c.T.units[S().plan[S().k]];
  return {
    enter() {
      const G = c.G(), turns = voicesTurns(G.solo ? 1 : G.n, !!G.solo);
      G.vo = { plan: voicesPlan(c.T.units, turns), k: 0, spin: 0, voice: spinVoice(G.seed, 0, -1), helped: false, paid: false };
      c.render();
    },
    team() { const G = c.G(); return G.solo ? 0 : voicesTeam(S().k, G.n); },
    html() {
      const G = c.G(), R = S(), solo = !!G.solo;
      if (!R.plan.length) return `${c.hdr(c.chips(-1))}<div class="stage"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem">Truyện này chưa có câu nào để chơi vòng này. Mình sang vòng tiếp nhé!</div></div><div class="ctl"><span class="grow"></span>${c.nextBtn()}</div>`;
      const u = unit(), v = VOICES[R.voice], t = this.team(), last = R.k >= R.plan.length - 1;
      const who = solo ? `${c.esc(G.names[0])} đọc` : `Đội ${c.esc(G.names[t])} đọc cùng nhau`;
      const chips = VOICES.map((x: any, i: number) => `<span class="${i === R.voice ? 'on' : ''}">${x.icon} ${x.name}</span>`).join('');
      const pts = R.helped ? 5 : 10;
      const btn = solo ? `<button class="btn tm t1${R.paid ? ' chosen' : ''}" data-act="vo-team"${R.paid ? ' disabled' : ''}><i>☀</i>${c.esc(G.names[0])} +${pts}</button>`
        : c.teamBtn(t, 'vo-team', { label: `+${pts}`, disabled: R.paid, chosen: R.paid });
      return `${c.hdr(c.chips(solo ? -1 : t))}
        <div class="vgrid" style="grid-template-columns:1fr 24rem"><div class="card vsent"><div class="label">${who}</div><div lang="en">${c.esc(u.text)}</div><small>Đọc to, rõ, đúng giọng nhé!</small></div>
        <div class="vcard"><span class="label">Giọng hôm nay</span><span class="big">${v.icon}</span><b>${v.name}</b><span>${v.hint}</span><div class="vchips">${chips}</div></div></div>
        <div class="ctl"><button class="btn" data-act="vo-spin">🎰 Quay giọng khác</button><button class="btn" data-act="vo-listen">🔊 Nghe sách <span class="vi">(giúp thì +5)</span></button>
        <span class="tip ink">Lượt ${R.k + 1}/${R.plan.length}</span><span class="grow"></span>${btn}${last ? c.nextBtn() : '<button class="btn sun" data-act="vo-next">Câu tiếp ▶</button>'}</div>`;
    },
    spin() { const G = c.G(), R = S(); if (!R.plan.length) return; R.spin++; R.voice = spinVoice(G.seed, R.spin, R.voice); c.audio.ding(2); c.render(); },
    listen() { const R = S(); if (!R.plan.length) return; const u = unit(); R.helped = true; c.audio.playSeg(u.s, u.e, c.G().fast, null, null); c.render(); },
    team_() {
      const G = c.G(), R = S();
      if (!R.plan.length || R.paid) return;
      R.paid = true;
      if (G.solo) c.soloPay('voices', R.helped ? 'help' : 'read'); else c.pay(this.team(), R.helped ? 5 : 10);
      c.render();
    },
    next() { const R = S(); if (R.k + 1 >= R.plan.length) return; c.stopAll(); R.k++; R.spin++; R.voice = spinVoice(c.G().seed, R.spin, R.voice); R.helped = false; R.paid = false; c.render(); },
    act(name: string) {
      if (name === 'vo-spin') this.spin(); else if (name === 'vo-listen') this.listen(); else if (name === 'vo-team') this.team_(); else if (name === 'vo-next') this.next();
    },
    key(k: string) {
      if (k === ' ') { this.listen(); return true; }
      if (k === 'ArrowRight') { this.next(); return true; }
      return false;
    },
    // a team key (1-4) pays that team only when it is the team whose turn it is
    teamKey(t: number) { const G = c.G(); if (G.solo ? t === 0 : t === this.team()) this.team_(); },
  };
}
