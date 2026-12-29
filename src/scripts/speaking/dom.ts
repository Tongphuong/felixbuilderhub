// Tiny DOM builder. Server text only ever goes in through textContent, never innerHTML (SPK-HW hard rule).
type Child = Node | string | number | null | undefined | false | Child[];
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') node.textContent = String(v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  add(node, kids);
  return node;
}
export function add(node: Node, kids: Child[]) {
  for (const k of kids.flat(5) as Child[]) {
    if (k === null || k === undefined || k === false) continue;
    node.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
  }
}
export function mount(host: Element, ...kids: Child[]) { host.replaceChildren(); add(host, kids); }
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** A copy of one of the page's <template id="ic-…"> drawings (no markup strings, no SVG namespace URL in script). */
export function icon(name: string): Node | null {
  const t = document.getElementById('ic-' + name) as HTMLTemplateElement | null;
  return t?.content?.firstElementChild ? t.content.firstElementChild.cloneNode(true) : null;
}
