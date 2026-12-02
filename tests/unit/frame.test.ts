import { describe, expect, it } from 'vitest';
import { baroqueProfile, buildFrame, mouldingWidthCm, profileLength } from '../../src/viewer/frame-geometry';

const halfW = 0.377;
const halfH = 0.5;
const width = 0.075;
const profile = baroqueProfile();
const frame = buildFrame(halfW, halfH, width, profile);
const count = frame.positions.length / 3;

describe('buildFrame', () => {
  it('builds four mitred sides for every step of the profile', () => {
    const segments = profile.runs.reduce((n, run) => n + run.length - 1, 0);
    expect(count).toBe(segments * 4 * 4);
    expect(frame.indices.length).toBe(segments * 4 * 6);
    expect(Math.max(...frame.indices)).toBe(count - 1);
  });

  it('overlaps the picture edge by the rabbet and reaches one moulding width out', () => {
    let maxX = 0;
    let minInner = Infinity;
    for (let i = 0; i < count; i++) {
      const x = Math.abs(frame.positions[i * 3]);
      const y = Math.abs(frame.positions[i * 3 + 1]);
      maxX = Math.max(maxX, x);
      // How far inside the picture's edge any vertex reaches.
      minInner = Math.min(minInner, Math.max(x - halfW, y - halfH));
    }
    expect(maxX).toBeCloseTo(halfW + width, 6);
    expect(minInner).toBeCloseTo(-profile.rabbet * width, 6);
  });

  it('has unit normals and faces wound to match them', () => {
    const p = (i: number) => [frame.positions[i * 3], frame.positions[i * 3 + 1], frame.positions[i * 3 + 2]];
    for (let i = 0; i < count; i++) {
      expect(Math.hypot(frame.normals[i * 3], frame.normals[i * 3 + 1], frame.normals[i * 3 + 2])).toBeCloseTo(1, 5);
    }
    for (let t = 0; t < frame.indices.length; t += 3) {
      const [a, b, c] = [frame.indices[t], frame.indices[t + 1], frame.indices[t + 2]];
      const [pa, pb, pc] = [p(a), p(b), p(c)];
      const u = pb.map((v, k) => v - pa[k]);
      const w = pc.map((v, k) => v - pa[k]);
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const dot = face[0] * frame.normals[a * 3] + face[1] * frame.normals[a * 3 + 1] + face[2] * frame.normals[a * 3 + 2];
      expect(dot).toBeGreaterThan(0);
    }
  });

  it('puts the carved bands inside the profile, in order', () => {
    const length = profileLength(profile);
    expect(profile.bead[0]).toBeLessThan(profile.bead[1]);
    expect(profile.bead[1]).toBeLessThan(profile.torus[0]);
    expect(profile.torus[1]).toBeLessThan(length);
    expect(Math.max(...frame.uvs.filter((_, i) => i % 2 === 1))).toBeCloseTo(length, 5);
  });
});

describe('mouldingWidthCm', () => {
  it('gives bigger pictures wider frames, within sensible bounds', () => {
    expect(mouldingWidthCm(20, 15)).toBe(8);
    expect(mouldingWidthCm(65.7, 51.8)).toBeCloseTo(8.96, 2);
    expect(mouldingWidthCm(202.5, 152.7)).toBeCloseTo(15.11, 2);
    expect(mouldingWidthCm(400, 300)).toBe(16);
  });
});
