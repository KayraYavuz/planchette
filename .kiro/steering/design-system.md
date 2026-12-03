---
inclusion: fileMatch
fileMatchPattern: ["src/ui/**/*.ts", "src/styles/**/*.css", "index.html"]
---

# Planchette design system

The interface is a candle-lit séance table. The haunted look must *serve the function*:

- **Spirit board = drop zone.** The planchette spelling the detected format *is* the progress
  indicator. With `prefers-reduced-motion: reduce`, skip the spelling animation entirely.
- **Death certificate = metadata panel.** Parchment card with the format's history and file facts.
- **X-ray = hex map.** Colour-coded byte regions with a legend; clicking a legend item scrolls to it.
- **Spirit cards = format catalogue.** Victorian cabinet cards with an oval portrait that is the format's own sample file, decoded live.
- **Possession gallery = reverse séance.** One card per dead machine with the possessed file read back by its decoder, a download and "Hold a séance for it".
- **Costumes per result kind:** documents on paper, WordStar on amber phosphor, EBCDIC on green-bar
  printer paper, dBase as a ledger with translucent "ghost records" for deleted rows.

## Tokens (see `src/styles/tokens.css`)

- Background: `--void` #0b0910, `--crypt` #15111c, `--mist` #241d2e
- Candle light: `--flame` #f4b860, `--ember` #d9622b
- Ectoplasm accent: `--ecto` #8ef0c3 (focus rings, success)
- Blood (errors): `--blood` #e0475b
- Parchment: `--parchment` #efe3c8, ink `--ink` #2a1d12
- Fonts: display "IM Fell English", body "Spectral", terminal "VT323" (all self-hosted via Fontsource)

## Rules

- Minimum contrast 4.5:1 for body text; focus states are always visible (`--ecto` outline).
- Every interactive element is a real `<button>`, `<a>` or `<input>`.
- Pixel art previews use `image-rendering: pixelated` and integer zoom steps.
- Motion: subtle (fog drift, candle flicker ≤ 2 px), paused under reduced motion.
