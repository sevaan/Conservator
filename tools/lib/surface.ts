// Derives a relief map from a museum photograph.
//
// Museums rarely publish surface scans, so this is an inference: paint is
// assumed to stand higher where fine detail is lighter than its surroundings
// (lead white impasto), and the dark hairlines of real cracks are cut deeper.
// It is plausible, not measured, and only ever changes shading.
//
// Output: an RGB image. R and G hold the surface lean (minus the height
// gradient) along x to the right and y upward, 128 meaning flat. B holds
// height, 128 meaning the mean surface.

import sharp from 'sharp';
import type { Surface } from '../../src/data/surface';

const LONG_EDGE = 2048;

/** Separable Gaussian blur on a float image. */
export function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) sum += kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;

  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) acc += src[row + Math.min(w - 1, Math.max(0, x + k))] * kernel[k + radius];
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) acc += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x] * kernel[k + radius];
      out[y * w + x] = acc;
    }
  }
  return out;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Height from lightness (0..1), in units of lightness. Positive is toward
 * the viewer.
 */
export function heightFromLightness(light: Float32Array, w: number, h: number): Float32Array {
  const fine = blur(light, w, h, 1.1);
  const mid = blur(light, w, h, 3.5);
  const broad = blur(light, w, h, 11);
  const out = new Float32Array(light.length);
  for (let i = 0; i < out.length; i++) {
    // Thick, light paint holds the mark of the brush; thin darks lie flat.
    const body = 0.25 + 0.75 * smoothstep(0.12, 0.7, mid[i]);
    const strokes = (fine[i] - mid[i]) * 1.0 + (mid[i] - broad[i]) * 0.55;
    // A thin dark line that is not there at a broader scale is a crack.
    const crack = Math.max(0, mid[i] - fine[i] - 0.012);
    out[i] = strokes * body - crack * 1.6;
  }
  return out;
}

/** Encodes height as lean and height bytes. `gain` is lean per unit of height gradient per pixel. */
export function encodeRelief(height: Float32Array, w: number, h: number, gain: number): Buffer {
  const out = Buffer.alloc(w * h * 3);
  const at = (x: number, y: number) => height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 127)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) / 2;
      // Image rows run downward; the surface's y axis runs upward.
      const dy = (at(x, y - 1) - at(x, y + 1)) / 2;
      const o = (y * w + x) * 3;
      out[o] = byte(-dx * gain);
      out[o + 1] = byte(-dy * gain);
      out[o + 2] = byte(height[y * w + x] * 6);
    }
  }
  return out;
}

export function supportFromMedium(medium: string): Surface['support'] {
  return /panel|wood|oak|poplar|copper/i.test(medium) ? 'panel' : 'canvas';
}

/** Small stable hash, so each painting gets its own generated craquelure. */
export function seedFromId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

export async function deriveSurface(source: string, file: string, id: string, medium: string): Promise<Surface> {
  const { data, info } = await sharp(source, { limitInputPixels: false })
    .rotate()
    .resize(LONG_EDGE, LONG_EDGE, { fit: 'inside', kernel: 'lanczos3' })
    .removeAlpha()
    .toColourspace('srgb')
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = data[i * info.channels] / 255;

  const height = heightFromLightness(light, w, h);
  await sharp(encodeRelief(height, w, h, 14), { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toFile(file);

  const support = supportFromMedium(medium);
  return {
    schema: 1,
    support,
    relief: { file: 'relief.jpg', width: w, height: h },
    // Typical for the period: a plain-weave linen of about a dozen threads
    // to the centimetre; an oak panel with fine vertical grain.
    threadsPerCm: support === 'canvas' ? 12 : 0,
    craquelure: {
      seed: seedFromId(id),
      // Island size in centimetres, across and along the grain.
      cellCm: support === 'canvas' ? [0.8, 0.8] : [0.5, 1.0],
      // A generated network over a small panel reads as a filter, not as age,
      // so panels show only the cracks that are in the photograph.
      amount: support === 'canvas' ? 0.5 : 0,
    },
  };
}
