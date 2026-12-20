// Records 30-second gameplay clips of the bot playing a mission, straight in the
// browser (MediaRecorder on the WebGL canvas — no ffmpeg needed).
// Usage: MISSIONS=1,2 SECONDS=30 node tools/record.mjs
import { launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';

const missions = (process.env.MISSIONS || '1').split(',').map((s) => Number(s.trim())).filter(Boolean);
const SECONDS = Number(process.env.SECONDS || 30);
const W = Number(process.env.W || 640);
const H = Number(process.env.H || 360);
const STILL_EVERY = Number(process.env.STILL_EVERY || 2.5);
const OUT = process.env.OUT || 'clips';
for (const d of ['', '/stills', '/frames']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const { browser, context } = await launch({ width: W, height: H });

for (const mission of missions) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  const webm = path.join(OUT, `m${mission}-${SECONDS}s.webm`);
  const fd = fs.openSync(webm, 'w');
  await page.exposeBinding('__recChunk', (_src, b64) => { fs.writeSync(fd, Buffer.from(b64, 'base64')); });

  await page.goto(`http://127.0.0.1:4173/?quickstart=1&mission=${mission}&auto=1&record=1&quality=low&shadows=0`,
    { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__northvale?.state === 'play', null, { timeout: 150000 });
  await page.waitForTimeout(600);

  // start browser-side recording of the canvas
  await page.evaluate(() => {
    const canvas = document.querySelector('#view');
    const stream = canvas.captureStream(30);
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_600_000 });
    rec.ondataavailable = async (e) => {
      if (!e.data || !e.data.size) return;
      const buf = new Uint8Array(await e.data.arrayBuffer());
      let s = '';
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      window.__recChunk(btoa(s));
    };
    rec.start(800);
    window.__rec = rec;
    window.__recMime = mime;
  });

  const t0 = Date.now();
  const marks = [];
  const stills = Math.floor(SECONDS / STILL_EVERY);
  for (let i = 0; i < stills; i++) {
    await page.waitForTimeout(STILL_EVERY * 1000);
    const t = +((Date.now() - t0) / 1000).toFixed(1);
    const shot = path.join(OUT, 'stills', `m${mission}-${String(t).replace('.', '_')}s.png`);
    await page.screenshot({ path: shot });
    let snap = null;
    try { snap = await page.evaluate(() => window.__northvale.bot.snapshot()); } catch { /* page busy */ }
    marks.push({ t, file: path.basename(shot), state: snap?.state, obj: snap?.obj, objText: snap?.objText, evidence: snap?.evidence, health: snap?.health, kills: snap?.kills, deaths: snap?.deaths, pos: snap?.debug?.pos, enemies: snap?.debug?.enemies });
  }

  const info = await page.evaluate(async () => {
    const rec = window.__rec;
    await new Promise((res) => { rec.onstop = res; rec.stop(); });
    return { mime: window.__recMime, state: window.__northvale.state };
  });
  await page.waitForTimeout(400);
  fs.closeSync(fd);
  const size = fs.statSync(webm).size;
  const rep = { mission, seconds: SECONDS, mime: info.mime, bytes: size, marks, errors: errors.slice(0, 10) };
  fs.writeFileSync(path.join(OUT, `m${mission}-report.json`), JSON.stringify(rep, null, 1));
  console.log(`m${mission}: ${(size / 1024 / 1024).toFixed(2)} MB, ${marks.length} stills, state ${info.state}, errors ${errors.length}`);
  console.log(`  marks: ${marks.map((m) => `${m.t}s ${m.state}/obj${m.obj}/hp${m.health}`).join(' · ')}`);
  if (errors.length) console.log('  ERR', errors.slice(0, 4));
  await page.close();
}
await browser.close();
console.log('clips written to', path.resolve(OUT));
