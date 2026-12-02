# The Conservator: build plan

This is the brief for building the game. Read all of it before writing code. The working title is "The Conservator"; the owner has not chosen a final name.

## 1. What we are making

A cozy game in which the player restores real old master paintings: cleaning off grime and yellowed varnish, removing old overpaint, mending damage, retouching losses, then framing and hanging the finished work. Sessions are calm, tactile and unhurried. The player should want to spend an evening on one painting and feel they learned how conservation works.

The bar is a game that could win a design award: real museum photography, physically convincing light on a painted surface, real-looking gilded frames, and an interface that gets out of the way. A prototype exists in this repository (`index.html`, `style.css`, `src/`). It proves the swab interaction but is only an alpha mask rubbed off a tinted copy of the image, drawn with 2D canvas. Treat it as a reference for interaction feel and copy tone, then replace its rendering and mechanics completely.

### Decisions already made by the owner

- **Tone:** cozy. No fail state, no timers, no energy systems. Mistakes can be undone or repaired.
- **Art:** real artworks only, at high resolution, shown in real-looking period frames.
- **View:** the camera looks straight at the canvas on an easel. The painting is a 3D object that can tilt. There is no free-roaming first-person studio.
- **Platform:** web first, deployed to GitHub Pages so every push can be tested on a phone at once. Later it will be wrapped as native iOS and Android apps, so nothing may depend on a server.
- **Business model:** free to play with paid unlocks, details undecided. This is commercial use, which constrains every asset (section 3).
- **Backs of paintings:** optional. Use real ones where a cleared image exists, otherwise build plausible generic backs.

### Why the prototype is not enough

Rubbing off one opacity layer is an eraser. The game becomes conservation when the player has to read the object, choose the right method, and discover something. Section 5 defines the mechanics that do this. Do not ship a build whose core loop is a single erase.

## 2. Principles

1. **The painting is the hero.** Interface chrome is minimal and recedes while the player works. Nothing ever covers the area under the player's finger.
2. **Every tool has a physical logic.** A tool works on the material it would work on in a real studio and does little or nothing elsewhere. The player learns by trying, not by reading.
3. **Diagnosis before treatment.** Raking light, ultraviolet and infrared views reveal different facts. Looking is a mechanic, not a hint system.
4. **Reward is the image.** The payoff is seeing colour, depth and detail return, then seeing the work framed under good light. Avoid points, stars and confetti. Feedback is light, sound and touch.
5. **Honest about what is simulated.** The paintings and their histories are real. The damage the player treats is invented for the game unless a documented treatment is being recreated. In-game text must never present invented damage as historical fact.
6. **Phone first.** One thumb can do everything in the core loop. Two fingers zoom and pan. Target 60 fps on a three-year-old mid-range phone.
7. **Restraint.** One memorable moment per painting (the reveal). Motion answers the player's actions; it does not decorate.

## 3. Artwork and licensing rules

These rules are not negotiable, because the game is commercial.

- Use only images whose museum page or API marks them as CC0 or public domain with commercial reuse allowed. Verify per artwork, not per museum, and record the evidence.
- Store every image in the repository or its asset store. Never load images from museum servers at runtime. (The prototype does; remove that.)
- Keep a machine-readable record per painting: title, artist, dates, medium, dimensions, museum, accession number, credit line, licence, licence evidence URL, date checked, source image URL.
- Technical images (X-ray, infrared, before-treatment photos) and scans made by third parties often carry separate rights. Clear each one separately or do not use it.
- Credit the museum on the wall label and in a credits screen. Do not use museum names or logos in a way that implies endorsement.
- The owner is not a lawyer and neither are you. Flag anything uncertain in `docs/licensing-questions.md` rather than deciding it.

### Candidates already researched (1 December 2026)

Re-verify each on the museum's own page when fetching.

