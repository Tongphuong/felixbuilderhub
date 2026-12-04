#!/usr/bin/env node
// Out-of-season check for R2L-XMAS-OSAD: with the season seam at 2027-01-02 (Vietnam) and the server answering WITHOUT `progress.christmas`
// (what it does after 1 Jan), the child pages must render with the island look and NO Christmas layer: home, homework (watch, done), library and
// companion, at 390 and 1280. Screenshots plus assertions per page:
//   <html data-season> absent; no visible text matching /cửa|Giáng/i (door strings, "Mũ Giáng sinh"); no visible night art (an svg painted #1B3358);
//   no horizontal scroll.
//   node scripts/design/xmas-offseason-shots.mjs <base> <outDir> [--season-now <iso>]
// Same rehearsal, login and fabrications as drivers/r2l-xmas.mjs. The homework card (a teacher's task) is kept: it is not seasonal.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findChrome } from './fidelity.mjs';
import { loadXmasSample, xmasProgress, seam, login, homeworkRoutes, openHomework, record, libraryRoutes, openLibrary, endAudio } from './drivers/r2l-xmas.mjs';
import { sampleBoards } from './drivers/r2l.mjs';

const CODE = 'R2L-SYNTHETIC-THIRD';
export function offSeasonProgress(json, S) { return xmasProgress(json, S, 'todo', { offSeason: true }); }
export const FORBIDDEN = /cửa|Giáng/i;

const reach = {
  async home(page, base, S) {
    await page.route('**/api/read2lead-progress*', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: offSeasonProgress(await res.json(), S) }); });
    await page.route('**/api/read2lead-leaderboard*', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: sampleBoards(await res.json(), S) }); });
    await page.goto(`${base}/read2lead/?code=${CODE}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelector('[data-child-home]')?.getAttribute('data-phase') === 'ready', null, { timeout: 12000 });
  },
  async 'homework-watch'(page, base, S) { await homeworkRoutes(page, S, { offSeason: true }); await openHomework(page, base); },
  async 'homework-done'(page, base, S) {
    await homeworkRoutes(page, S, { offSeason: true }); await openHomework(page, base); await record(page);
    await page.click('#hw-submit');
    await page.waitForFunction(() => document.getElementById('main')?.dataset.state === 'done', null, { timeout: 12000 });
  },
  async library(page, base, S) { await libraryRoutes(page, S, { offSeason: true }); await openLibrary(page, base, S); await endAudio(page); },
  async companion(page, base, S) {
    await page.route('**/api/read2lead-progress*', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: offSeasonProgress(await res.json(), S) }); });
    await page.goto(`${base}/read2lead/companion?code=${CODE}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-monster-tiles]', { timeout: 12000 });
    await page.click('[data-monster-slot="hat"]').catch(() => {});
  },
};

export async function main(argv) {
  const [base, out] = argv;
  const i = argv.indexOf('--season-now');
  const now = i >= 0 ? argv[i + 1] : '2027-01-02T10:00:00+07:00';
  if (!base || !out) throw new Error('usage: xmas-offseason-shots.mjs <base> <outDir> [--season-now <iso>]');
  fs.mkdirSync(out, { recursive: true });
  const S = loadXmasSample();
  const browser = await chromium.launch({ executablePath: findChrome(), args: ['--font-render-hinting=none', '--disable-lcd-text', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const results = [];
  try {
    for (const [name, go] of Object.entries(reach)) for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 1080 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const entry = { page: name, width, problems: [] };
      try {
        await seam(page, { 'season-now': now });
        await page.addInitScript(() => { const st = document.createElement('style'); st.textContent = 'aside[data-synthetic-rehearsal]{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.append(st)); });
        await login(page, base, {});
        await go(page, base, S);
        await page.waitForTimeout(700);
        const f = await page.evaluate(() => {
          const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
          const texts = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) if (n.parentElement && vis(n.parentElement) && n.nodeValue.trim()) texts.push(n.nodeValue.trim());
          const night = [...document.querySelectorAll('svg')].filter(s => vis(s) && /#1B3358/i.test(s.innerHTML) && s.getBoundingClientRect().width >= 100).length;
          return { dataSeason: document.documentElement.getAttribute('data-season'), texts, night, scrollW: document.documentElement.scrollWidth };
        });
        entry.bad = f.texts.filter(t => FORBIDDEN.test(t));
        if (f.dataSeason) entry.problems.push(`<html data-season="${f.dataSeason}"> is set`);
        if (entry.bad.length) entry.problems.push('forbidden text visible: ' + entry.bad.join(' | '));
        if (f.night) entry.problems.push(`${f.night} night-sky svg(s) visible`);
        if (f.scrollW > width) entry.problems.push(`horizontal scroll (${f.scrollW} > ${width})`);
        await page.screenshot({ path: path.join(out, `offseason-${name}-${width}.png`), fullPage: true });
      } catch (e) { entry.problems.push('could not reach the page: ' + e.message); }
      results.push(entry);
      await ctx.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(out, 'offseason-report.json'), JSON.stringify({ now, results }, null, 2));
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'PASS'} offseason ${r.page} @ ${r.width}px${r.problems.length ? ': ' + r.problems.join('; ') : ''}`);
  return results.every(r => !r.problems.length);
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).then(ok => process.exit(ok ? 0 : 1), e => { console.error(e.stack || e.message); process.exit(2); });
