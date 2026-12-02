# M1 plan: the object

Goal, from PLAN.md section 7: tilting the phone or dragging makes highlights travel across brushstrokes and cracks, raking light reveals the relief, zoom reaches brushstroke level, and it holds 60 fps on an iPhone 14. The owner should react "that looks like a real painting".

## What M1 builds

1. **Relief.** Three sources, combined in the surface shader:
   - *From the photograph, offline.* The pipeline derives `relief.jpg` for each painting: band-passed luminance, weighted toward light passages where lead white sits thickest, with the dark hairlines of real cracks cut deeper. Stored as surface slopes so it stays smooth when magnified.
   - *From the photograph, live.* The shader reads slope from the image tile it is drawing, so finer relief resolves as the player zooms, the way it does under a loupe.
   - *Generated.* Canvas weave or panel grain at the physical scale of the support, and a craquelure network of cupped islands, both resolution independent. The craquelure comes from a seed, which later milestones will use for generated condition.
   All of it is plausible, not measured, and it changes shading only. The colours stay the museum's.
2. **Light.** A lamp the player can drag, soft fill from the room, and a north window seen only in reflections. Paint is matt underneath a semi-gloss varnish. At rest, in the middle of the picture, the result equals the museum photograph.
3. **Raking light.** A switch that drops the lamp almost into the plane of the picture. Exposure is balanced so relief reads without the picture going black.
4. **Tilt.** Dragging the whole picture, or dragging past its edge when zoomed in, tilts it a few degrees and it settles back on release. On a phone, tilting the device does the same once the player allows motion access.
5. **Frame.** One gilded frame as real geometry: a moulding profile (sight bead, cove, torus, back slope) swept round the picture with mitred corners, carved ornament as relief, water gilding that shows red bole on the high points and toning in the hollows. It can be lifted off.
6. **Interface.** A slim tray: raking light, frame, tilt, label. The wall label opens from the tray so the painting has the screen.

## Deferred

- The easel, the back of the painting and its edges (M4, M5).
- Period-matched frames per painting (M6). M1 has one Italian Baroque profile, right for the Caravaggio and wrong for the Rembrandt, which would have had a dark Dutch frame.
- Ultraviolet and infrared (M2, M3).

## Check against sections 1 and 2

- *The painting is the hero*: the label moves off the wall into the tray; nothing sits over the picture but the small lamp handle, which can be dragged anywhere.
- *Physical logic*: the lamp is a point in the room; highlights follow from where it is. Raking is the same lamp, lower.
- *Honest*: relief is derived and generated, and the docs and label say so. No invented damage is shown as colour.
- *Phone first*: one finger drags, tilts and moves the lamp. Shader cost is a handful of texture reads per pixel, and tiles hidden behind sharper ones are not drawn.
- *Restraint*: the picture settles back after a tilt; nothing moves unless the player moves it.

## Cannot be verified here

Real 60 fps and the feel of device tilt need the phone. Both are on docs/device-checklist.md.
