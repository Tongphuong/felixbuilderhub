// Bite test (rule 28) for scanText's backdrop rule (scripts/design/lib/in-page.mjs): text painted over a PICTURE (an inline <svg> sky) must not be judged
// against the page colour. Found 2026-11-28 on the Christmas home: cream text over the inline-SVG night sky was reported "text colour equals its
// background" and so "missing VISIBLE text". Positive control: the same text on a plain light page is still caught.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { findChrome } from '../scripts/design/fidelity.mjs';
import { scanText } from '../scripts/design/lib/in-page.mjs';

const html = body => `<!doctype html><body style="margin:0;background:#EAF4FB"><div style="position:relative;width:300px;height:120px">${body}</div>`;
const TEXT = '<h1 style="position:relative;margin:0;padding:20px;color:#FFF8E7;font:700 32px sans-serif">Chào Bảo!</h1>';
const SKY = '<svg style="position:absolute;inset:0" width="300" height="120"><rect width="300" height="120" fill="#1B3358"></rect></svg>';
async function scan(content) {
  const browser = await chromium.launch({ executablePath: findChrome() });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(html(content));
    return (await page.evaluate(scanText)).items.find(i => i.text.includes('Chào'));
  } finally { await browser.close(); }
}

test('text over an inline <svg> picture is not called "equals its background" (its backdrop is left to the screenshot sampler)', async () => {
  const it = await scan(SKY + TEXT);
  assert.equal(it.bg, null, 'the DOM cannot know what the svg paints: backdrop must be unknown');
  assert.equal(it.vis, true, it.why || '');
});

// ---- primary: one VISIBLE element per screen state (the homework page reuses hw.primary in each state's section, the others hidden) ----
import { contractChecks } from '../scripts/design/lib/in-page.mjs';
async function primaryProblems(content) {
  const browser = await chromium.launch({ executablePath: findChrome() });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(`<!doctype html><body>${content}`);
    const cc = await page.evaluate(contractChecks, { order: [], primary: { id: 'hw.primary', text: 'A', minHeight: { 390: 10 } }, noPrimary: false, sunAlso: [], columns: null, minSize: {}, viewportOnly: false, mockBelowFold: [] });
    return cc.primary.problems.filter(p => /exactly 1 element|not visible/.test(p));
  } finally { await browser.close(); }
}
const BTN = (hidden, t) => `<button data-design="hw.primary" ${hidden ? 'hidden' : ''} style="height:40px">${t}</button>`;
test('primary: hidden twins in other states are allowed when exactly one is visible', async () => {
  assert.deepEqual(await primaryProblems(BTN(false, 'A') + BTN(true, 'B') + BTN(true, 'C')), []);
});
test('primary bite: two VISIBLE hw.primary, or none visible, still fail', async () => {
  assert.match((await primaryProblems(BTN(false, 'A') + BTN(false, 'B')))[0], /expected exactly 1 element with data-design="hw.primary", found 2/);
  assert.match((await primaryProblems(BTN(true, 'A')))[0], /not visible/);
  assert.match((await primaryProblems(''))[0], /found 0/);
});

test('positive control: the same cream text on the plain light page is still flagged invisible', async () => {
  const it = await scan(TEXT);
  assert.equal(it.vis, false);
  assert.equal(it.why, 'text colour equals its background');
});

// ---- Buffet's probes (rule 28): text that is really invisible over a picture must NOT survive scanText + analyseText ----
import { analyseText } from '../scripts/design/lib/text.mjs';
const wrap = (svg, color) => `<div style="position:relative;width:300px;height:120px">${svg}<h1 style="position:relative;margin:0;padding:20px;color:${color};font:700 32px sans-serif">Chào Bảo!</h1></div>`;
const SVG_NIGHT = '<svg style="position:absolute;inset:0" width="300" height="120"><rect width="300" height="120" fill="#1B3358"/></svg>';
async function judged(content) {
  const browser = await chromium.launch({ executablePath: findChrome() });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(`<!doctype html><body style="margin:0;background:#EAF4FB">${content}`);
    const scan = await page.evaluate(scanText);
    const a = analyseText(scan.items, await page.screenshot());
    return { visible: a.visible.some(i => i.text.includes('Chào')), stream: a.stream, contrast: a.contrast, why: scan.items.find(i => i.text.includes('Chào')).why };
  } finally { await browser.close(); }
}
test('bite: text the same colour as the svg fill is INVISIBLE', async () => { const r = await judged(wrap(SVG_NIGHT, '#1B3358')); assert.equal(r.visible, false); assert.ok(!r.stream.includes('Chào')); });
test('bite: near-identical text (#1E3660 on #1B3358) is INVISIBLE', async () => { const r = await judged(wrap(SVG_NIGHT, '#1E3660')); assert.equal(r.visible, false); });
test('bite: page-coloured text with an EMPTY overlay svg is INVISIBLE (an svg that paints nothing hides nothing)', async () => {
  const r = await judged(wrap('<svg style="position:absolute;inset:0;pointer-events:none" width="300" height="120"></svg>', '#EAF4FB'));
  assert.equal(r.visible, false);
});
test('positive control: cream text on the night-sky svg is visible and measured (not indeterminate)', async () => {
  const r = await judged(wrap(SVG_NIGHT, '#FFF8E7'));
  assert.equal(r.visible, true);
  assert.equal(r.contrast.indeterminate, 0);
  assert.deepEqual(r.contrast.fails, []);
});
