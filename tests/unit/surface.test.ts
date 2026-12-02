import { describe, expect, it } from 'vitest';
import { crackField } from '../../src/viewer/cracks';
import { blur, encodeRelief, heightFromLightness, seedFromId, supportFromMedium } from '../../tools/lib/surface';

describe('relief from a photograph', () => {
  const w = 48;
  const h = 32;

  it('finds a flat picture flat', () => {
    const flat = new Float32Array(w * h).fill(0.4);
    const out = encodeRelief(heightFromLightness(flat, w, h), w, h, 14);
    expect(new Set(out).size).toBe(1);
    expect(out[0]).toBe(128);
  });

  it('raises a light stroke and leans its sides away from it', () => {
    const light = new Float32Array(w * h).fill(0.3);
    for (let y = 0; y < h; y++) for (let x = 22; x < 26; x++) light[y * w + x] = 0.9;
    const height = heightFromLightness(light, w, h);
    const mid = 16 * w;
    expect(height[mid + 24]).toBeGreaterThan(height[mid + 10]);
    const out = encodeRelief(height, w, h, 14);
    // Left of the ridge the surface leans left (below 128); right of it, right.
    expect(out[(mid + 21) * 3]).toBeLessThan(128);
    expect(out[(mid + 26) * 3]).toBeGreaterThan(128);
    // A vertical stroke has no lean up or down.
    expect(out[(mid + 21) * 3 + 1]).toBe(128);
  });

  it('cuts a thin dark line deeper than its surroundings', () => {
    const light = new Float32Array(w * h).fill(0.6);
    for (let y = 0; y < h; y++) light[y * w + 24] = 0.15;
    const height = heightFromLightness(light, w, h);
    expect(height[16 * w + 24]).toBeLessThan(height[16 * w + 12] - 0.05);
  });

  it('blurs without changing the average', () => {
    const src = new Float32Array(w * h).map((_, i) => (i * 37) % 11);
    const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(blur(src, w, h, 2))).toBeCloseTo(mean(src), 1);
  });
});

describe('support and seed', () => {
  it('reads the support from the medium line', () => {
    expect(supportFromMedium('Oil on canvas')).toBe('canvas');
    expect(supportFromMedium('Oil on panel')).toBe('panel');
    expect(supportFromMedium('Oil on oak')).toBe('panel');
  });

  it('gives each painting its own stable seed', () => {
    expect(seedFromId('cma-1976-2')).toBe(seedFromId('cma-1976-2'));
    expect(seedFromId('cma-1976-2')).not.toBe(seedFromId('getty-78-pb-246'));
  });
});

describe('crackField', () => {
  const size = 64;
  const field = crackField(1234, size, 8);

  it('is the same for the same seed and different for another', () => {
    expect(crackField(1234, size, 8)).toEqual(field);
    expect(crackField(99, size, 8)).not.toEqual(field);
  });

  it('has both cracks and the middles of islands', () => {
    const distances = field.filter((_, i) => i % 4 === 0);
    expect(Math.min(...distances)).toBeLessThan(12);
    expect(Math.max(...distances)).toBeGreaterThan(150);
  });

  it('repeats at its edges', () => {
    // Texels either side of the wrap are as alike as any two neighbours.
    let seam = 0;
    let inside = 0;
    for (let y = 0; y < size; y++) {
      seam += Math.abs(field[(y * size + size - 1) * 4] - field[y * size * 4]);
      inside += Math.abs(field[(y * size + 31) * 4] - field[(y * size + 32) * 4]);
    }
    expect(seam).toBeLessThan(inside * 2 + size * 4);
  });
});
