// R2L-HW-ALERT lane U: "Chờ chấm" page wiring. All data logic lives in src/lib/osad-inbox-view.mjs (tested in node).
// Rows are built with DOM nodes + textContent: the shared HTML-escape helper does nothing, and a kid's name must never become markup.
import { cardView, createInboxLoader, headline, moreNote, unreadableNote, rowView, T } from '../lib/osad-inbox-view.mjs';

export function drawInbox(doc: Document, state: any, now: number = Date.now()) {
  const $ = (id: string) => doc.getElementById(id) as HTMLElement;
  const line = $('inbox-line'), err = $('inbox-error'), empty = $('inbox-empty'), list = $('inbox-list'), more = $('inbox-more'), unread = $('inbox-unreadable'), emptyText = $('inbox-empty-text');
  const known = state.loadedOnce;   // we have a real answer on screen (or at least once had)
  const failed = state.status === 'error';
  err.hidden = !failed;
  empty.hidden = !(known && !failed && state.total === 0);
  line.textContent = known && state.total > 0 ? headline(state.total) : known && !failed ? '' : failed ? '' : T.loading;
  more.textContent = known ? moreNote(state.total, state.waiting.length) : '';
  more.hidden = !more.textContent;
  unread.textContent = known ? unreadableNote(state.unreadable) : ''; unread.hidden = !unread.textContent;
  emptyText.hidden = unreadableNote(state.unreadable) !== '';   // never claim everything is marked while some kids could not be read
  const rows = known ? state.waiting : [];
  const items = rows.map((r: any) => {
    const v = rowView(r, now);
    const li = doc.createElement('li');
    const a = doc.createElement('a'); a.className = 'inbox__row'; a.href = v.href;
    const main = doc.createElement('span'); main.className = 'inbox__main';
    const name = doc.createElement('span'); name.className = 'inbox__name'; name.textContent = v.name;
    const sub = doc.createElement('span'); sub.className = 'inbox__sub';
    const story = doc.createElement('span'); story.className = 'inbox__story'; story.lang = 'en'; story.textContent = v.title;
    if (v.className) sub.append(doc.createTextNode(v.title ? v.className + ' · ' : v.className));   // only the parts that exist: no dangling " · "
    if (v.title) sub.append(story);
    const meta = doc.createElement('span'); meta.className = 'inbox__meta';
    if (v.when) meta.append(doc.createTextNode(v.when));
    if (v.tag) { const t = doc.createElement('span'); t.className = 'inbox__tag'; t.textContent = v.tag; meta.append(t); }
    main.append(name);
    if (v.className || v.title) main.append(sub);
    if (v.when || v.tag) main.append(meta);
    const go = doc.createElement('span'); go.className = 'inbox__go'; go.textContent = v.cta;
    a.append(main, go); li.append(a);
    return li;
  });
  list.replaceChildren(...items);
}

// Admin home card: the number in a badge. While loading or after a failure there is NO badge (never a false 0); zero reads "Đã chấm hết".
export function drawInboxCard(doc: Document, state: any) {
  const v = cardView(state);
  const badge = doc.getElementById('inbox-card-badge') as HTMLElement, zero = doc.getElementById('inbox-card-zero') as HTMLElement;
  badge.textContent = v.badge || ''; badge.hidden = !v.badge;
  zero.textContent = v.text; zero.hidden = !v.text;
  (doc.getElementById('inbox-card') as HTMLElement).setAttribute('aria-label', v.badge ? `${T.title}: ${v.badge} video` : v.text ? `${T.title}: ${v.text}` : T.title);
}
export function mountInboxCard(doc: Document, doFetch: (u: string) => Promise<any>) {
  const loader = createInboxLoader({ fetch: doFetch, onChange: (s: any) => drawInboxCard(doc, s) });
  return loader;
}

if (typeof document !== 'undefined' && document.getElementById('inbox-list')) {
  const loader = createInboxLoader({ fetch: (u: string) => fetch(u, { credentials: 'same-origin' }), onChange: (s: any) => drawInbox(document, s) });
  document.getElementById('inbox-retry')!.addEventListener('click', () => void loader.load());
  // Coming back from the marking screen (back button, or this tab shown again): reload so a marked video is gone. The list stays on screen meanwhile.
  window.addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) void loader.load(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void loader.load(); });
  void loader.load();
}
