import { describe, expect, it } from 'vitest';
import { buildPyramid, pickLevel, tileCount, tilePixels, tileRect, visibleTiles } from '../../src/data/pyramid';

describe('buildPyramid', () => {
  const p = buildPyramid(6175, 8192, 512);

  it('starts with the whole image inside one tile and ends at full size', () => {
    expect(p.levels[0]).toMatchObject({ level: 0, cols: 1, rows: 1 });
    expect(Math.max(p.levels[0].width, p.levels[0].height)).toBeLessThanOrEqual(512);
    expect(p.levels.at(-1)).toMatchObject({ width: 6175, height: 8192, cols: 13, rows: 16 });
  });

  it('doubles at each level', () => {
    for (let i = 1; i < p.levels.length; i++) {
      expect(p.levels[i].height / p.levels[i - 1].height).toBeCloseTo(2, 1);
    }
  });

  it('handles an image smaller than one tile', () => {
    const small = buildPyramid(300, 200, 512);
    expect(small.levels).toHaveLength(1);
    expect(tileCount(small)).toBe(1);
  });

  it('rejects nonsense sizes', () => {
    expect(() => buildPyramid(0, 100)).toThrow();
  });
});

describe('tiles', () => {
  const p = buildPyramid(1300, 1000, 512);
  const top = p.levels.length - 1;

  it('crops edge tiles to the image', () => {
    expect(tilePixels(p, { level: top, x: 2, y: 1 })).toEqual({ x: 1024, y: 512, w: 276, h: 488 });
  });

  it('covers the image exactly, with no gaps or overlap', () => {
    for (const l of p.levels) {
      let area = 0;
      for (let y = 0; y < l.rows; y++) {
        for (let x = 0; x < l.cols; x++) {
          const r = tileRect(p, { level: l.level, x, y });
          area += (r.x1 - r.x0) * (r.y1 - r.y0);
          expect(r.x1).toBeLessThanOrEqual(1 + 1e-12);
          expect(r.y1).toBeLessThanOrEqual(1 + 1e-12);
        }
      }
      expect(area).toBeCloseTo(1, 10);
    }
  });

  it('finds only the tiles in view', () => {
    expect(visibleTiles(p, top, { x0: 0, y0: 0, x1: 1, y1: 1 })).toHaveLength(6);
    expect(visibleTiles(p, top, { x0: 0.01, y0: 0.01, x1: 0.2, y1: 0.2 })).toEqual([{ level: top, x: 0, y: 0 }]);
    // A view that hangs off the edge is clipped, and one that misses is empty.
    expect(visibleTiles(p, top, { x0: 0.9, y0: 0.9, x1: 1.5, y1: 1.5 })).toEqual([{ level: top, x: 2, y: 1 }]);
    expect(visibleTiles(p, top, { x0: 1.1, y0: 0, x1: 1.4, y1: 1 })).toEqual([]);
  });

  it('does not include a tile that only touches the view edge', () => {
    const x = 512 / 1300;
    expect(visibleTiles(p, top, { x0: 0, y0: 0, x1: x, y1: 0.1 }).map((t) => t.x)).toEqual([0]);
  });
});

describe('pickLevel', () => {
  const p = buildPyramid(6175, 8192, 512);

  it('uses the coarsest level that is still sharp', () => {
    expect(pickLevel(p, 300)).toBe(0);
    expect(pickLevel(p, 386)).toBe(0);
    expect(pickLevel(p, 387)).toBe(1);
    expect(pickLevel(p, 3000)).toBe(3);
  });

  it('stops at the top level', () => {
    expect(pickLevel(p, 1e6)).toBe(p.levels.length - 1);
  });
});
