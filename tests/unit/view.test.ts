import { describe, expect, it } from 'vitest';
import { clampView, limits, screenToWorld, visibleImageRect, zoomAbout, type Viewport } from '../../src/viewer/view';

const aspect = 0.75;
const phone: Viewport = { width: 390, height: 844, inset: { top: 20, right: 20, bottom: 180, left: 20 } };

describe('limits', () => {
  const lim = limits(aspect, phone, 8192);

  it('fits the whole picture inside the clear area', () => {
    expect(lim.fit.scale * aspect).toBeLessThanOrEqual(350 + 1e-9);
    expect(lim.fit.scale).toBeLessThanOrEqual(644 + 1e-9);
  });

  it('centres the picture in the clear area, above the label', () => {
    const rect = visibleImageRect(lim.fit, phone, aspect);
    const topGap = -rect.y0 * lim.fit.scale;
    const bottomGap = (rect.y1 - 1) * lim.fit.scale;
    expect(bottomGap - topGap).toBeCloseTo(160, 6);
  });

  it('leaves room for a frame when asked', () => {
    const pad = 0.1;
    const framed = limits(aspect, phone, 8192, pad);
    expect(framed.fit.scale * (aspect + 2 * pad)).toBeLessThanOrEqual(350 + 1e-9);
    expect(framed.fit.scale * (1 + 2 * pad)).toBeLessThanOrEqual(644 + 1e-9);
    expect(framed.fit.scale).toBeLessThan(lim.fit.scale);
  });

  it('lets zoom reach the closest size given', () => {
    expect(lim.maxScale).toBe(8192);
  });
});

describe('zoomAbout', () => {
  it('keeps the point under the finger still', () => {
    const lim = limits(aspect, phone, 8192);
    const before = screenToWorld(lim.fit, phone, 120, 300);
    const zoomed = zoomAbout(lim.fit, phone, 120, 300, lim.fit.scale * 5);
    const after = screenToWorld(zoomed, phone, 120, 300);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
  });
});

describe('clampView', () => {
  const lim = limits(aspect, phone, 8192);

  it('returns to the fitted view when zoomed all the way out', () => {
    const v = clampView({ cx: 3, cy: -2, scale: 1 }, aspect, phone, lim);
    expect(v).toEqual(lim.fit);
  });

  it('never lets the picture leave the clear area when zoomed in', () => {
    const scale = lim.fit.scale * 6;
    const v = clampView({ cx: 99, cy: 99, scale }, aspect, phone, lim);
    const rect = visibleImageRect(v, phone, aspect);
    // Dragged as far as it goes, the picture's right and top edges sit on the insets.
    expect((rect.x1 - 1) * aspect * scale).toBeCloseTo(phone.inset.right, 6);
    expect(-rect.y0 * scale).toBeCloseTo(phone.inset.top, 6);
  });

  it('caps the scale', () => {
    expect(clampView({ cx: 0, cy: 0, scale: 1e9 }, aspect, phone, lim).scale).toBe(lim.maxScale);
  });
});
