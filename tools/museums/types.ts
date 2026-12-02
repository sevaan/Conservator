import type { PaintingRecord } from '../../src/data/record';

/** What an adapter returns: the record minus the facts only known after download. */
export type MuseumWork = Omit<PaintingRecord, 'schema' | 'dateChecked' | 'sourceImage'> & {
  sourceImageUrl: string;
  /** File name to cache the source image under. */
  sourceFileName: string;
};

export interface MuseumAdapter {
  /** Short key used on the command line and as the id prefix. */
  key: string;
  name: string;
  /**
   * Reads the museum's public service for one object. Must throw
   * LicenceError unless the work is marked open for commercial use.
   */
  fetchWork(objectId: string): Promise<MuseumWork>;
}

/** Thrown when a work is not clearly open for commercial reuse. The pipeline stops. */
export class LicenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LicenceError';
  }
}

export const USER_AGENT = 'conservator-asset-pipeline/0.1';

export async function getJson<T>(url: string, accept = 'application/json'): Promise<T> {
  const res = await fetch(url, { headers: { Accept: accept, 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url}`);
  return (await res.json()) as T;
}

/** "1976.2" -> "1976-2", "78.PB.246" -> "78-pb-246". */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "Caravaggio (Italian, 1571–1610)" -> ["Caravaggio", "Italian, 1571–1610"]. */
export function splitMaker(description: string): { artist: string; artistDates: string } {
  const m = description.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (!m) return { artist: description.trim(), artistDates: '' };
  return { artist: m[1].trim(), artistDates: m[2].replace(/\s+-\s+/g, '–').trim() };
}

export function sentenceCase(text: string): string {
  const t = text.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
