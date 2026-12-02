// Cleveland Museum of Art open-access API.
// https://openaccess-api.clevelandart.org/

import { getJson, LicenceError, sentenceCase, slug, splitMaker, type MuseumAdapter, type MuseumWork } from './types';

interface CmaImage {
  url: string;
  width: string;
  height: string;
  filesize: string;
  filename: string;
}

interface CmaArtwork {
  accession_number: string;
  share_license_status: string;
  title: string;
  creation_date: string;
  technique: string;
  measurements: string;
  dimensions?: { unframed?: { height: number; width: number } };
  creditline: string;
  url: string;
  creators: { description: string; role: string }[];
  images?: { web?: CmaImage; print?: CmaImage; full?: CmaImage };
}

const API = 'https://openaccess-api.clevelandart.org/api/artworks/';

export const cleveland: MuseumAdapter = {
  key: 'cma',
  name: 'The Cleveland Museum of Art',

  async fetchWork(accession: string): Promise<MuseumWork> {
    const apiUrl = `${API}?accession_number=${encodeURIComponent(accession)}`;
    const body = await getJson<{ data: CmaArtwork[] }>(apiUrl);
    const work = body.data.find((w) => w.accession_number === accession);
    if (!work) throw new Error(`Cleveland has no artwork with accession number ${accession}`);

    if (work.share_license_status !== 'CC0') {
      throw new LicenceError(
        `Cleveland ${accession} "${work.title}" has share_license_status "${work.share_license_status}", not CC0. Not fetched.`,
      );
    }

    const image = work.images?.full ?? work.images?.print;
    if (!image) throw new Error(`Cleveland ${accession} has no downloadable image`);

    const maker = work.creators.find((c) => c.role === 'artist') ?? work.creators[0];
    if (!maker) throw new Error(`Cleveland ${accession} lists no maker`);

    const size = work.dimensions?.unframed;
    if (!size) throw new Error(`Cleveland ${accession} has no unframed dimensions`);
    const sizeText = work.measurements.match(/Unframed:\s*([^;(]+?)\s*(?:\(|;|$)/)?.[1] ?? `${size.height * 100} x ${size.width * 100} cm`;

    return {
      id: `cma-${slug(accession)}`,
      title: work.title,
      ...splitMaker(maker.description),
      date: work.creation_date,
      medium: sentenceCase(work.technique),
      dimensions: {
        heightCm: Math.round(size.height * 1000) / 10,
        widthCm: Math.round(size.width * 1000) / 10,
        text: sizeText.replace(/\s*x\s*/g, ' × '),
      },
      museum: cleveland.name,
      accessionNumber: work.accession_number,
      creditLine: work.creditline,
      museumPageUrl: work.url.replace(/^https:\/\/clevelandart\.org/, 'https://www.clevelandart.org'),
      licence: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
      licenceEvidence: [{ url: apiUrl, field: 'share_license_status', value: work.share_license_status }],
      sourceImageUrl: image.url,
      sourceFileName: image.filename,
    };
  },
};
