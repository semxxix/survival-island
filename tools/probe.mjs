// Quick smoke probe: loads the game, reports console errors, screenshots.
import { launch } from './browser.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:4173/';
const out = 'clips/probe';
fs.mkdirSync(out, { recursive: true });

const { browser, context } = await launch({ width: 1280, height: 720 });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 6).join('\n')));
await page.goto(URL + '?quickstart=1&mission=' + (process.env.MISSION || '1'), { waitUntil: 'domcontentloaded' });
try {
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
} catch (e) {
  console.log('NOT READY');
}
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/00-menu.png` });
// click deploy if briefing/menu visible
await page.waitForTimeout(+(process.env.WAIT || 6000));
await page.screenshot({ path: `${out}/01-start.png` });
const state = await page.evaluate(() => ({
  state: window.__northvale?.state,
  mission: window.__mission,
  tris: window.__northvale?.level?.tris,
  calls: window.__northvale?.renderer?.info?.render?.calls,
  soldiers: window.__northvale?.ai?.soldiers?.length,
  player: window.__northvale?.player ? [window.__northvale.player.pos.x, window.__northvale.player.pos.y, window.__northvale.player.pos.z] : null,
  fps: Math.round(window.__northvale?.fpsSmooth || 0),
}));
console.log('STATE', JSON.stringify(state));
console.log('ERRORS:\n' + (errors.slice(0, 25).join('\n') || 'none'));
await browser.close();
