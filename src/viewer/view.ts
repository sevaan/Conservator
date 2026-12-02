// Camera maths for looking straight at a painting. No DOM, no WebGL.
//
// World space: the painting is centred on the origin, 1 unit tall and
// `aspect` units wide, y up. A view is a centre point and a scale in CSS
// pixels per world unit.

import type { Rect } from '../data/pyramid';

export interface View {
  cx: number;
  cy: number;
  scale: number;
}

export interface Viewport {
  width: number;
  height: number;
  /** Screen space kept clear around the painting when it is shown whole. */
  inset: { top: number; right: number; bottom: number; left: number };
}

export interface Limits {
  fit: View;
  minScale: number;
  maxScale: number;
}

/**
 * `fullHeightPx` is the height in CSS pixels at which the picture is drawn
 * at its closest. Zoom stops there.
 */
export function limits(aspect: number, vp: Viewport, fullHeightPx: number, pad = 0): Limits {
  const availW = Math.max(1, vp.width - vp.inset.left - vp.inset.right);
  const availH = Math.max(1, vp.height - vp.inset.top - vp.inset.bottom);
  // `pad` is extra room on every side, in world units, for a frame.
  const scale = Math.min(availW / (aspect + 2 * pad), availH / (1 + 2 * pad));
  const fit: View = {
    cx: (vp.inset.right - vp.inset.left) / (2 * scale),
    cy: (vp.inset.top - vp.inset.bottom) / (2 * scale),
    scale,
  };
  return { fit, minScale: scale, maxScale: Math.max(scale, fullHeightPx) };
}

/** Keeps the scale in range and the painting from being dragged out of sight. */
export function clampView(v: View, aspect: number, vp: Viewport, lim: Limits): View {
  const scale = Math.min(lim.maxScale, Math.max(lim.minScale, v.scale));
  const axis = (c: number, half: number, lo: number, hi: number, size: number, sign: number) => {
    // lo and hi are the insets on the low and high world side of this axis.
    const visible = (size - lo - hi) / (2 * scale);
    const offset = (sign * (hi - lo)) / (2 * scale);
    if (half <= visible) return offset;
    const reach = half - visible;
    return Math.min(offset + reach, Math.max(offset - reach, c));
  };
  return {
    cx: axis(v.cx, aspect / 2, vp.inset.left, vp.inset.right, vp.width, 1),
    cy: axis(v.cy, 0.5, vp.inset.bottom, vp.inset.top, vp.height, 1),
    scale,
  };
}

/** World point under a screen point (CSS pixels from the top left). */
export function screenToWorld(v: View, vp: Viewport, sx: number, sy: number): { x: number; y: number } {
  return {
    x: v.cx + (sx - vp.width / 2) / v.scale,
    y: v.cy - (sy - vp.height / 2) / v.scale,
  };
}

/** Changes scale while keeping the world point under (sx, sy) where it is. */
export function zoomAbout(v: View, vp: Viewport, sx: number, sy: number, scale: number): View {
  const p = screenToWorld(v, vp, sx, sy);
  return {
    cx: p.x - (sx - vp.width / 2) / scale,
    cy: p.y + (sy - vp.height / 2) / scale,
    scale,
  };
}

/** The part of the image on screen, in image space (0..1, origin top left). */
export function visibleImageRect(v: View, vp: Viewport, aspect: number): Rect {
  const halfW = vp.width / (2 * v.scale);
  const halfH = vp.height / (2 * v.scale);
  return {
    x0: (v.cx - halfW + aspect / 2) / aspect,
    x1: (v.cx + halfW + aspect / 2) / aspect,
    y0: 0.5 - (v.cy + halfH),
    y1: 0.5 - (v.cy - halfH),
  };
}

export function sameView(a: View, b: View, eps = 1e-5): boolean {
  return Math.abs(a.cx - b.cx) < eps && Math.abs(a.cy - b.cy) < eps && Math.abs(a.scale / b.scale - 1) < eps;
}
