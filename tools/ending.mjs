// Verifies the finale: choice UI -> either ending -> full epilogue, with screenshots.
// Usage: ENDING=hand|kill node tools/ending.mjs
import { launch } from './browser.mjs';
import fs from 'node:fs';
const ending = process.env.ENDING || 'hand';
fs.mkdirSync('clips/final', { recursive: true });
const { browser, context } = await launch({ width: 1024, height: 576 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:4173/?quickstart=1&mission=6&auto=1&quality=low&shadows=0&objective=4&evidence=5',
  { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 120000 });
await page.waitForTimeout(1500);
const st1 = await page.evaluate(() => ({ state: window.__northvale.state, obj: window.__northvale.director.objIndex }));
await page.waitForFunction(() => window.__northvale.state === 'choice', null, { timeout: 60000 }).catch(() => {});
const st2 = await page.evaluate(() => ({ state: window.__northvale.state, obj: window.__northvale.director.objIndex, choiceVisible: !document.querySelector('#choice')?.classList.contains('hidden') }));
await page.screenshot({ path: `clips/final/choice-${ending}.png`, timeout: 120000 });
// pick an ending through the real UI
const clicked = await page.evaluate((ending) => {
  const sel = ending === 'kill' ? '#btnChoiceKill' : '#btnChoiceHand';
  const el = document.querySelector(sel);
  if (!el) return { ok: false, ids: [...document.querySelectorAll('#choice [id]')].map((n) => n.id) };
  el.click();
  return { ok: true };
}, ending);
await page.waitForFunction(() => window.__northvale.state === 'epilogue', null, { timeout: 150000 }).catch(() => {});
await page.waitForTimeout(2500);
await page.screenshot({ path: `clips/final/epilogue-${ending}.png`, timeout: 120000 });
const ep = await page.evaluate(() => {
  const txt = document.querySelector('#epiBody')?.innerText || '';
  return { state: window.__northvale.state, title: document.querySelector('#epiTitle')?.innerText, len: txt.length, head: txt.slice(0, 240), hasChoice: !!window.__northvale.director.finalChoice };
});
console.log(JSON.stringify({ ending, start: st1, choiceState: st2, clicked, epilogue: ep, errors: errors.slice(0, 6) }, null, 1));
await browser.close();