| Artwork | Artist | Museum | Status | Why it is interesting |
| --- | --- | --- | --- | --- |
| An Old Man in Military Costume | Rembrandt | Getty | Confirmed, Getty Open Content (CC0) | A second portrait lies under the paint. Small oak panel, about 66 x 52 cm |
| The Crucifixion of Saint Andrew | Caravaggio | Cleveland Museum of Art | Confirmed, CC0 in the museum API (accession 1976.2) | Real treatment from 2014 removed clouded varnish and retouching. A 2563 x 3400 JPEG and an 11447 x 15187 TIFF are published |
| The Feast of the Gods | Bellini and Titian | National Gallery of Art | Confirmed, public domain on the artwork page | Titian repainted Bellini's landscape; earlier versions are known from X-rays |
| Woman Holding a Balance | Vermeer | National Gallery of Art | Confirmed, public domain on the artwork page | Small canvas; the museum has published technical studies |
| Young Woman with a Water Pitcher | Vermeer | The Met | Confirmed, Met Open Access | Small canvas |
| The Milkmaid | Vermeer | Rijksmuseum | Confirmed, Public Domain mark | Small canvas, very famous |
| The Night Watch | Rembrandt | Rijksmuseum | Confirmed, Public Domain mark | Milestone piece. On loan from the City of Amsterdam; the gigapixel scan's licence is unchecked |
| Irises | Van Gogh | Getty | Confirmed, Getty Open Content (CC0) | Later chapter; pigments have shifted over time |
| A Sunday on La Grande Jatte | Seurat | Art Institute of Chicago | Confirmed, CC0 designation on the artwork page | Milestone piece |
| Woman in Blue Reading a Letter | Vermeer | Rijksmuseum | Recheck the artwork page | Documented removal of overpaint and yellowed varnish |
| The Harvesters | Bruegel | The Met | Recheck the artwork page | Panel painting |
| Paris Street; Rainy Day | Caillebotte | Art Institute of Chicago | Recheck the artwork page | A real cleaning uncovered hidden detail |

Not cleared, do not use without written permission: *Girl with a Pearl Earring* (Mauritshuis images are non-commercial only) and the Ghent Altarpiece restoration photographs (copyright Art in Flanders).

Prefer lesser-known works for most levels, because the reveal lands harder when the player does not already know the picture. Browse the open-access collections of the Met, Cleveland, the Art Institute of Chicago, the National Gallery of Art, the Getty and the Rijksmuseum for portraits, still lifes and landscapes from about 1500 to 1900 with good high-resolution files. Save the famous works for chapter finales.

### Frames

The Met catalogues period frames as collection objects with open-access photographs. Use them as reference and, where a photograph is flat-lit and cleared, as texture source. Build frames as real 3D geometry: a moulding profile swept around the picture, with carved or cast ornament carried by normal and height maps, and a gilded material that shows bole and wear on the high points. Match frame style to the painting's period and region.

## 4. Technology

Recommendations, not orders. If you choose differently, write down why in `docs/decisions.md`.

- **Language and build:** TypeScript with Vite. Static output only.
- **Rendering:** WebGL2. Three.js is the suggested base because the frame is true 3D geometry and the scene needs image-based lighting; the painting surface needs a custom shader on top of it. Check current library documentation rather than relying on memory.
- **Deploy:** a GitHub Actions workflow that builds and publishes to GitHub Pages on every push to `main`. Use relative asset paths so the site works under `/<repo>/` and later inside a native wrapper.
- **Native later:** keep the app a self-contained static bundle so Capacitor (or similar) can wrap it. Put storage, haptics, audio unlock and purchases behind small interfaces so native implementations can be swapped in. Do not add the wrapper yet.
- **No backend.** Saves are local. Design the save format with a version number so cloud sync can be added later.
- **Testing:** unit tests for the simulation, Playwright runs at phone viewport that play a painting from start to finish and capture screenshots, and a manual real-device checklist for touch, performance and audio.

### Asset pipeline (`tools/`)

A script that, given a museum and object id, will:

1. Call the museum's public API or read its artwork page, and stop if the work is not marked open for commercial use.
2. Download the largest sensible image and write the licence record described in section 3.
3. Produce a tiled image pyramid so the player can zoom to brushstroke level without loading the full image.
4. Derive surface maps (see below) and package everything under `assets/paintings/<id>/`.

Known API starting points, to be verified against current documentation: the Cleveland open-access API (`openaccess-api.clevelandart.org`, with a `share_license_status` field and web, print and full image URLs), the Art Institute of Chicago API (`api.artic.edu/api/v1/artworks/<id>`, with a public-domain flag and IIIF image ids), the Met collection API (with a public-domain flag and primary image URL), the Rijksmuseum data services, the National Gallery of Art open data, and Getty's IIIF services.

### The painting surface

The painting must look like an object, not a photograph on a quad.

