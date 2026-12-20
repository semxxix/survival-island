import { launch } from './browser.mjs';
import fs from 'node:fs';
fs.mkdirSync('clips/shots', { recursive: true });
const { browser, context } = await launch();
const errors = [];
for (let m = Number(process.env.START || 1); m <= 6; m++) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`m${m}: ${e.message}`));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`m${m} console: ${msg.text()}`); });
  await page.goto(`http://127.0.0.1:4173/?quickstart=1&mission=${m}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 90000 });
  await page.waitForTimeout(1400);
  const info = await page.evaluate(() => {
    const g = window.__northvale;
    const o = g.director.mission.objectives[0];
    return { tris: Math.round(g.level.tris), calls: g.renderer.info.render.calls, obj: o.text, start: [g.player.pos.x, g.player.pos.z], at: o.at, fps: Math.round(g.fpsSmooth) };
  });
  await page.screenshot({ path: `clips/shots/m${m}-start.png` });
  // move to a mid-mission point to check content density
  await page.evaluate(() => {
    const g = window.__northvale;
    const o = g.director.mission.objectives[1] || g.director.mission.objectives[0];
    const p = g.level.nav.nearestFree(o.at[0], o.at[1] + 16, 12);
    g.player.pos.set(p.x, 0, p.z);
    g.player.yaw = Math.atan2(-(o.at[0] - p.x), -(o.at[1] - p.z));
    g.director.activateObjective(1, true);
    g.ai.soldiers.forEach((s) => { if (s.team === 'enemy') { s.alert = 1.2; } });
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `clips/shots/m${m}-mid.png` });
  console.log(m, JSON.stringify(info));
  await page.close();
}
console.log('ERRORS', errors.length ? errors.slice(0, 12) : 'none');
await browser.close();
