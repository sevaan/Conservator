// Asset pipeline: museum object -> licence record + tile pyramid in the repository.
//
//   npm run fetch-painting -- <museum> <object id> [--max-edge 8192] [--tile 512] [--surface-only]
//
// --surface-only rederives the relief map for a painting already packaged,
// without recutting its tiles.
//
//   npm run fetch-painting -- cma 1976.2
//   npm run fetch-painting -- getty 78.PB.246
//
// It stops without writing anything if the museum does not mark the work as
// open for commercial use. The museum's original file is cached in
// tools/.cache/ and is never committed.

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { buildPyramid, tileCount, tilePath, tilePixels, type Pyramid } from '../src/data/pyramid';
import { validateRecord, type PaintingIndex, type PaintingRecord } from '../src/data/record';
import { cleveland } from './museums/cleveland';
import { getty } from './museums/getty';
import { deriveSurface } from './lib/surface';
import { LicenceError, USER_AGENT, type MuseumAdapter } from './museums/types';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'tools', '.cache');
const OUT = path.join(ROOT, 'public', 'assets', 'paintings');
const JPEG_QUALITY = 86;

const ADAPTERS: Record<string, MuseumAdapter> = { cma: cleveland, getty };

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--surface-only') flags['surface-only'] = 'yes';
    else if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[++i] ?? '';
    else positional.push(argv[i]);
  }
  const [museum, objectId] = positional;
  if (!museum || !objectId || !ADAPTERS[museum]) {
    console.error(`Usage: npm run fetch-painting -- <${Object.keys(ADAPTERS).join('|')}> <object id> [--max-edge 8192] [--tile 512]`);
    process.exit(2);
  }
  return {
    adapter: ADAPTERS[museum],
    objectId,
    maxEdge: Number(flags['max-edge'] ?? 8192),
    tileSize: Number(flags['tile'] ?? 512),
    surfaceOnly: flags['surface-only'] === 'yes',
  };
}

