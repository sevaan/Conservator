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
