// The machine-readable record kept for every painting (PLAN.md section 3).
// Written by the asset pipeline, read by the app, checked by a unit test.

export interface LicenceEvidence {
  /** Where the statement was read. */
  url: string;
  /** Which field or element carried it. */
  field: string;
  /** What it said, verbatim. */
  value: string;
}

export interface OtherView {
  label: string;
  url: string;
  width: number;
  height: number;
  licenceUrl: string;
}

export interface PaintingRecord {
  schema: 1;
  id: string;
  title: string;
  artist: string;
  /** For example "Italian, 1571–1610". */
  artistDates: string;
  date: string;
  medium: string;
  dimensions: { heightCm: number; widthCm: number; text: string };
  museum: string;
  accessionNumber: string;
  creditLine: string;
  museumPageUrl: string;
  licence: { name: string; url: string };
  licenceEvidence: LicenceEvidence[];
  /** ISO date the licence was last checked on the museum's own service. */
  dateChecked: string;
  sourceImage: { url: string; width: number; height: number; bytes: number; sha256: string };
  /** Other cleared photographs the museum publishes of this object. Not downloaded. */
  otherViews?: OtherView[];
}

export interface PaintingIndex {
  schema: 1;
  paintings: string[];
}

/** Licences that allow commercial reuse without conditions. */
export const OPEN_LICENCE_URLS = [
  'https://creativecommons.org/publicdomain/zero/1.0/',
  'https://creativecommons.org/publicdomain/mark/1.0/',
];

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isHttps = (v: unknown): v is string => isText(v) && /^https:\/\/\S+$/.test(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Returns a list of problems. Empty means the record is complete. */
export function validateRecord(input: unknown): string[] {
  const problems: string[] = [];
  const r = input as Partial<PaintingRecord> | null;
  if (!r || typeof r !== 'object') return ['record is not an object'];

  if (r.schema !== 1) problems.push('schema must be 1');
  if (!isText(r.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.id)) problems.push('id must be lower-case words joined by hyphens');
  for (const key of ['title', 'artist', 'artistDates', 'date', 'medium', 'museum', 'accessionNumber', 'creditLine'] as const) {
    if (!isText(r[key])) problems.push(`${key} is missing`);
  }
  if (!isHttps(r.museumPageUrl)) problems.push('museumPageUrl must be an https URL');

  const d = r.dimensions;
  if (!d || !isCount(d.heightCm) || !isCount(d.widthCm) || !isText(d.text)) problems.push('dimensions are incomplete');

  const l = r.licence;
  if (!l || !isText(l.name) || !isHttps(l.url)) problems.push('licence is incomplete');
  else if (!OPEN_LICENCE_URLS.includes(l.url)) problems.push(`licence ${l.url} is not on the list that allows commercial use`);

  if (!Array.isArray(r.licenceEvidence) || r.licenceEvidence.length === 0) {
    problems.push('licenceEvidence is missing');
  } else {
    r.licenceEvidence.forEach((e, i) => {
      if (!e || !isHttps(e.url) || !isText(e.field) || !isText(e.value)) problems.push(`licenceEvidence[${i}] is incomplete`);
    });
  }

  if (!isText(r.dateChecked) || !/^\d{4}-\d{2}-\d{2}$/.test(r.dateChecked)) problems.push('dateChecked must be YYYY-MM-DD');

  const s = r.sourceImage;
  if (!s || !isHttps(s.url) || !isCount(s.width) || !isCount(s.height) || !isCount(s.bytes) || !isText(s.sha256) || !/^[a-f0-9]{64}$/.test(s.sha256)) {
    problems.push('sourceImage is incomplete');
  }

  if (r.otherViews !== undefined) {
    if (!Array.isArray(r.otherViews)) problems.push('otherViews must be a list');
    else {
      r.otherViews.forEach((v, i) => {
        if (!v || !isText(v.label) || !isHttps(v.url) || !isCount(v.width) || !isCount(v.height) || !isHttps(v.licenceUrl)) {
          problems.push(`otherViews[${i}] is incomplete`);
        }
      });
    }
  }
  return problems;
}
