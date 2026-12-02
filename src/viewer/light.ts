// Where the lamp is and how bright things are. No WebGL.
//
// Studio space is the same as world space with the painting at rest:
// origin at the picture's centre, 1 unit per picture height, z toward the
// viewer.

export type Vec3 = [number, number, number];

export interface LightRig {
  lampPos: Vec3;
  /** Lamp colour times its gain. */
  lampColor: Vec3;
  /** Fill light from the room. */
  ambient: Vec3;
  /** Squared distance from lamp to picture centre, for falloff. */
  lampRef2: number;
  /** 1 is inverse-square falloff; lower is gentler. */
  falloff: number;
  /** 0 in normal light, 1 in raking light. */
  raking: number;
}

export const LAMP_HEIGHT = 1.35;
export const RAKING_HEIGHT = 0.07;
export const DEFAULT_LAMP = { x: -0.7, y: 0.88 };

const FILL = 0.42;
const RAKING_FILL = 0.1;
const MAX_GAIN = 14;
// The room's fill is slightly cool and the lamp slightly warm; together
// they come to white, so a flat patch at the centre keeps its colour.
const FILL_TINT: Vec3 = [0.95, 1.0, 1.07];

/**
 * Raking light only makes sense from outside the picture, so the lamp is
 * pushed out past the nearest edge along the direction it was dragged.
 */
export function rakingPosition(x: number, y: number, halfW: number, halfH: number): { x: number; y: number } {
  let len = Math.hypot(x, y);
  if (len < 1e-4) {
    x = -1;
    y = 0;
    len = 1;
  }
  const dx = x / len;
  const dy = y / len;
  // Distance from the centre to the picture's edge along (dx, dy).
  const edge = Math.min(halfW / Math.max(Math.abs(dx), 1e-6), halfH / Math.max(Math.abs(dy), 1e-6));
  const r = Math.max(len, edge + 0.22);
  return { x: dx * r, y: dy * r };
}

export function lightRig(lamp: { x: number; y: number }, raking: boolean, halfW: number, halfH: number): LightRig {
  const at = raking ? rakingPosition(lamp.x, lamp.y, halfW, halfH) : lamp;
  const z = raking ? RAKING_HEIGHT : LAMP_HEIGHT;
  const lampRef2 = at.x * at.x + at.y * at.y + z * z;
  const facing = z / Math.sqrt(lampRef2);
  const fill = raking ? RAKING_FILL : FILL;
  const gain = Math.min(MAX_GAIN, 1 / facing);
  const ambient = FILL_TINT.map((t) => t * fill) as Vec3;
  // Whatever the fill does not supply at the centre, the lamp does.
  const lampColor = ambient.map((a) => (1 - a) * gain) as Vec3;
  return { lampPos: [at.x, at.y, z], lampColor, ambient, lampRef2, falloff: raking ? 0.5 : 1, raking: raking ? 1 : 0 };
}

/** Light reaching a flat, untilted patch at the picture's centre. 1 means unchanged. */
export function centreExposure(rig: LightRig): Vec3 {
  const d = Math.sqrt(rig.lampRef2);
  const facing = rig.lampPos[2] / d;
  return rig.ambient.map((a, i) => a + rig.lampColor[i] * facing) as Vec3;
}
