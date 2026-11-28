#!/usr/bin/env node
// Out-of-season check for R2L-XMAS-OSAD: with the season seam at 2027-01-02 (Vietnam) and the server answering WITHOUT `progress.christmas`
// (what it does after 1 Jan), the child home must render with the island look and NO Christmas layer. Screenshots at 390 and 1280, plus
// assertions: <html data-season> absent, no "Giáng sinh" text visible, the calendar / prize hidden, the kicker back to the island line.
//   node scripts/design/xmas-offseason-shots.mjs <base> <outDir> [--season-now <iso>]
// Same rehearsal and login as drivers/r2l-xmas.mjs. The homework card (a task assigned by the teacher) is kept: it is not seasonal.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findChrome } from './fidelity.mjs';
import { loadXmasSample, xmasProgress } from './drivers/r2l-xmas.mjs';
import { sampleBoards } from './drivers/r2l.mjs';

export function offSeasonProgress(json, S) {
  xmasProgress(json, S, 'todo');
  delete json.christmas; // after 1 Jan the server omits it
  return json;
}
export async function main(argv) {
  const [base, out] = argv;
  const i = argv.indexOf('--season-now');
  const now = i >= 0 ? argv[i + 1] : '2027-01-02T10:00:00+07:00';
  if (!base || !out) throw new Error('usage: xmas-offseason-shots.mjs <base> <outDir> [--season-now <iso>]');
  fs.mkdirSync(out, { recursive: true });
  const S = loadXmasSample();
  const browser = await chromium.launch({ executablePath: findChrome(), args: ['--font-render-hinting=none', '--disable-lcd-text'] });
  const results = [];
  try {
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 1080 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.addInitScript(t => { window.__R2L_SEASON_NOW__ = t; const st = document.createElement('style'); st.textContent = 'aside[data-synthetic-rehearsal]{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.append(st)); }, now);
      const mutate = (pattern, fn) => page.route(pattern, async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: fn(await res.json()) }); });
      await mutate('**/api/read2lead-progress*', j => offSeasonProgress(j, S));
      await mutate('**/api/read2lead-leaderboard*', j => sampleBoards(j, S));
      await page.goto(`${base}/r2l/start/?t=${'e'.repeat(32)}`, { waitUntil: 'networkidle' }).catch(() => {});
      await page.goto(`${base}/read2lead/?code=R2L-SYNTHETIC-THIRD`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.querySelector('[data-child-home]')?.getAttribute('data-phase') === 'ready', null, { timeout: 12000 });
      await page.waitForTimeout(600);
      const facts = await page.evaluate(() => {
        const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const texts = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) if (n.parentElement && vis(n.parentElement) && n.nodeValue.trim()) texts.push(n.nodeValue.trim());
        const q = s => [...document.querySelectorAll(s)].some(vis);
        return { dataSeason: document.documentElement.getAttribute('data-season'), christmasText: texts.filter(t => /Giáng sinh|cửa lịch|Lịch/i.test(t)), calendarVisible: q('[data-design="home.calendar"]'), prizeVisible: q('#home-prize'), kicker: document.getElementById('home-kicker')?.textContent, bodyBg: getComputedStyle(document.body).backgroundColor, scrollW: document.documentElement.scrollWidth };
      });
      await page.screenshot({ path: path.join(out, `offseason-home-${width}.png`), fullPage: true });
      const problems = [];
      if (facts.dataSeason) problems.push(`<html data-season="${facts.dataSeason}"> is set`);
      if (facts.christmasText.length) problems.push('Christmas text visible: ' + facts.christmasText.join(' | '));
      if (facts.calendarVisible) problems.push('the door calendar is visible');
      if (facts.prizeVisible) problems.push('the prize screen is visible');
      if (/Giáng sinh/.test(facts.kicker || '')) problems.push(`kicker still says "${facts.kicker}"`);
      if (facts.scrollW > width) problems.push(`horizontal scroll (${facts.scrollW} > ${width})`);
      results.push({ width, ...facts, problems });
      await ctx.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(out, 'offseason-report.json'), JSON.stringify({ now, results }, null, 2));
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'PASS'} offseason home @ ${r.width}px: ${r.problems.join('; ') || 'no data-season, no Christmas text, no calendar, no prize'} (kicker "${r.kicker}")`);
  return results.every(r => !r.problems.length);
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).then(ok => process.exit(ok ? 0 : 1), e => { console.error(e.stack || e.message); process.exit(2); });
