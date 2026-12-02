// Tile pyramid maths, shared by the asset pipeline (which cuts the tiles)
// and the viewer (which decides which ones to load). No DOM, no I/O.

export interface PyramidLevel {
  level: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
}

export interface Pyramid {
  schema: 1;
  /** Pixel size of the top level. */
  width: number;
  height: number;
  tileSize: number;
  format: 'jpg';
  levels: PyramidLevel[];
}

/** A rectangle in image space, 0..1 on both axes, origin top left. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TileId {
  level: number;
  x: number;
  y: number;
}

/**
 * Level 0 is the whole image inside one tile. Each level doubles the one
 * before it, and the last level is the full size given.
 */
export function buildLevels(width: number, height: number, tileSize: number): PyramidLevel[] {
  if (!(width > 0 && height > 0 && tileSize > 0)) {
    throw new Error(`Bad pyramid size ${width} x ${height}, tile ${tileSize}`);
  }
  const top = Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / tileSize)));
  const levels: PyramidLevel[] = [];
  for (let level = 0; level <= top; level++) {
    const scale = 2 ** (top - level);
    const w = Math.max(1, Math.ceil(width / scale));
    const h = Math.max(1, Math.ceil(height / scale));
    levels.push({
      level,
      width: w,
      height: h,
      cols: Math.ceil(w / tileSize),
      rows: Math.ceil(h / tileSize),
    });
  }
  return levels;
}

export function buildPyramid(width: number, height: number, tileSize = 512): Pyramid {
  return { schema: 1, width, height, tileSize, format: 'jpg', levels: buildLevels(width, height, tileSize) };
}

/**
 * The coarsest level that still gives at least one image pixel per screen
 * pixel. `screenPxPerImageWidth` is how many device pixels the whole image
 * is currently drawn across.
 */
export function pickLevel(pyramid: Pyramid, screenPxPerImageWidth: number): number {
  for (const l of pyramid.levels) {
    if (l.width >= screenPxPerImageWidth) return l.level;
  }
  return pyramid.levels.length - 1;
}

/** Pixel bounds of a tile within its level. */
export function tilePixels(pyramid: Pyramid, t: TileId): { x: number; y: number; w: number; h: number } {
  const l = pyramid.levels[t.level];
  const x = t.x * pyramid.tileSize;
  const y = t.y * pyramid.tileSize;
  return {
    x,
    y,
    w: Math.min(pyramid.tileSize, l.width - x),
    h: Math.min(pyramid.tileSize, l.height - y),
  };
}

/** Where a tile sits in image space. */
export function tileRect(pyramid: Pyramid, t: TileId): Rect {
  const l = pyramid.levels[t.level];
  const p = tilePixels(pyramid, t);
  return {
    x0: p.x / l.width,
    y0: p.y / l.height,
    x1: (p.x + p.w) / l.width,
    y1: (p.y + p.h) / l.height,
  };
}

/** Tiles of one level that touch the visible rectangle. */
export function visibleTiles(pyramid: Pyramid, level: number, view: Rect): TileId[] {
  const l = pyramid.levels[level];
  const x0 = Math.max(0, view.x0);
  const y0 = Math.max(0, view.y0);
  const x1 = Math.min(1, view.x1);
  const y1 = Math.min(1, view.y1);
  if (x1 <= x0 || y1 <= y0) return [];
  const ts = pyramid.tileSize;
  const cx0 = Math.floor((x0 * l.width) / ts);
  const cy0 = Math.floor((y0 * l.height) / ts);
  const cx1 = Math.min(l.cols - 1, Math.ceil((x1 * l.width) / ts) - 1);
  const cy1 = Math.min(l.rows - 1, Math.ceil((y1 * l.height) / ts) - 1);
  const out: TileId[] = [];
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) out.push({ level, x, y });
  }
  return out;
}

export function tileKey(t: TileId): string {
  return `${t.level}/${t.x}_${t.y}`;
}

export function tilePath(pyramid: Pyramid, t: TileId): string {
  return `tiles/${tileKey(t)}.${pyramid.format}`;
}

export function tileCount(pyramid: Pyramid): number {
  return pyramid.levels.reduce((n, l) => n + l.cols * l.rows, 0);
}
