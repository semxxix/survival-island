// Pose the camera and grab a frame: X=, Z=, YAW=, PITCH=, MISSION=, OUT=
import { launch } from './browser.mjs';
import fs from 'node:fs';
const env = process.env;
const URL = env.URL || 'http://127.0.0.1:4173/';
const mission = env.MISSION || '1';
const poses = (env.POSES || `${env.X || 0},${env.Z || 30},${env.YAW || 0},${env.PITCH || 0}`).split(';');
fs.mkdirSync('clips/shots', { recursive: true });
const { browser, context } = await launch({ width: +(env.W || 1024), height: +(env.H || 576) });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${URL}?quickstart=1&mission=${mission}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 60000 });
await page.waitForTimeout(+(env.SETTLE || 2500));
let i = 0;
for (const pose of poses) {
  const [x, z, yaw, pitch] = pose.split(',').map(Number);
  await page.evaluate(({ x, z, yaw, pitch }) => {
    const g = window.__northvale;
    g.player.pos.set(x, 0, z);
    g.player.yaw = yaw; g.player.pitch = pitch;
    g.player.vel.set(0, 0, 0);
    g.ai.soldiers.forEach((s) => { if (s.team === 'enemy') s.alert = 1; });
  }, { x, z, yaw, pitch });
  await page.waitForTimeout(+(env.HOLD || 900));
  const name = env.OUT ? `${env.OUT}-${i}` : `m${mission}-${i}`;
  await page.screenshot({ path: `clips/shots/${name}.png`, timeout: 120000 });
  i++;
}
const info = await page.evaluate(() => ({
  tris: Math.round(window.__northvale.level.tris),
  calls: window.__northvale.renderer.info.render.calls,
  fps: Math.round(window.__northvale.fpsSmooth),
  soldiers: window.__northvale.ai.soldiers.map((s) => ({ n: s.name, t: s.team, p: [Math.round(s.pos.x), Math.round(s.pos.z)], alive: s.alive })),
}));
console.log(JSON.stringify(info));
console.log('ERRORS', errors.slice(0, 5));
await browser.close();
