# Decisions

Short records of choices that differ from PLAN.md or that someone will later ask about.

## M0

- **Stack as recommended.** TypeScript, Vite, Three.js (WebGL2), Vitest, Playwright. No departures.
- **Node 22** for development and CI (`.nvmrc`).
- **Where assets live.** `public/assets/paintings/<id>/`, which Vite serves and publishes as `assets/paintings/<id>/`. The app's own bundles go to `app/` so the two never mix.
- **Tile format.** 512 px JPEG tiles at quality 86, one folder per pyramid level, level 0 being the whole image inside a single tile. JPEG rather than WebP or AVIF because every target decodes it quickly in hardware and file size is not yet the constraint. Revisit in M7.
- **Resolution cap.** The pyramid's top level is capped at 8192 px on the long edge. The Caravaggio TIFF is 11447 x 15187; cutting it whole would add roughly 50 MB of tiles to the repository per painting. At 8192 px the Caravaggio is about 40 px per cm and the Rembrandt (6265 x 8045 source, 65.7 cm tall) is about 122 px per cm. The cap is a flag (`--max-edge`), so a painting can be recut later. **Owner's call** if deeper zoom is worth the repository size.
- **Source files are not committed.** Museum originals (up to 521 MB) sit in `tools/.cache/`, ignored by git. `record.json` stores the source URL, pixel size, byte size and SHA-256 so the exact file can be fetched again.
- **Surface maps deferred to M1.** See docs/m0-plan.md.
- **Prototype kept in `prototype/`**, unbuilt and undeployed. It still points at museum servers, which the shipped app must never do.
- **Getty lookup.** The Getty adapter takes an accession number (for example `78.PB.246`), resolves it through Getty's public SPARQL endpoint, and reads rights from the IIIF manifest canvas for the image actually downloaded, not from the object record, whose licence statement covers metadata only.
- **Museum texts are not copied.** Getty's descriptive texts are CC BY 4.0, not CC0, and need attribution. Records hold facts only (title, maker, date, medium, size, credit line). Wall-label stories will be written by us.
