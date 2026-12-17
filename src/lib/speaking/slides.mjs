// Slide viewer maths (SPK-HW). A viewer loads the current slide and 2 either side, nothing else.
export function clampIndex(i, count) {
  if (!(count > 0)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(Number(i) || 0)));
}
/** Indexes whose image should be loaded when `current` is on screen. */
export function windowIndexes(current, count, radius = 2) {
  const out = [];
  if (!(count > 0)) return out;
  const c = clampIndex(current, count);
  for (let i = Math.max(0, c - radius); i <= Math.min(count - 1, c + radius); i += 1) out.push(i);
  return out;
}
export function counterText(current, count) {
  return (clampIndex(current, count) + 1) + ' / ' + count;
}
/** The slide number a horizontal scroll position is showing. */
export function indexFromScroll(scrollLeft, width, count) {
  if (!(width > 0)) return 0;
  return clampIndex(scrollLeft / width, count);
}
