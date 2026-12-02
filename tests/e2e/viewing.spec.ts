import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

// Plays through what M0 offers on the reference phone's viewport and keeps
// screenshots in test-results/screens for review.

const dir = path.resolve(import.meta.dirname, '../../public/assets/paintings');
const ids: string[] = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')).paintings;
const shot = (name: string) => ({ path: `test-results/screens/${name}.png` });

async function ready(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
}

for (const id of ids) {
  test(`${id}: hangs, zooms to full resolution and returns`, async ({ page }) => {
    const record = JSON.parse(readFileSync(path.join(dir, id, 'record.json'), 'utf8'));
    const offsite: string[] = [];
    const errors: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.hostname !== 'localhost') offsite.push(r.url());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.goto(`./?p=${id}`);
    await ready(page);

    // The wall label names the work and credits the museum.
    const label = page.locator('#label');
    await expect(label).toBeVisible();
    await expect(label).toContainText(record.title);
    await expect(label).toContainText(record.artist);
    await expect(label).toContainText(record.accessionNumber);
    await expect(page.locator('#l-rights')).toHaveAttribute('href', record.museumPageUrl);

    // The picture is really drawn: the middle of the canvas is not bare wall.
    const size = page.viewportSize()!;
    await page.screenshot(shot(`${id}-1-whole`));
    // The picture is shown as the museum photographed it, neither darkened nor
    // tinted: the middle of what is on screen matches the middle of the image.
    const rect = await page.evaluate(() => window.__conservator!.rect());
    const dpr = await page.evaluate(() => devicePixelRatio);
    const middle = (left: number, top: number, width: number, height: number) => ({
      left: Math.round(left + width * 0.3),
      top: Math.round(top + height * 0.3),
      width: Math.round(width * 0.4),
      height: Math.round(height * 0.4),
    });
    // sharp's stats() describe its input, not the pipeline, so crop to a buffer first.
    const mean = async (input: Buffer | string, area: ReturnType<typeof middle>) =>
      (await sharp(await sharp(input).removeAlpha().extract(area).png().toBuffer()).stats()).channels.map((c) => c.mean);
    const tile = path.join(dir, id, 'tiles/0/0_0.jpg');
    const tileSize = await sharp(tile).metadata();
    const onScreen = await mean(await page.screenshot(), middle(rect.left * dpr, rect.top * dpr, rect.width * dpr, rect.height * dpr));
    const inImage = await mean(tile, middle(0, 0, tileSize.width!, tileSize.height!));
    for (let c = 0; c < 3; c++) expect(Math.abs(onScreen[c] - inImage[c]), `channel ${c}`).toBeLessThan(4);
    const whole = await page.evaluate(() => window.__conservator!.state());
    expect(whole.zoom).toBeCloseTo(1, 3);
    expect(whole.tilesLoaded).toBeGreaterThan(0);

    // Double tap zooms in; the label steps back and a way home appears.
    const spot = { x: size.width * 0.5, y: size.height * 0.33 };
    await page.touchscreen.tap(spot.x, spot.y);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(() => page.evaluate(() => window.__conservator!.state().zoom)).toBeGreaterThan(3.5);
    await ready(page);
    await expect(label).toHaveClass(/away/);
    await expect(page.locator('#whole')).toBeVisible();
    await page.screenshot(shot(`${id}-2-closer`));

    // All the way in: the sharpest tiles are used.
    await page.evaluate(() => window.__conservator!.zoomTo(1e6));
    await ready(page);
    const close = await page.evaluate(() => window.__conservator!.state());
    expect(close.zoom).toBeCloseTo(close.maxZoom, 3);
    expect(close.level).toBe(close.topLevel);
    await page.screenshot(shot(`${id}-3-brushwork`));

    // And back.
    await page.locator('#whole').click();
    await expect.poll(() => page.evaluate(() => window.__conservator!.state().zoom)).toBeCloseTo(1, 3);
    await expect(label).not.toHaveClass(/away/);

    expect(offsite, 'nothing may load from another server').toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('turns to the next painting', async ({ page }) => {
  test.skip(ids.length < 2, 'needs two paintings');
  await page.goto(`./?p=${ids[0]}`);
  await ready(page);
  await page.locator('#next').click();
  await expect(page).toHaveURL(new RegExp(`p=${ids[1]}`));
  await ready(page);
  await expect(page.locator('#count')).toHaveText(`2 of ${ids.length}`);
});
