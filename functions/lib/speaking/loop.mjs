// SPK-LOOP: the pure rules of the speaking redo loop (spec SPEC_SPEAKING_LOOP.md §2-3). No storage, no network.
import { fairSimilarity, SIMILARITY_THRESHOLD } from '../../../src/lib/shadowing-score.mjs';

export const MAX_TRIES = 3;
export const MAX_TRANSCRIPT = 4000;
export const MAX_QUOTE = 300;
export const MIN_WORDS = 3;

const WORD = /[\p{L}\p{N}]+(?:['’‘][\p{L}\p{N}]+)*/gu;

/** Words with their place in the original text; `norm` is lower case without apostrophes. */
export function words(text) {
  return Array.from(String(text ?? '').matchAll(WORD), (m) => ({
    norm: m[0].toLowerCase().replace(/['’‘]/g, ''), start: m.index, end: m.index + m[0].length,
  }));
}

/** The first run of adjacent transcript words that sounds like the phrase, as the exact substring, or null. */
function findPhrase(transcript, said, wanted) {
  for (let i = 0; wanted.length && i + wanted.length <= said.length; i++) {
    if (wanted.every((w, k) => w === said[i + k].norm || fairSimilarity(w, said[i + k].norm) >= SIMILARITY_THRESHOLD)) {
      return transcript.slice(said[i].start, said[i + wanted.length - 1].end);
    }
  }
  return null;
}

/** Distinct phrases heard: { count, quote } (spans joined with " | ", each an exact substring of the transcript). */
export function matchPhrases(transcript, phrases) {
  const said = words(transcript);
  const distinct = new Map(phrases.map((p) => { const w = words(p).map((x) => x.norm); return [w.join(' '), w]; }));
  const spans = [...distinct.values()].map((w) => findPhrase(transcript, said, w)).filter((s) => s !== null);
  let quote = '';
  for (const span of spans) {
    const next = quote ? `${quote} | ${span}` : span;
    if (next.length <= MAX_QUOTE) quote = next; // never cut a span in half
  }
  return { count: spans.length, quote };
}

/** ideas = Map(id -> {met, quote}) from the AI. Returns { checks, fix }; fix is the authored text of the first unmet check. */
export function evaluate(rubric, { transcript, duration_s, ideas = new Map() }) {
  const unclear = words(transcript).length < MIN_WORDS;
  const checks = rubric.map((c) => {
    if (unclear) return { id: c.id, met: false, quote: '' };
    if (c.kind === 'phrases') {
      const hit = matchPhrases(transcript, c.phrases);
      return { id: c.id, met: hit.count >= c.min, quote: hit.quote };
    }
    if (c.kind === 'min_seconds') return { id: c.id, met: duration_s >= c.seconds, quote: '' };
    const idea = ideas.get(c.id);
    return { id: c.id, met: idea?.met === true, quote: (idea?.quote ?? '').slice(0, MAX_QUOTE) };
  });
  const missed = rubric.find((c, i) => !checks[i].met);
  const fix = missed ? { en: missed.fix_en, vi: missed.fix_vi, ...(unclear ? { unclear: true } : {}) } : null;
  return { checks, fix };
}

const metCount = (t) => t.checks.filter((c) => c.met).length;

/** The checked try with the most checks met; a tie goes to the later one. */
export function bestN(tries) {
  let best = null;
  for (const t of tries) if (t.status === 'checked' && (!best || metCount(t) >= metCount(best))) best = t;
  return best ? best.n : null;
}

export const anyAllMet = (tries) => tries.some((t) => t.status === 'checked' && t.checks.every((c) => c.met));

/** 'done' when any checked try met everything, 'help' once the 3rd try is checked without that, else null (still open). */
export function endState(tries) {
  if (anyAllMet(tries)) return 'done';
  return tries[MAX_TRIES - 1]?.status === 'checked' ? 'help' : null;
}

/** The fields Coach Felix sees and marks. */
const topOf = (t) => ({ id: t.id, key: t.key, type: t.type, size: t.size, duration_s: t.duration_s, sent_at: t.sent_at });

/**
 * Applies state (null = stays open) and the kept-files rule. Top-level: latest try while open and for heard_wrong/no_check,
 * best try for done/help. Only first, best and latest keep a file, plus tries still waiting for a verdict. Returns { record, drop: [keys to delete] }.
 */
export function settle(record, tries, state, nowIso) {
  const latest = tries[tries.length - 1];
  const best = bestN(tries);
  const keep = new Set([1, best, latest.n]);
  const drop = [];
  const kept = tries.map((t) => {
    if (keep.has(t.n) || !t.key || t.status === 'pending') return t; // a late verdict may still make it the best
    drop.push(t.key);
    return { ...t, key: null };
  });
  const shown = (state === 'done' || state === 'help') && best ? kept[best - 1] : kept[kept.length - 1];
  return {
    record: {
      ...record, ...topOf(shown),
      loop: { state: state ?? 'open', ended_at: state ? nowIso : null, first: 1, best, tries: kept },
    },
    drop,
  };
}
