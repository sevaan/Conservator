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

## M1

- **Three sources of relief, not one height map.** PLAN.md describes a single derived height map. A single map at a size a phone can load goes soft exactly when the player zooms to brushstroke level, so relief is split: the pipeline's `relief.jpg` (2048 px, stored as slopes so it magnifies smoothly) carries the broad shape of the brushwork; the shader reads finer slope from the image tile it is drawing; weave, grain and craquelure are generated in the shader at physical scale and stay sharp at any zoom.
- **Custom shaders rather than Three.js's standard material.** The surface needs per-tile relief, a varnish coat over matt paint and a frame-lip shadow, and later the material layers. A hand-written lamp plus an analytic studio (a window, ceiling and floor seen only in reflections) costs a few texture reads per pixel and needs no environment map download. Three.js still supplies the scene, camera and geometry.
- **At rest, the centre of the picture equals the museum photograph.** The lamp and fill are balanced to sum to white on a flat, untilted patch at the centre. A test compares the screen with the source image. Away from the centre the light falls off as a real lamp's would.
- **The dim room is not reflected in the varnish, only the window.** Physically the varnish would reflect the whole room as a grey veil over the darks. Conservators light to avoid exactly that, and it made dark passages measurably milky.
- **Relief scales with the picture's physical size.** Paint stands a fraction of a millimetre high on any picture, so the same relief is a gentler slope on a 66 cm panel than on a 2 m canvas.
- **No generated craquelure on panels.** On the small Rembrandt a generated crack network read as a filter laid over the face. Panels show only the cracks in the photograph. Canvases get a generated network at half strength, which blends with the real cracks on the Caravaggio. Later, condition recipes can raise it per painting.
- **Dragging tilts; it does not spin.** Drag moves the picture when zoomed in. Whatever part of a drag the picture cannot move (all of it when the whole picture is shown) leans it instead, up to 8 degrees with growing resistance, and it settles back on release. This gives tilt with one finger and no mode switch.
- **Device tilt is behind a tray button.** iOS only grants motion access from a tap, so it cannot simply be on. However the phone is held becomes level after a few seconds, so only movement tilts the picture.
- **Shading uses a fixed eye.** Zooming is treated as a loupe: highlights stay where they are on the surface as the player zooms, instead of sliding as they would if the viewer walked forward.
- **One frame, the same on both paintings.** An Italian Baroque (Salvator Rosa) profile, right for the Caravaggio. The Rembrandt would have had a dark Dutch frame; period-matched frames are M6. Frame ornament and gilding are procedural; no museum frame photographs are used yet.
- **The frame is on at first launch** because it is the more convincing first impression. In the finished game the picture will be unframed while it is worked on and framed at the reveal.
- **The wall label moved into the tray** so nothing sits on the wall beside the picture. It now also says the relief is inferred, per principle 5.
