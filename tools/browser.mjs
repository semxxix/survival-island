// Shared Playwright launcher for the self-check tooling.
// Uses the locally provisioned headless Chromium (see tools/get-browser.mjs).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANDIDATES = [
  process.env.CHROME_PATH,
  '/tmp/chromium',
  path.join(ROOT, '.browser', 'chromium'),
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);

export function findChrome() {
  for (const c of CANDIDATES) if (fs.existsSync(c)) return c;
  throw new Error('No Chromium found. Run: node tools/get-browser.mjs');
}

export function libPath() {
  if (process.env.STUB_LIBS) return process.env.STUB_LIBS;
  if (fs.existsSync('/tmp/stublibs')) return '/tmp/stublibs';
  const local = path.join(ROOT, '.browser', 'libs');
  if (fs.existsSync(local)) return local;
  return '';
}

export async function launch({ width = 1280, height = 720 } = {}) {
  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox',
      '--autoplay-policy=no-user-gesture-required',
      '--force-device-scale-factor=1',
      `--window-size=${width},${height}`,
    ],
    env: { ...process.env, LD_LIBRARY_PATH: libPath() },
  });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  return { browser, context };
}
