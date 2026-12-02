# Licensing questions

Things that are uncertain and need the owner (or a lawyer) to decide. Nothing here has been decided by the build.

## Open

1. **Getty's wording is "believed to be in the public domain".** The IIIF manifest for *An Old Man in Military Costume* marks each image CC0 and "Open Content Quality: Yes", and the statement reads: "Images provided here are believed to be in the public domain and are available under CC0 through Getty's Open Content Program." That is a belief, not a warranty. Is that acceptable for a commercial release? (Checked 1 December 2026.)

2. **Getty's preferred credit wording is unconfirmed.** CC0 does not require a credit. Getty has in the past asked for "Digital image courtesy of Getty's Open Content Program", but that wording could not be confirmed on Getty's Open Content page on 1 December 2026, so the record does not store it. The label shows the museum's own credit line ("The J. Paul Getty Museum, Los Angeles"). Confirm the wording you want in the credits screen.

3. **Museum names in a paid product.** The label and credits name the museums. PLAN.md says this must not imply endorsement. The exact wording of the credits screen should be reviewed before store release.

4. **Getty also publishes the back of the Rembrandt panel and a framed view**, both marked CC0 in the same manifest. The record lists them under `otherViews` but they are not downloaded yet. Using the real back (M5 or later) looks clear on the same terms as the front; using the framed photograph would show Getty's own frame, which is a separate object. Confirm before use.

5. **Descriptive text.** Getty's texts are CC BY 4.0 (attribution required). Cleveland's metadata is CC0. To keep this simple the game writes its own stories and copies no museum prose. Say so if you would rather quote the museums with attribution.

## Settled

- *The Crucifixion of Saint Andrew* (Cleveland 1976.2): `share_license_status` is `CC0` in the museum's open-access API. Checked 1 December 2026.
