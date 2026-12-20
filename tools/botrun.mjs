// Headless bot playtest: runs a mission with ?auto=1 and prints periodic state.
// Usage: MISSION=1 SECONDS=90 node tools/botrun.mjs
import { launch } from './browser.mjs';
import fs from 'node:fs';

const mission = Number(process.env.MISSION || 1);
const seconds = Number(process.env.SECONDS || 90);
const outDir = process.env.OUT_DIR || 'clips/botrun';
fs.mkdirSync(outDir, { recursive: true });

const { browser, context } = await launch({ width: Number(process.env.W || 640), height: Number(process.env.H || 360) });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => { if (errors.length < 4) errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0,4).join('\n')); });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const t0 = Date.now();
await page.goto(`http://127.0.0.1:4173/?quickstart=1&mission=${mission}&auto=1&quality=low&shadows=0${process.env.OBJ ? '&objective=' + process.env.OBJ : ''}${process.env.EV ? '&evidence=' + process.env.EV : ''}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 120000 });
console.log('play started', ((Date.now() - t0) / 1000).toFixed(1) + 's');

let last = '';
const samples = [];
while ((Date.now() - t0) / 1000 < seconds) {
  await page.waitForTimeout(750);
  const snap = await page.evaluate(() => window.__northvale.bot.snapshot());
  const line = `${snap.state} obj${snap.obj} ev${snap.evidence} hp${snap.health} k${snap.kills} d${snap.deaths} ` +
    `pos ${snap.debug?.pos} tgt ${snap.debug?.target} E${snap.debug?.enemies} A${snap.debug?.allies} v${snap.debug?.speed} want${snap.debug?.want} stuck${snap.debug?.stuck} path${snap.debug?.pathIdx}/${snap.debug?.pathLen} goal${snap.debug?.goal} yaw${snap.debug?.yaw} g${snap.debug?.grounded}`;
  if (line !== last) { console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${line}`); last = line; }
  samples.push({ t: +((Date.now() - t0) / 1000).toFixed(1), ...snap, debug: undefined });
}
await page.screenshot({ path: `${outDir}/m${mission}-end.png` });
const final = await page.evaluate(() => window.__northvale.bot.snapshot());
console.log('FINAL', JSON.stringify({ state: final.state, obj: final.obj, evidence: final.evidence, kills: final.kills, deaths: final.deaths, tris: final.tris, calls: final.calls }));
console.log('EVENTS', JSON.stringify(final.events.slice(-14)));
console.log('ERRORS', errors.length ? errors.slice(0, 8) : 'none');
fs.writeFileSync(`${outDir}/m${mission}-run.json`, JSON.stringify({ samples, errors }, null, 1));
await browser.close();
