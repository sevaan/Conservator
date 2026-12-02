// Reads paintings from the repository's own assets. Never from a museum server.

import type { Pyramid } from './pyramid';
import type { Surface } from './surface';
import { validateRecord, type PaintingIndex, type PaintingRecord } from './record';

export interface Painting {
  record: PaintingRecord;
  pyramid: Pyramid;
  surface: Surface;
  /** Folder URL ending in a slash. */
  baseUrl: string;
}

const ROOT = new URL('assets/paintings/', document.baseURI).href;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} loading ${url}`);
  return (await res.json()) as T;
}

export async function loadIndex(): Promise<string[]> {
  const index = await getJson<PaintingIndex>(`${ROOT}index.json`);
  return index.paintings;
}

export async function loadPainting(id: string): Promise<Painting> {
  const baseUrl = `${ROOT}${encodeURIComponent(id)}/`;
  const [record, pyramid, surface] = await Promise.all([
    getJson<PaintingRecord>(`${baseUrl}record.json`),
    getJson<Pyramid>(`${baseUrl}pyramid.json`),
    getJson<Surface>(`${baseUrl}surface.json`),
  ]);
  const problems = validateRecord(record);
  if (problems.length) throw new Error(`Record for ${id} is incomplete: ${problems.join('; ')}`);
  return { record, pyramid, surface, baseUrl };
}
