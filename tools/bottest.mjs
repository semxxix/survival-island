// Bot soak test: plays a mission with the autoplay bot and reports progress.
import { launch } from './browser.mjs';
import fs from 'node:fs';

const MISSION = Number(process.env.MISSION || 1);
const SECONDS = Number(process.env.SECONDS || 40);
const SHOTS = process.env.SHOTS !== '0';
const OUT = process.env.OUT || 'clips/bot';
fs.mkdirSync(OUT, { recursive: true });

const { browser, context } = await launch();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`http://127.0.0.1:4173/?quickstart=1&mission=${MISSION}&auto=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 90000 });

const samples = [];
const t0 = Date.now();
let shotIdx = 0;
while ((Date.now() - t0) / 1000 < SECONDS) {
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => ({
    state: window.__northvale.state,
    ...window.__northvale.bot?.snapshot?.(),
    time: +window.__northvale.time.toFixed(1),
  }));
  samples.push(s);
  console.log(
    `${String(Math.round((Date.now() - t0) / 1000)).padStart(3)}s ${s.state}`.padEnd(9),
    `obj${s.obj} hp${s.health} kills${s.kills} ev${s.evidence} deaths${s.deaths}`,
    `pos${JSON.stringify(s.debug?.pos)} tgt${s.debug?.target ?? '-'}`,
    (s.objText || '').slice(0, 44)
  );
  if (SHOTS) await page.screenshot({ path: `${OUT}/m${MISSION}-${shotIdx++}.png` });
}
const final = await page.evaluate(() => window.__northvale.bot?.snapshot?.());
console.log('FINAL', JSON.stringify({ obj: final?.obj, evidence: final?.evidence, deaths: final?.deaths, events: final?.events?.slice(-14) }, null, 0));
console.log('ERRORS', errors.length ? errors.slice(0, 8) : 'none');
fs.writeFileSync(`${OUT}/m${MISSION}-report.json`, JSON.stringify({ samples, errors }, null, 1));
await browser.close();
