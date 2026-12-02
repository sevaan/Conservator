import { describe, expect, it } from 'vitest';
import { centreExposure, DEFAULT_LAMP, lightRig, RAKING_HEIGHT, rakingPosition } from '../../src/viewer/light';

const halfW = 0.377;
const halfH = 0.5;

describe('lightRig', () => {
  it('leaves a flat patch at the centre exactly as the museum photographed it', () => {
    for (const lamp of [DEFAULT_LAMP, { x: 0.4, y: -0.2 }, { x: 0, y: 0 }]) {
      for (const c of centreExposure(lightRig(lamp, false, halfW, halfH))) expect(c).toBeCloseTo(1, 6);
    }
  });

  it('keeps the picture readable in raking light', () => {
    const rig = lightRig(DEFAULT_LAMP, true, halfW, halfH);
    expect(rig.lampPos[2]).toBe(RAKING_HEIGHT);
    for (const c of centreExposure(rig)) {
      expect(c).toBeGreaterThan(0.6);
      expect(c).toBeLessThanOrEqual(1 + 1e-6);
    }
  });

  it('never lets the lamp gain run away', () => {
    const rig = lightRig({ x: 9, y: 9 }, true, halfW, halfH);
    expect(Math.max(...rig.lampColor)).toBeLessThan(15);
  });
});

describe('rakingPosition', () => {
  it('pushes the lamp out past the edge of the picture', () => {
    const at = rakingPosition(0.05, 0.02, halfW, halfH);
    expect(Math.abs(at.x)).toBeGreaterThan(halfW);
    // Same direction as it was dragged.
    expect(at.y / at.x).toBeCloseTo(0.02 / 0.05, 6);
  });

  it('leaves a lamp that is already outside where it is', () => {
    expect(rakingPosition(-2, 0.3, halfW, halfH)).toEqual({ x: -2, y: 0.3 });
  });

  it('copes with a lamp dead centre', () => {
    const at = rakingPosition(0, 0, halfW, halfH);
    expect(Number.isFinite(at.x) && Number.isFinite(at.y)).toBe(true);
    expect(Math.hypot(at.x, at.y)).toBeGreaterThan(halfW);
  });
});
