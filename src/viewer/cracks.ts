// Generates a tileable craquelure network from a seed: islands of paint
// separated by cracks. Each texel stores how far it is from the nearest
// crack and which way is "away from the crack", which is all the surface
// shader needs to raise cupped edges and cut the groove. No WebGL.

export const CRACK_CELLS = 16;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns RGBA bytes, `size` square. R: distance to the nearest crack, where
 * 255 is half an island or more. G, B: unit direction away from that crack,
 * 128 being zero, in image space (y down). The pattern repeats at the edges.
 */
export function crackField(seed: number, size = 512, cells = CRACK_CELLS): Uint8Array {
  const rand = mulberry32(seed);
  // One jittered seed point per grid cell.
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    px[i] = 0.12 + rand() * 0.76;
    py[i] = 0.12 + rand() * 0.76;
  }

  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = ((x + 0.5) / size) * cells;
      const fy = ((y + 0.5) / size) * cells;
      const cx = Math.floor(fx);
      const cy = Math.floor(fy);
      let d1 = Infinity;
      let d2 = Infinity;
      let ax = 0, ay = 0, bx = 0, by = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const gy = cy + j;
          const k = ((gy + cells) % cells) * cells + ((gx + cells) % cells);
          const sx = gx + px[k];
          const sy = gy + py[k];
          const d = (sx - fx) ** 2 + (sy - fy) ** 2;
          if (d < d1) {
            d2 = d1; bx = ax; by = ay;
            d1 = d; ax = sx; ay = sy;
          } else if (d < d2) {
            d2 = d; bx = sx; by = sy;
          }
        }
      }
      // Distance to the line midway between the two nearest island centres.
      const sep = Math.hypot(ax - bx, ay - by) || 1;
      const edge = (d2 - d1) / (2 * sep);
      const o = (y * size + x) * 4;
      out[o] = Math.min(255, Math.round(edge * 2 * 255));
      out[o + 1] = Math.round(128 + ((ax - bx) / sep) * 127);
      out[o + 2] = Math.round(128 + ((ay - by) / sep) * 127);
      out[o + 3] = 255;
    }
  }
  return out;
}
