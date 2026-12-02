import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

// Plays through what the build offers on the reference phone's viewport and
// keeps screenshots in test-results/screens for review.

const dir = path.resolve(import.meta.dirname, '../../public/assets/paintings');
const ids: string[] = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')).paintings;
const shot = (name: string) => ({ path: `test-results/screens/${name}.png` });

type Area = { left: number; top: number; width: number; height: number };

async function ready(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
}

const state = (page: Page) => page.evaluate(() => window.__conservator!.state());

/** The middle of the painting as it is on screen, in screenshot pixels. */
async function middleOfPainting(page: Page): Promise<Area> {
  const rect = await page.evaluate(() => window.__conservator!.rect());
  const dpr = await page.evaluate(() => devicePixelRatio);
  return middle(rect.left * dpr, rect.top * dpr, rect.width * dpr, rect.height * dpr);
}

const middle = (left: number, top: number, width: number, height: number): Area => ({
  left: Math.round(left + width * 0.3),
  top: Math.round(top + height * 0.3),
  width: Math.round(width * 0.4),
  height: Math.round(height * 0.4),
});

// sharp's stats() describe its input, not the pipeline, so crop to a buffer first.
async function stats(input: Buffer | string, area: Area) {
  const crop = await sharp(input).removeAlpha().extract(area).png().toBuffer();
  const s = await sharp(crop).stats();
  // Fine relief: how much each pixel differs from its blurred surroundings.
  const grey = await sharp(crop).greyscale().raw().toBuffer();
  const soft = await sharp(crop).greyscale().blur(4).raw().toBuffer();
  let relief = 0;
  for (let i = 0; i < grey.length; i++) relief += Math.abs(grey[i] - soft[i]);
  return { mean: s.channels.map((c) => c.mean), relief: relief / grey.length };
}

for (const id of ids) {
  test(`${id}: an object under a lamp`, async ({ page }) => {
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
    await page.screenshot(shot(`${id}-1-framed`));
    expect(await state(page)).toMatchObject({ framed: true, raking: false });

    // The wall label opens from the tray, names the work and credits the museum.
    const label = page.locator('#label');
    await expect(label).toBeHidden();
    await page.locator('#t-label').click();
    await expect(label).toBeVisible();
    await expect(label).toContainText(record.title);
    await expect(label).toContainText(record.artist);
    await expect(label).toContainText(record.accessionNumber);
    await expect(label).toContainText('inferred from the photograph');
    await expect(page.locator('#l-rights')).toHaveAttribute('href', record.museumPageUrl);
    await page.screenshot(shot(`${id}-2-label`));
    await page.locator('#t-label').click();
    await expect(label).toBeHidden();

    // Under the studio lamp, the middle of the picture keeps the colours of
    // the museum photograph.
    const tile = path.join(dir, id, 'tiles/0/0_0.jpg');
    const tileSize = await sharp(tile).metadata();
    const inImage = await stats(tile, middle(0, 0, tileSize.width!, tileSize.height!));
    const lit = await stats(await page.screenshot(), await middleOfPainting(page));
    for (let c = 0; c < 3; c++) expect(Math.abs(lit.mean[c] - inImage.mean[c]), `channel ${c}`).toBeLessThan(6);

    // Dragging the whole picture tilts it; letting go, it settles back.
    const size = page.viewportSize()!;
    await page.mouse.move(size.width / 2, size.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(size.width / 2 + 90, size.height * 0.4 + 40, { steps: 6 });
    const held = await state(page);
    expect(held.tilt.y).toBeGreaterThan(2);
    expect(held.tilt.x).toBeGreaterThan(0.8);
    expect(held.zoom).toBeCloseTo(1, 3);
    await page.screenshot(shot(`${id}-3-tilted`));
    await page.mouse.up();
    // CI draws in software at a few frames a second, so allow it time to settle.
    await expect.poll(async () => Math.abs((await state(page)).tilt.y), { timeout: 30_000 }).toBeLessThan(0.05);
    await ready(page);

    // Raking light keeps the picture readable and brings out relief:
    // the same patch has more fine contrast than it had under the lamp.
    await page.locator('#t-raking').click();
    await ready(page);
    await page.screenshot(shot(`${id}-4-raking`));
    const raked = await stats(await page.screenshot(), await middleOfPainting(page));
    expect(raked.mean[0]).toBeGreaterThan(lit.mean[0] * 0.45);
    expect(raked.relief).toBeGreaterThan(lit.relief * 1.25);

    // The lamp can be dragged, and in raking light it stays outside the picture.
    const lamp = page.locator('#lamp');
    const before = (await lamp.boundingBox())!;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(size.width * 0.9, size.height * 0.45, { steps: 5 });
    await page.mouse.up();
    const after = (await lamp.boundingBox())!;
    expect(after.x).toBeGreaterThan(before.x + 100);
    const rect = await page.evaluate(() => window.__conservator!.rect());
    expect(after.x + after.width / 2).toBeGreaterThan(rect.left + rect.width);

    // The frame lifts off, and the bare picture is refitted to the screen.
    await page.locator('#t-frame').click();
    await expect.poll(async () => (await state(page)).zoom, { timeout: 30_000 }).toBeCloseTo(1, 3);
    await ready(page);
    expect((await state(page)).framed).toBe(false);
    await page.screenshot(shot(`${id}-5-raking-bare`));

    // Double tap zooms in and a way home appears.
    const spot = { x: size.width * 0.5, y: size.height * 0.33 };
    await page.touchscreen.tap(spot.x, spot.y);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(async () => (await state(page)).zoom, { timeout: 30_000 }).toBeGreaterThan(3.5);
    await ready(page);
    await expect(page.locator('#whole')).toBeVisible();
    await page.screenshot(shot(`${id}-6-raking-closer`));

    // All the way in: the sharpest tiles are used.
    await page.locator('#t-raking').click();
    await page.evaluate(() => window.__conservator!.zoomTo(1e6));
    await ready(page);
    const close = await state(page);
    expect(close.zoom).toBeCloseTo(close.maxZoom, 3);
    expect(close.level).toBe(close.topLevel);
    await page.screenshot(shot(`${id}-7-brushwork`));

    // And back.
    await page.locator('#whole').click();
    await expect.poll(async () => (await state(page)).zoom, { timeout: 30_000 }).toBeCloseTo(1, 3);

    expect(offsite, 'nothing may load from another server').toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('turns to the next painting', async ({ page }) => {
  test.skip(ids.length < 2, 'needs two paintings');
  await page.goto(`./?p=${ids[0]}`);
  await ready(page);
  await page.locator('#t-label').click();
  await page.locator('#next').click();
  await expect(page).toHaveURL(new RegExp(`p=${ids[1]}`));
  await ready(page);
  await expect(page.locator('#count')).toHaveText(`2 of ${ids.length}`);
});
