# The Conservator

A cozy game about restoring real old master paintings. This is the first playable build:
one painting, swab varnish removal, a movable lamp, a UV lamp, a before/after divider,
and a framed reveal with a wall label.

## Run it

It is a plain static site with no build step.

    python3 -m http.server 8000

Then open http://localhost:8000. Add `?practice` to the address to use the built-in practice canvas.

## Publish on GitHub Pages

Push to `main`, then in the repository's Settings, under Pages, choose "Deploy from a branch",
branch `main`, folder `/ (root)`. Every push updates the page.

## Layout

- `index.html`, `style.css`: the studio, tool tray and wall label
- `src/main.js`: rendering, swabbing, progress zones, save, sound
- `src/paintings.js`: painting records, each with its licence and source page

## Artwork

Only images whose licence allows commercial use belong in `src/paintings.js`.
The first painting is Caravaggio's *The Crucifixion of Saint Andrew*, released under CC0 by
the Cleveland Museum of Art. Its image is currently loaded from the museum's servers.
