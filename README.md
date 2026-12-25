# A bouquet that never fades

An envelope opens, a rose made of letters turns into real petals, and 49 roses and peonies bloom one by one around it. Drag to turn the bouquet; tap the tag to read the letter.

**Change the words:** edit `config.js` (tag, envelope, opening line, closing line, letter). Push, and the page updates in a minute or so.

**Run locally:** `python3 -m http.server`, then open http://localhost:8000. Add `?t=12` to freeze the animation at 12 seconds.

No build step. Every flower is generated in `bouquet.js`; Three.js and the fonts are bundled in the repo.
