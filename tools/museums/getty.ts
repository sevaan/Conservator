// J. Paul Getty Museum: linked open data plus IIIF.
// The object record's own licence statement covers metadata only, so image
// rights are read from the IIIF manifest canvas for the image we download.

import type { OtherView } from '../../src/data/record';
import { getJson, LicenceError, slug, splitMaker, USER_AGENT, type MuseumAdapter, type MuseumWork } from './types';

const SPARQL = 'https://data.getty.edu/museum/collection/sparql';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

interface Labelled {
  id?: string;
  _label?: string;
  content?: string;
  classified_as?: Labelled[];
}

interface GettyObject {
  id: string;
  identified_by: Labelled[];
  referred_to_by: Labelled[];
  produced_by?: {
    referred_to_by?: Labelled[];
    timespan?: { identified_by?: Labelled[] };
  };
  subject_of?: Labelled[];
}

type Lang = { en?: string[] };

interface Canvas {
  label?: Lang;
  width: number;
  height: number;
  rights?: string;
  metadata?: { label: Lang; value: Lang }[];
  items: { items: { body: { id: string; service?: { id: string }[] } }[] }[];
}

interface Manifest {
  id: string;
  rights?: string;
  requiredStatement?: { value: Lang };
  homepage?: { id: string }[];
  items: Canvas[];
}

const hasClass = (item: Labelled, label: string) => (item.classified_as ?? []).some((c) => c._label === label);
const normaliseRights = (url: string | undefined) => (url ?? '').replace(/^http:/, 'https:');
const stripTags = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&rsquo;/g, '’')
    .replace(/&copy;/g, '©')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

async function resolveAccession(accession: string): Promise<string> {
  if (!/^[A-Za-z0-9.\-]+$/.test(accession)) throw new Error(`"${accession}" does not look like a Getty accession number`);
  const query = `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>
SELECT ?o WHERE { ?o crm:P1_is_identified_by ?i . ?i crm:P190_has_symbolic_content "${accession}" } LIMIT 2`;
  const res = await fetch(`${SPARQL}?query=${encodeURIComponent(query)}`, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
  });
  if (!res.ok) throw new Error(`${res.status} from Getty SPARQL`);
  const body = (await res.json()) as { results: { bindings: { o: { value: string } }[] } };
  const hits = body.results.bindings.map((b) => b.o.value);
  if (hits.length !== 1) throw new Error(`Getty accession ${accession} matched ${hits.length} objects, expected 1`);
  return hits[0];
}

function canvasIsOpen(c: Canvas): boolean {
  const quality = c.metadata?.find((m) => m.label.en?.[0] === 'Open Content Quality')?.value.en?.[0];
  return normaliseRights(c.rights) === CC0 && quality === 'Yes';
}

const iiifFull = (c: Canvas) => {
  const service = c.items[0]?.items[0]?.body.service?.[0]?.id;
  if (!service) throw new Error('Getty canvas has no IIIF image service');
  return `${service}/full/max/0/default.jpg`;
};

export const getty: MuseumAdapter = {
  key: 'getty',
  name: 'The J. Paul Getty Museum',

  async fetchWork(accession: string): Promise<MuseumWork> {
    const objectUrl = await resolveAccession(accession);
    const obj = await getJson<GettyObject>(objectUrl, 'application/ld+json');

    const title = obj.identified_by.find((i) => hasClass(i, 'Primary Title'))?.content;
    const number = obj.identified_by.find((i) => hasClass(i, 'Accession Number'))?.content;
    if (!title || number !== accession) throw new Error(`Getty record ${objectUrl} does not match accession ${accession}`);

    const manifestId = (obj.subject_of ?? [])
      .filter((s) => hasClass(s, 'IIIF Manifest'))
      .map((s) => JSON.stringify(s).match(/https:\/\/media\.getty\.edu\/iiif\/manifest\/3\/[a-f0-9-]+/)?.[0])
      .find(Boolean);
    if (!manifestId) throw new Error(`Getty ${accession} has no IIIF manifest`);
    const manifest = await getJson<Manifest>(manifestId);

    const front = manifest.items.find((c) => c.label?.en?.[0] === 'Front') ?? manifest.items[0];
    if (!front) throw new Error(`Getty ${accession} manifest has no images`);
    if (!canvasIsOpen(front)) {
      throw new LicenceError(
        `Getty ${accession} "${title}": the main image is marked "${front.rights ?? 'no rights statement'}" and is not Open Content. Not fetched.`,
      );
    }

    const text = (label: string) => obj.referred_to_by.find((r) => hasClass(r, label))?.content;
    const medium = text('Materials Description');
    const creditLine = text('Credit Line');
    const sizeLine = obj.referred_to_by.find((r) => hasClass(r, 'Dimensions Description') && /^Unframed/.test(r.content ?? ''))?.content;
    const size = sizeLine?.match(/([\d.]+)\s*×\s*([\d.]+)\s*cm/);
    const makerLine = obj.produced_by?.referred_to_by?.find((r) => hasClass(r, 'Producer Description'))?.content;
    const date = obj.produced_by?.timespan?.identified_by?.[0]?.content;
    const homepage = manifest.homepage?.[0]?.id;
    if (!medium || !creditLine || !size || !makerLine || !date || !homepage) {
      throw new Error(`Getty ${accession} is missing label facts (medium, credit, size, maker, date or page)`);
    }

    const otherViews: OtherView[] = manifest.items
      .filter((c) => c !== front && canvasIsOpen(c))
      .map((c) => ({
        label: c.label?.en?.[0] ?? 'Untitled view',
        url: iiifFull(c),
        width: c.width,
        height: c.height,
        licenceUrl: CC0,
      }));

    const statement = manifest.requiredStatement?.value.en?.[0];
    return {
      id: `getty-${slug(accession)}`,
      title,
      ...splitMaker(makerLine),
      date,
      medium,
      dimensions: {
        heightCm: Number(size[1]),
        widthCm: Number(size[2]),
        text: `${size[1]} × ${size[2]} cm`,
      },
      museum: getty.name,
      accessionNumber: accession,
      creditLine,
      museumPageUrl: homepage,
      licence: { name: 'CC0 1.0', url: CC0 },
      licenceEvidence: [
        { url: manifestId, field: 'items[label="Front"].rights', value: front.rights ?? '' },
        { url: manifestId, field: 'items[label="Front"].metadata["Open Content Quality"]', value: 'Yes' },
        ...(statement ? [{ url: manifestId, field: 'requiredStatement', value: stripTags(statement) }] : []),
      ],
      sourceImageUrl: iiifFull(front),
      sourceFileName: `${slug(accession)}-front.jpg`,
      ...(otherViews.length ? { otherViews } : {}),
    };
  },
};