async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) {
    console.log(`  using cached ${path.relative(ROOT, file)}`);
    return;
  }
  await mkdir(path.dirname(file), { recursive: true });
  console.log(`  downloading ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok || !res.body) throw new Error(`${res.status} ${res.statusText} from ${url}`);
  const part = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(part));
  await rename(part, file);
}

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Today's date where the pipeline is run, as YYYY-MM-DD. */
function localDate(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Cuts every level of the pyramid from one decoded copy of the source. */
async function cutPyramid(source: string, pyramid: Pyramid, dir: string): Promise<void> {
  const top = pyramid.levels[pyramid.levels.length - 1];
  // Decode once at the top level's size, converted to 8-bit sRGB.
  let current = await sharp(source, { limitInputPixels: false })
    .rotate()
    .resize(top.width, top.height, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (current.info.channels !== 3) throw new Error(`Expected RGB, got ${current.info.channels} channels`);

  let written = 0;
  const total = tileCount(pyramid);
  for (let i = pyramid.levels.length - 1; i >= 0; i--) {
    const level = pyramid.levels[i];
    const raw = { raw: { width: current.info.width, height: current.info.height, channels: 3 as const } };
    if (current.info.width !== level.width || current.info.height !== level.height) {
      throw new Error(`Level ${i} came out ${current.info.width} x ${current.info.height}, expected ${level.width} x ${level.height}`);
    }
    await mkdir(path.join(dir, 'tiles', String(level.level)), { recursive: true });
    for (let y = 0; y < level.rows; y++) {
      await Promise.all(
        Array.from({ length: level.cols }, (_, x) => {
          const t = { level: level.level, x, y };
          const p = tilePixels(pyramid, t);
          return sharp(current.data, raw)
            .extract({ left: p.x, top: p.y, width: p.w, height: p.h })
            .jpeg({ quality: JPEG_QUALITY, chromaSubsampling: '4:4:4', mozjpeg: true })
            .toFile(path.join(dir, tilePath(pyramid, t)));
        }),
      );
      written += level.cols;
    }
    process.stdout.write(`\r  tiles ${written}/${total}`);
    if (i > 0) {
      const next = pyramid.levels[i - 1];
      current = await sharp(current.data, raw)
        .resize(next.width, next.height, { fit: 'fill', kernel: 'lanczos3' })
        .raw()
        .toBuffer({ resolveWithObject: true });
    }
  }
  process.stdout.write('\n');
}

async function updateIndex(id: string): Promise<void> {
  const file = path.join(OUT, 'index.json');
  const index: PaintingIndex = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : { schema: 1, paintings: [] };
  if (!index.paintings.includes(id)) index.paintings.push(id);
  await writeFile(file, JSON.stringify(index, null, 2) + '\n');
}

async function main() {
  const { adapter, objectId, maxEdge, tileSize, surfaceOnly } = parseArgs(process.argv.slice(2));

  console.log(`1. Licence check: ${adapter.name}, ${objectId}`);
  const { sourceImageUrl, sourceFileName, ...facts } = await adapter.fetchWork(objectId);
  console.log(`  "${facts.title}", ${facts.artist}: ${facts.licence.name}`);

  console.log('2. Source image');
  const source = path.join(CACHE, `${adapter.key}-${objectId}`, sourceFileName);
  await download(sourceImageUrl, source);
  const meta = await sharp(source, { limitInputPixels: false }).metadata();
  if (!meta.width || !meta.height) throw new Error(`Could not read ${source}`);
  const record: PaintingRecord = {
    schema: 1,
    ...facts,
    dateChecked: localDate(),
    sourceImage: {
      url: sourceImageUrl,
      width: meta.width,
      height: meta.height,
      bytes: (await stat(source)).size,
      sha256: await sha256(source),
    },
  };
  const problems = validateRecord(record);
  if (problems.length) throw new Error(`Record for ${record.id} is incomplete:\n  ${problems.join('\n  ')}`);
  console.log(`  ${meta.width} x ${meta.height}, ${(record.sourceImage.bytes / 1e6).toFixed(1)} MB`);

  const dir = path.join(OUT, record.id);
  const building = surfaceOnly ? dir : `${dir}.building`;
  if (surfaceOnly) {
    if (!existsSync(path.join(dir, 'pyramid.json'))) throw new Error(`${record.id} is not packaged yet; run without --surface-only first`);
    console.log('3. Tile pyramid: kept');
  } else {
    console.log('3. Tile pyramid');
    const scale = Math.min(1, maxEdge / Math.max(meta.width, meta.height));
    const pyramid = buildPyramid(Math.round(meta.width * scale), Math.round(meta.height * scale), tileSize);
    await rm(building, { recursive: true, force: true });
    await mkdir(building, { recursive: true });
    console.log(`  ${pyramid.width} x ${pyramid.height}, ${pyramid.levels.length} levels`);
    await cutPyramid(source, pyramid, building);
    await sharp(source, { limitInputPixels: false })
      .rotate()
      .resize(640, 640, { fit: 'inside' })
      .toColourspace('srgb')
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(building, 'thumb.jpg'));
    await writeFile(path.join(building, 'pyramid.json'), JSON.stringify(pyramid, null, 2) + '\n');
  }

  console.log('4. Surface maps');
  const surface = await deriveSurface(source, path.join(building, 'relief.jpg'), record.id, record.medium);
  await writeFile(path.join(building, 'surface.json'), JSON.stringify(surface, null, 2) + '\n');
  console.log(`  ${surface.support}, relief ${surface.relief.width} x ${surface.relief.height}`);

  console.log('5. Package');
  await writeFile(path.join(building, 'record.json'), JSON.stringify(record, null, 2) + '\n');
  if (!surfaceOnly) {
    await rm(dir, { recursive: true, force: true });
    await rename(building, dir);
  }
  await updateIndex(record.id);
  console.log(`  wrote ${path.relative(ROOT, dir)}`);
}

main().catch((err) => {
  if (err instanceof LicenceError) {
    console.error(`\nStopped: ${err.message}`);
    process.exit(3);
  }
  console.error(err);
  process.exit(1);
});
