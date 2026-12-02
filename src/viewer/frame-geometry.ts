// A picture frame as geometry: a moulding profile swept round a rectangle
// with mitred corners. No WebGL; returns plain arrays.

export interface ProfilePoint {
  /** Distance outward from the picture's edge, in moulding widths. Negative overlaps the picture. */
  u: number;
  /** Height above the picture's surface, in moulding widths. */
  z: number;
  /** 1 on parts that stand proud and get handled, 0 in hollows. */
  high: number;
}

export interface Profile {
  /** Runs of points. Shading is smooth within a run and creased between runs. */
  runs: ProfilePoint[][];
  /** Height of the sight edge, in moulding widths. */
  lip: number;
  /** How far the frame overlaps the picture, in moulding widths. */
  rabbet: number;
  /** Where the carved bands sit, as distance along the profile. */
  bead: [number, number];
  torus: [number, number];
}

export interface FrameGeometry {
  positions: Float32Array;
  normals: Float32Array;
  /** x: distance along the side from its middle; y: distance along the profile. Both in moulding widths. */
  uvs: Float32Array;
  high: Float32Array;
  indices: Uint16Array;
}

function arc(n: number, f: (t: number) => ProfilePoint): ProfilePoint[] {
  return Array.from({ length: n + 1 }, (_, i) => f(i / n));
}

const runLength = (run: ProfilePoint[]) =>
  run.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.u - run[i].u, p.z - run[i].z), 0);

/**
 * An Italian Baroque moulding of the kind called a Salvator Rosa: a beaded
 * sight edge, a deep cove, a top rail, and a slope falling away to the wall.
 */
export function baroqueProfile(): Profile {
  const rabbet = 0.07;
  const half = Math.PI / 2;
  const runs: ProfilePoint[][] = [
    // Inner face rising from the picture.
    [
      { u: -rabbet, z: 0.015, high: 0.2 },
      { u: -rabbet, z: 0.11, high: 0.5 },
    ],
    // Sight bead: a half round.
    arc(10, (t) => ({ u: -rabbet * Math.cos(t * Math.PI), z: 0.11 + rabbet * Math.sin(t * Math.PI), high: 0.35 + 0.65 * Math.sin(t * Math.PI) })),
    [
      { u: 0.07, z: 0.11, high: 0.2 },
      { u: 0.1, z: 0.11, high: 0.15 },
    ],
    // Cove: flat at the bottom, sweeping up to vertical.
    arc(12, (t) => ({ u: 0.1 + 0.4 * Math.sin(t * half), z: 0.11 + 0.29 * (1 - Math.cos(t * half)), high: 0.05 + 0.45 * t * t })),
    [
      { u: 0.5, z: 0.4, high: 0.6 },
      { u: 0.54, z: 0.4, high: 0.6 },
    ],
    // Top rail: a half round, the highest part of the frame.
    arc(12, (t) => ({ u: 0.68 - 0.14 * Math.cos(t * Math.PI), z: 0.4 + 0.14 * Math.sin(t * Math.PI), high: 0.45 + 0.55 * Math.sin(t * Math.PI) })),
    [
      { u: 0.82, z: 0.4, high: 0.4 },
      { u: 0.85, z: 0.4, high: 0.4 },
    ],
    // Back slope: a quarter round falling to the outer edge.
    arc(8, (t) => ({ u: 0.85 + 0.15 * Math.sin(t * half), z: 0.16 + 0.24 * Math.cos(t * half), high: 0.55 - 0.3 * t })),
    // Outer side, down to the wall.
    [
      { u: 1, z: 0.16, high: 0.3 },
      { u: 1, z: -0.08, high: 0.1 },
    ],
  ];
  const starts: number[] = [];
  let s = 0;
  for (const run of runs) {
    starts.push(s);
    s += runLength(run);
  }
  return {
    runs,
    lip: 0.18,
    rabbet,
    bead: [starts[1], starts[2]],
    torus: [starts[5], starts[6]],
  };
}

/** Total distance along the profile, in moulding widths. */
export function profileLength(profile: Profile): number {
  return profile.runs.reduce((sum, run) => sum + runLength(run), 0);
}

// Outward and along directions for the top, right, bottom and left sides.
// Along x outward always points toward the viewer.
const SIDES = [
  { o: [0, 1], a: [1, 0] },
  { o: [1, 0], a: [0, -1] },
  { o: [0, -1], a: [-1, 0] },
  { o: [-1, 0], a: [0, 1] },
] as const;

/**
 * `halfW` and `halfH` are half the picture's size and `width` is the
 * moulding's width, all in world units. The picture's surface is z = 0.
 */
export function buildFrame(halfW: number, halfH: number, width: number, profile: Profile): FrameGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const high: number[] = [];
  const indices: number[] = [];

  let s0 = 0;
  for (const run of profile.runs) {
    // Smooth normals within the run, in the profile's own (u, z) plane.
    const segNormals = run.slice(1).map((p, i) => {
      const du = p.u - run[i].u;
      const dz = p.z - run[i].z;
      const len = Math.hypot(du, dz) || 1;
      return [-dz / len, du / len] as const;
    });
    const pointNormal = (i: number) => {
      const a = segNormals[Math.max(0, i - 1)];
      const b = segNormals[Math.min(segNormals.length - 1, i)];
      const len = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [(a[0] + b[0]) / len, (a[1] + b[1]) / len] as const;
    };

    let s = s0;
    for (let i = 0; i < run.length - 1; i++) {
      const p0 = run[i];
      const p1 = run[i + 1];
      const s1 = s + Math.hypot(p1.u - p0.u, p1.z - p0.z);
      const n0 = pointNormal(i);
      const n1 = pointNormal(i + 1);

      for (const side of SIDES) {
        const halfO = side.o[0] !== 0 ? halfW : halfH;
        const halfA = side.a[0] !== 0 ? halfW : halfH;
        const base = positions.length / 3;
        // Inner edge at both ends, then outer edge at both ends. The mitre
        // falls out of each ring being longer by its own distance outward.
        for (const [p, n, dist] of [[p0, n0, s], [p1, n1, s1]] as const) {
          const out = halfO + p.u * width;
          const reach = halfA + p.u * width;
          for (const end of [-1, 1]) {
            positions.push(side.o[0] * out + side.a[0] * reach * end, side.o[1] * out + side.a[1] * reach * end, p.z * width);
            normals.push(side.o[0] * n[0], side.o[1] * n[0], n[1]);
            uvs.push((reach * end) / width, dist);
            high.push(p.high);
          }
        }
        // base+0: inner start, +1: inner end, +2: outer start, +3: outer end.
        indices.push(base, base + 1, base + 3, base, base + 3, base + 2);
      }
      s = s1;
    }
    s0 = s;
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    high: new Float32Array(high),
    indices: new Uint16Array(indices),
  };
}

/** A sensible moulding width for a picture, in centimetres. Larger pictures carry wider frames. */
export function mouldingWidthCm(heightCm: number, widthCm: number): number {
  return Math.min(16, Math.max(8, 6 + 0.045 * Math.max(heightCm, widthCm)));
}