- **Albedo:** the museum photograph. Museum photos are lit flat, which is what you want.
- **Relief:** museums rarely publish surface scans, so derive a height map: canvas weave or panel grain at the base, brushstroke relief inferred from the image (high-pass detail, stronger in light impasto passages), and a generated craquelure network whose pattern suits the support and age. Treat it as plausible, not measured.
- **Shading:** a movable key lamp plus soft studio fill. Diffuse and specular response from the relief normals. Roughness varies by material: matt bare paint, glossy fresh varnish, uneven semi-gloss aged varnish, dull grime.
- **Raking light:** when the lamp is near the plane of the picture, relief, cupped cracks, tears and lifted paint must become dramatically visible.
- **Tilt:** drag, and device orientation where permitted, tilts the painting a few degrees so highlights travel across the surface. This is the single strongest cue that the object is real; get it right early.

### Material layers

The state of a painting is a stack of per-pixel layers held in textures and edited by brush passes. At minimum:

| Layer | What it is | Looks like | Responds to |
| --- | --- | --- | --- |
| Surface grime | Dust, soot, nicotine | Grey-brown veil, matt | Aqueous cleaning. Solvent smears it |
| Varnish | Aged natural resin, uneven thickness, drips | Yellow-brown, glossy, sometimes cloudy | Solvent of the right strength |
| Old retouching and overpaint | Later paint over damage or over original detail | Slightly wrong colour, dark under ultraviolet | Stronger solvent or scalpel |
| Original paint | The museum image | The reward | Should never be harmed permanently |
| Losses, tears, flaking | Missing or lifting paint, cuts in canvas | Bare ground or canvas, relief | Consolidation, mending, filling, retouching |
| New varnish | Applied at the end | Even saturation and chosen sheen | Brushing on |

Each layer has thickness, not just presence, and thickness changes its look continuously. Progress is measured from these textures at low resolution.

## 5. Game design

### The loop for one painting (15 to 45 minutes)

1. **Arrival.** A crate, a short note from the owner or curator, and the painting on the easel in its tired state.
2. **Examination.** The player moves the lamp, tilts the picture, and switches between normal light, raking light, ultraviolet and infrared. Findings are logged automatically in a small condition report ("thick varnish, lower left", "old retouching on the sleeve"). The report becomes the to-do list.
3. **Treatment.** In any order: surface clean, varnish removal, overpaint removal, consolidation, tear mending, filling, retouching, revarnishing. Early paintings need only the first two.
4. **Reveal.** The frame goes on, the gallery light comes up, and a before-and-after comparison is offered.
5. **Hanging.** The work joins the player's gallery with a wall label and a short true story about the painting.

### Tools and what makes each one a skill

- **Dry brush and aqueous swab:** lifts grime. Fast and forgiving; the tutorial tool.
- **Solvent swab:** the heart of the game. The player mixes a strength and tries it on a test patch at the edge. Too weak and the varnish barely softens. Right, and it swells and lifts in a couple of passes. Too strong and it bites quickly but leaves the surface cloudy (blanching), which costs time to correct, never the painting. Slow rolling strokes work better than scrubbing. The swab loads with brown resin and must be replaced; spent swabs pile up in a dish.
- **Scalpel:** short, controlled strokes under magnification to lift overpaint the solvent will not move. This is where discoveries happen.
- **Consolidant and warm spatula:** wick adhesive under flaking paint, then press it flat. A gentle hold-and-release rhythm.
- **Tear mending:** align the edges, bridge with threads one at a time.
- **Fill and texture:** putty into losses, levelled, then textured to match the surrounding weave.
- **Retouching:** mix a colour to match, then inpaint only inside the loss. The game keeps the brush inside the boundary but the colour match is the player's.
- **Varnish brush:** choose sheen, lay it on in even overlapping strokes, watch the colours saturate.

### Discovery

Most paintings hide something that only treatment reveals: a signature, a detail painted out by a later owner, a change of composition, an earlier restorer's clumsy repair. Where the real work has a documented hidden feature and a cleared image of it exists, use it. Otherwise invent modest, clearly fictional findings in the game's own framing story and keep the true history on the wall label.

### Structure and replay

- **Chapters** by studio stage: a home workbench with flea-market pictures, a private practice, a museum lab. Each chapter introduces one or two tools and ends with a well-known work.
- **Generated condition:** each painting's damage is built from a seed and a recipe, so a painting can return in a different state and daily commissions can exist.
- **Daily commission:** one small job per day, the same for everyone.
- **Gallery:** the player arranges finished works and can share an image of a wall.
- **Studio:** modest personalisation, earned by play.
- **Optional rigour:** a mode with no undo and stricter solvent behaviour for players who want a simulation. Off by default.

