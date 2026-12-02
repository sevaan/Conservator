// Review screenshots at the reference phone's viewport.
//   node tools/dev/shots.mjs <base url> <out dir> [painting id ...]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [base, out, ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 14'] })).newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 600)));
const ready = () => page.waitForFunction(() => document.documentElement.dataset.state === 'ready', null, { timeout: 45000 });
const settle = async () => { await page.waitForTimeout(250); await ready(); };
const shot = (id, name) => page.screenshot({ path: `${out}/${id}-${name}.png` });

for (const id of only.length ? only : ['cma-1976-2', 'getty-78-pb-246']) {
  await page.goto(`${base}?p=${id}`);
  await ready();
  await shot(id, '1-framed');
  await page.evaluate(() => window.__conservator.pinTilt({ x: 5, y: -6 }));
  await settle();
  await shot(id, '2-tilted');
  await page.evaluate(() => window.__conservator.pinTilt({ x: 0, y: 0 }));
  await page.click('#t-raking');
  await settle();
  await shot(id, '3-raking');
  await page.click('#t-frame');
  await settle();
  await shot(id, '4-raking-bare');
  await page.evaluate(() => window.__conservator.zoomTo(5));
  await settle();
  await shot(id, '5-raking-close');
  await page.click('#t-raking');
  await settle();
  await shot(id, '6-close');
  await page.evaluate(() => window.__conservator.pinTilt({ x: 4, y: 5 }));
  await settle();
  await shot(id, '7-close-tilted');
  await page.evaluate(() => window.__conservator.pinTilt({ x: 0, y: 0 }));
  await page.evaluate(() => window.__conservator.zoomTo(1e6));
  await settle();
  await shot(id, '8-closest');
  await page.click('#t-raking');
  await settle();
  await shot(id, '9-closest-raking');
}
await browser.close();
