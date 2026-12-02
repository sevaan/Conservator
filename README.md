# The Conservator

A cozy game about restoring real old master paintings. Working title. The full brief is in [PLAN.md](PLAN.md).

Milestone M1, the object: real museum photographs, licence-checked and packaged into the repository, shown as a lit surface with relief, a movable lamp, raking light, tilt and a gilded frame. Published to GitHub Pages on every push.

## Run it

Node 22 (`nvm use`).

    npm install
    npm run dev

## Test it

    npm test              # tile maths, camera maths, and every painting's licence record
    npm run build
    npm run test:e2e      # plays each painting at iPhone 14 viewport; screenshots in test-results/screens
    node tools/dev/shots.mjs http://localhost:4173/ test-results/review   # review screenshots, with `npm run preview` running

## Add a painting

    npm run fetch-painting -- cma 1976.2
    npm run fetch-painting -- getty 78.PB.246

The pipeline asks the museum's public API whether the work is open for commercial use and stops if it is not. Otherwise it downloads the museum's image into `tools/.cache/` (not committed), then writes `public/assets/paintings/<id>/`:

- `record.json`: title, maker, dates, medium, size, museum, accession number, credit line, licence, the evidence for the licence, the date it was checked, and the source image's URL, size and SHA-256
- `pyramid.json` and `tiles/`: the tiled image pyramid the viewer zooms through
- `surface.json` and `relief.jpg`: the support, and surface relief inferred from the photograph
- `thumb.jpg`

Museums supported so far: Cleveland Museum of Art (`cma`, by accession number) and the Getty (`getty`, by accession number). A new museum is one file in `tools/museums/`.

## Layout

- `src/data/`: painting records and tile pyramid maths, shared by the app and the pipeline
- `src/viewer/`: camera, light and frame maths (plain functions, unit tested), gestures, shaders, and the Three.js renderer
- `tools/`: the asset pipeline
- `tests/unit/`, `tests/e2e/`: Vitest and Playwright
- `docs/`: milestone plans, decisions, open licensing questions, real-device checklist
- `prototype/`: the first 2D-canvas prototype, kept for reference only; not built or deployed

## Artwork

Only images their museum marks as CC0 or public domain with commercial reuse allowed. Nothing is loaded from museum servers at runtime. Open questions are in [docs/licensing-questions.md](docs/licensing-questions.md).
