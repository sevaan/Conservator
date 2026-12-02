# Real-device checklist

Automated tests run in desktop Chromium at a phone viewport. These need a hand and a real phone. Reference device: iPhone 14, Safari.

## M0

- [ ] The page loads over mobile data in a few seconds and shows the painting, not a blank wall.
- [ ] One finger drags the picture. It follows the finger exactly and coasts briefly on release.
- [ ] Two fingers zoom about the point between them. The page itself never zooms or scrolls.
- [ ] Double tap zooms in; double tap again, or "Whole picture", returns.
- [ ] At full zoom the brushwork and cracks are sharp, and sharp tiles replace soft ones within a second.
- [ ] Zooming and dragging stay smooth (60 fps) with no stalls as tiles arrive.
- [ ] The wall label is legible, clear of the home indicator, and steps back when zoomed in.
- [ ] The arrows on the label change painting.
- [ ] Rotating the phone keeps the picture whole and centred.
- [ ] Added to the Home Screen, it opens full screen with the notch area clear.

## M1

- [ ] First impression: does it look like a real painting in a real frame, or like a photo with an effect on it?
- [ ] With the whole picture showing, drag slowly. It leans, the highlight in the varnish travels across the surface, and it settles back when you let go.
- [ ] Tap Tilt and allow motion access. Rock the phone gently: the picture leans with it and the light moves. Hold still: it comes back to level within a few seconds.
- [ ] Drag the lamp (the small sun). Highlights and the frame's shadow on the picture follow it.
- [ ] Raking light: relief stands out without the picture going black. Drag the lamp round the picture; it stays outside the edge.
- [ ] Zoom in under raking light on the Caravaggio: canvas weave and cracks are crisp, with no shimmer or moire while moving.
- [ ] Zoom in on the Rembrandt: the face does not look embossed or plastic in normal light.
- [ ] Frame off and on: the picture refits smoothly.
- [ ] Everything above holds 60 fps. Watch for stutter while zoomed in under raking light, the heaviest case.
- [ ] The phone does not get warm after a few minutes of looking without touching (nothing should be drawing while still).
