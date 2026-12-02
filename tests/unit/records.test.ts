// Every painting in the repository must carry a complete licence record and
// every tile its pyramid promises. This is the gate that keeps an uncleared
// or half-packaged painting from shipping.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tilePath, type Pyramid } from '../../src/data/pyramid';
import type { Surface } from '../../src/data/surface';
import { validateRecord, type PaintingIndex, type PaintingRecord } from '../../src/data/record';

const dir = path.resolve(import.meta.dirname, '../../public/assets/paintings');
const read = <T>(file: string) => JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as T;
const index = read<PaintingIndex>('index.json');
const folders = readdirSync(dir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe('painting library', () => {
  it('has at least one painting', () => {
    expect(index.paintings.length).toBeGreaterThan(0);
  });

  it('lists exactly the folders that exist', () => {
    expect([...index.paintings].sort()).toEqual([...folders].sort());
  });

  describe.each(index.paintings)('%s', (id) => {
    const record = read<PaintingRecord>(`${id}/record.json`);
    const pyramid = read<Pyramid>(`${id}/pyramid.json`);

    it('has a complete licence record', () => {
      expect(validateRecord(record)).toEqual([]);
      expect(record.id).toBe(id);
    });

    it('has every tile', () => {
      const missing: string[] = [];
      for (const l of pyramid.levels) {
        for (let y = 0; y < l.rows; y++) {
          for (let x = 0; x < l.cols; x++) {
            const file = tilePath(pyramid, { level: l.level, x, y });
            if (!existsSync(path.join(dir, id, file))) missing.push(file);
          }
        }
      }
      expect(missing).toEqual([]);
    });

    it('has its surface maps', () => {
      const surface = read<Surface>(`${id}/surface.json`);
      expect(['canvas', 'panel']).toContain(surface.support);
      expect(existsSync(path.join(dir, id, surface.relief.file))).toBe(true);
      expect(surface.relief.width / surface.relief.height).toBeCloseTo(pyramid.width / pyramid.height, 2);
      expect(surface.threadsPerCm > 0).toBe(surface.support === 'canvas');
    });

    it('keeps the proportions of the source image', () => {
      const source = record.sourceImage.width / record.sourceImage.height;
      expect(pyramid.width / pyramid.height).toBeCloseTo(source, 3);
    });
  });
});

describe('validateRecord', () => {
  const good = read<PaintingRecord>(`${index.paintings[0]}/record.json`);

  it('refuses a licence that is not open for commercial use', () => {
    const bad = { ...good, licence: { name: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' } };
    expect(validateRecord(bad).join(' ')).toMatch(/commercial/);
  });

  it('refuses a record with no evidence', () => {
    expect(validateRecord({ ...good, licenceEvidence: [] })).toContain('licenceEvidence is missing');
  });

  it('refuses a record with no date checked', () => {
    expect(validateRecord({ ...good, dateChecked: '' }).join(' ')).toMatch(/dateChecked/);
  });
});
