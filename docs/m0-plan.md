# M0 plan: foundations

Goal, from PLAN.md section 7: a push produces a live page showing the real painting from repository assets, and the licence records exist.

## What M0 builds

1. **Project.** Vite and TypeScript, static output, relative paths (`base: './'`) so it runs under `/Conservator/` and later inside a native wrapper.
2. **Asset pipeline** (`tools/fetch-painting.ts`). Given a museum and an object id it:
   - reads the museum's public API and stops unless the work is marked open for commercial use;
   - downloads the largest sensible image into a local cache that is not committed;
   - writes the licence record (`record.json`);
   - cuts a tiled image pyramid (`pyramid.json` and `tiles/<level>/<x>_<y>.jpg`);
   - packages everything under `public/assets/paintings/<id>/` and updates `index.json`.
   Adapters in M0: Cleveland Museum of Art and Getty.
3. **Viewer.** A Three.js scene that draws the painting from the tile pyramid, with pinch, wheel and drag to zoom and pan down to full resolution, and a wall-label caption with the museum credit. Nothing is loaded from museum servers at runtime.
4. **Tests.** Vitest for the tile maths and for every licence record in the repository; a Playwright run at iPhone 14 viewport that loads each painting, zooms in and captures screenshots.
5. **Deploy.** GitHub Actions builds, tests and publishes to GitHub Pages on every push to `main`.

## Deferred on purpose

- **Surface maps** (pipeline step 4: relief, weave, craquelure). They can only be judged through the M1 surface shader, so they are derived in M1 alongside it. The pipeline has the stage boundary ready.
- **Lamp, tilt, frame, layers, tools, sound, saves.** M1 onward. The prototype is kept in `prototype/` as a reference for interaction feel and copy tone only; it is not built or deployed.

## Check against sections 1 and 2

- *The painting is the hero*: the M0 page is the painting on a deep wall colour with one small label. No top bar.
- *Phone first*: one finger pans, two fingers zoom, double tap zooms. Tested at 390 x 844.
- *Honest*: M0 shows the museum photograph untouched and invents nothing.
- *No server*: all images are repository assets; the build is a static bundle.
- *Licensing*: the pipeline refuses anything not marked open, records the evidence per artwork, and a unit test fails the build if a record is incomplete.