### Monetisation boundaries

Undecided, but design for packs of paintings (by museum, artist or period) and cosmetic studio and frame options. Never energy timers, interruptive ads or paid shortcuts through treatment.

## 6. Experience design

- **Layout:** the painting fills the screen. A slim tool tray sits along the bottom, showing only tools relevant to this painting. The condition report slides up from the tray. No permanent top bar while working.
- **Onboarding:** taught by doing on a first small painting, one tool at a time, with short captions in plain language. No tutorial walls.
- **Guidance:** an optional "what next" nudge highlights an untreated area. Ultraviolet doubles as a legitimate way to see what varnish remains.
- **Undo:** always available per stroke group outside the rigorous mode.
- **Saving:** continuous. Closing the app mid-stroke loses nothing.
- **Sound:** recorded or carefully synthesised material sounds (cotton on varnish, scalpel ticks, brush on canvas), a quiet room tone, and sparse music that can be turned off independently.
- **Haptics:** light ticks tied to material changes, through an interface that maps to native haptics later.
- **Visual identity:** take it from the conservation studio itself: north light, a deep muted wall colour, linen, brass, unbleached cotton, and museum wall labels as the typographic voice. Avoid generic game UI. Design the type scale and palette deliberately and record them in `docs/design.md`.
- **Copy:** warm, precise and brief, in the voice of an experienced colleague. Name things by what the player sees.
- **Accessibility:** large touch targets, a one-handed mode, reduced-motion support, colour-independent cues, adjustable text size, and captions for any audio cue that carries information.

## 7. Milestones

Deploy at the end of every milestone and give the owner the URL, a short list of what to try, and phone screenshots. Stop for the owner's feedback at each one.

**M0. Foundations.** Vite and TypeScript project, GitHub Pages workflow, Playwright harness, licence-checked asset pipeline working for the Caravaggio and the Rembrandt.
*Done when:* a push produces a live page showing the real painting from repository assets, and the licence records exist.

**M1. The object.** Painting surface shader with derived relief, movable lamp, tilt, deep zoom from image tiles, and one 3D gilded frame.
*Done when:* tilting the phone or dragging makes highlights travel across brushstrokes and cracks, raking light reveals the relief, zoom reaches brushstroke level, and it holds 60 fps on the test phone. The owner should react to this build as "that looks like a real painting".

**M2. Layers and cleaning.** Grime and varnish as thickness layers with distinct looks, aqueous and solvent swabs, solvent mixing with a test patch and blanching, swab loading, ultraviolet view, undo, continuous save.
*Done when:* choosing the wrong method visibly fails to work, the right one feels good, and a tester can explain the difference without being told.

**M3. Diagnosis and discovery.** Raking and infrared views, the automatic condition report, overpaint with the scalpel, one hidden discovery.
*Done when:* a first-time player examines before treating, without being forced to.

**M4. The whole loop.** Arrival, reveal with framing and before-and-after, wall label, gallery, onboarding painting, sound and haptics.
*Done when:* a new player can go from first launch to a hung painting with no explanation from us.

**M5. Structural and finishing work.** Consolidation, tear mending, fill, colour-matched retouching, revarnishing.
*Done when:* a heavily damaged painting can be fully treated and none of the new tools feels like the swab with a different icon.

**M6. Content and structure.** Eight to twelve paintings across three chapters with matched frames, generated condition recipes, daily commission, studio personalisation.

**M7. Finish.** Performance on low-end phones, accessibility pass, installable web app behaviour, credits screen, native-wrapper readiness check, and a list of what remains for store release.

## 8. How to work

- Before each milestone, write a short plan in `docs/` and check it against sections 1 and 2. After it, review screenshots and a recorded playthrough critically and fix what looks cheap before showing the owner.
- Prefer one excellent painting over five adequate ones at every stage.
- Keep simulation, rendering and interface separate so each can be tested alone.
- Commit in small steps with clear messages.
- When a choice is the owner's to make (the game's name, which paintings ship, anything touching money or licensing), ask rather than assume.
- If something in this plan turns out to be wrong or infeasible, say so and propose an alternative. Do not quietly build a weaker version.

## 9. Questions for the owner before M0

1. Which GitHub repository should this live in, and is it public?
2. Final name, or continue with the working title?
3. Is a painting of a crucifixion acceptable as an early level, or should the first paintings be gentler subjects?
4. Which phone should be the performance reference?
