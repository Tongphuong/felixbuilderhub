// R2L-OSAD-LIVE-SOLO: the Monster's face for the Live screen. Markup only, no DOM, no state.
// Drawn from the approved picture (_ops/outbox/osad-upgrade/mocks/live.html: symbols body, m-calm, m-yum, m-ouch).
const BODY = '<path d="M48 52 30 12l38 22zM152 52l18-40-38 22z" fill="#ffcf33" stroke="#0b2a4a" stroke-width="5" stroke-linejoin="round"/>'
  + '<path d="M100 26c52 0 78 36 78 84 0 40-8 68-18 68s-14-12-24-12-12 14-20 14-9-12-16-12-8 12-16 12-10-14-20-14-14 12-24 12-18-28-18-68c0-48 26-84 78-84z" fill="#7a4fd0" stroke="#0b2a4a" stroke-width="6" stroke-linejoin="round"/>'
  + '<circle cx="44" cy="120" r="7" fill="#9d7be6"/><circle cx="158" cy="126" r="8" fill="#9d7be6"/><circle cx="150" cy="104" r="5" fill="#9d7be6"/>';
const FACE = {
  calm: '<circle cx="76" cy="84" r="19" fill="#fff" stroke="#0b2a4a" stroke-width="5"/><circle cx="124" cy="84" r="19" fill="#fff" stroke="#0b2a4a" stroke-width="5"/>'
    + '<circle cx="72" cy="86" r="8" fill="#0b2a4a"/><circle cx="120" cy="86" r="8" fill="#0b2a4a"/>'
    + '<path d="M74 124c16 12 36 12 52 0" stroke="#0b2a4a" stroke-width="6" fill="none" stroke-linecap="round"/>'
    + '<path d="M84 129l6 10 6-7zM106 132l6 8 6-11z" fill="#fff" stroke="#0b2a4a" stroke-width="3" stroke-linejoin="round"/>',
  yum: '<path d="M58 86c6-14 30-14 36 0M106 86c6-14 30-14 36 0" stroke="#0b2a4a" stroke-width="7" fill="none" stroke-linecap="round"/>'
    + '<path d="M62 108h76c0 30-16 46-38 46s-38-16-38-46z" fill="#b3122e" stroke="#0b2a4a" stroke-width="6" stroke-linejoin="round"/>'
    + '<path d="M72 110l8 13 8-13zM112 110l8 13 8-13z" fill="#fff"/><path d="M84 142c10-9 24-9 32 0-8 10-24 10-32 0z" fill="#ff8fa8"/>',
  ouch: '<path d="M62 72l24 12-24 12M138 72l-24 12 24 12" stroke="#0b2a4a" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<ellipse cx="100" cy="130" rx="15" ry="18" fill="#b3122e" stroke="#0b2a4a" stroke-width="6"/>'
    + '<path d="M168 40l10-14M180 54l16-6M150 30l2-18" stroke="#ffcf33" stroke-width="7" stroke-linecap="round"/>',
};

// One self-contained <svg> (no shared definitions to keep in the page). `mood` is calm, yum or ouch; anything else is calm.
export function monsterSvg(mood = 'calm', cls = '') {
  const m = Object.prototype.hasOwnProperty.call(FACE, mood) ? mood : 'calm';
  return `<svg class="${cls}" viewBox="0 0 200 190" aria-hidden="true" focusable="false">${BODY}${FACE[m]}</svg>`;
}
