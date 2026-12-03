# Design: Possession

## Pipeline

```mermaid
flowchart LR
  L[Living file] --> K{classify}
  K -->|image| I[decode with createImageBitmap → RGBA]
  K -->|text| T[UTF-8 text → runs]
  K -->|table| C[CSV parse → typed columns]
  I --> Q[quantise under the target's constraints]
  Q --> E[existing encoders: encodeZx, encodeKoala, hamEncode+encodeIlbm, encodeMacPaint, encodePcx, encodeAnsi]
  T --> E2[encodeWordStar, encodeWrite, encodePunchedCards]
  C --> E3[encodeDbf]
  E & E2 & E3 --> V[decode with the matching FormatHandler]
  V --> P[preview + download + open in séance]
```

The encoders already existed for property testing, so possession reuses them. The quantisers are new.

## Modules

| File | Responsibility |
| --- | --- |
| `src/possess/quantize.ts` | resize (area sampling, cover/contain), colour distance, median cut, Floyd–Steinberg, Atkinson, Bayer |
| `src/possess/images.ts` | one function per machine, each returning a dead file |
| `src/possess/text.ts` | Markdown-lite → runs, CSV parsing, type inference, dBase field naming |
| `src/possess/index.ts` | `classifyLiving()`, the target list, `possess()` which encodes and verifies by decoding |

## Constraint solvers

- **ZX Spectrum attribute cells:** for each 8 × 8 cell and each brightness, try all 36 colour pairs (28
  pairs and 8 singles) and keep the pair with the least squared error. Pixels are then ordered-dithered
  along the line between the two colours, so gradients survive the two-colour limit.
- **C64 multicolour:** the background is the most frequent nearest colour in the whole image. Each
  4 × 8 cell keeps its three most frequent other colours, and pixels map to the nearest of the four.
- **HAM6:** median cut picks 16 base colours, and the greedy encoder chooses per pixel between a base
  colour and modifying one 4-bit component of the previous pixel.

## Correctness properties

- **P1 Possession is verified:** for random small images, every image target's output is accepted by its decoder and has the target's dimensions. _Validates 2.1–2.6, 4.1._
- **P2 Spectrum clash:** every 8 × 8 cell of a possessed SCREEN$ contains at most two distinct colours. _Validates 2.1._
- **P3 C64 budget:** every 4 × 8 cell of a possessed Koala picture contains at most four distinct colours. _Validates 2.2._
- **P4 MacPaint is 1-bit:** every pixel is pure black or white. _Validates 2.4._
- **P5 CSV → dBase round trip:** random tables of numbers, dates, booleans and text survive CSV → DBF → decode, with typed cells. _Validates 3.2._
- **P6 Text → WordStar/Write:** possessed text decodes back to the same text with bold/italic runs. _Validates 3.1._
- **P7 Field names:** inferred dBase names are unique, at most 10 characters, `[A-Z0-9_]`. _Validates 3.2._
