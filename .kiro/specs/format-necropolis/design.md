# Design: The format necropolis

## Overview

Each format is a pair:

```
src/formats/<id>.ts    decoder: sniff(bytes, ctx) → confidence, decode(bytes, ctx) → Resurrection
src/encoders/<id>.ts   encoder: used by tests and scripts/make-samples.ts only (tree-shaken from the app)
```

Having an encoder for every decoder is what makes property-based testing possible: we can generate
random pictures, tables and documents, *bury* them in the dead format and check they *rise* unchanged.

## Sniffing strategy

| Evidence | Confidence |
| --- | --- |
| Magic number + structural check (FORM/ILBM, MGC, 0xBE31, BinHex marker, SAUCE) | 0.95–0.99 |
| Structure only (exact sizes, plausible headers, PackBits rows that fit) | 0.45–0.9 |
| Extension / Mac type code | +0.05–0.4, never alone for formats with magic |

## Notable decisions

- **HAM decoding** keeps the previous pixel colour per scanline, starting from palette entry 0, and
  scales 4-bit values ×17 (HAM6) or uses the top 6 bits (HAM8).
- **ZX Spectrum FLASH** produces two frames; the UI animates them at 320 ms unless reduced motion is on.
- **WordStar** detection counts high-bit letters at word ends and 0x8D soft returns, and rejects binary
  data (≥ 97% of bytes must be textual once the high bit is stripped).
- **Cardfile RRG** cards may contain OLE objects of unknown length; the text is located by finding the
  length-prefixed string that ends exactly at the next card's offset.
- **EBCDIC** detection requires ≥ 97% printable CP037 bytes; ASCII fails this test because its space
  (0x20) and line feed (0x0A) are EBCDIC control codes.

## Correctness properties (property-based tests)

Every property below is implemented in `tests/roundtrip.test.ts` with fast-check.

- **P1 MacPaint:** any 576 × 720 bitmap, with or without MacBinary, round-trips. _Validates 1.1._
- **P2 PCX:** random images in VGA/EGA/RGB/mono modes round-trip pixel-exactly. _Validates 1.2._
- **P3 ILBM:** random 1–8 plane images, compressed or not, interleaved or chunky, round-trip. _Validates 1.3, 1.4._
- **P4 ZX:** for random screens, each pixel shows ink or paper of its cell with the right brightness. _Validates 1.5._
- **P5 Koala:** cells with ≤ 3 colours plus background are reproduced exactly. _Validates 1.6._
- **P6 Netpbm:** all six variants including 16-bit samples round-trip. _Validates 1.7._
- **P7 XBM:** LSB-first arrays round-trip. _Validates 1.8._
- **P8 Write:** normalised formatted runs survive CHP pages. _Validates 2.1._
- **P9 WordStar:** runs with toggles, soft returns at random margins and dot commands decode to the original text and runs. _Validates 2.3._
- **P10 Cardfile:** titles, bodies and pictures round-trip. _Validates 2.5._
- **P11 dBase:** typed rows and deletion flags round-trip. _Validates 3.1, 3.2._
- **P12 ANSI:** random 16-colour grids survive SGR encoding, with and without SAUCE/iCE. _Validates 4.1._
- **P13 uuencode/base64:** buried bytes inside arbitrary prose are recovered. _Validates 4.2._
- **P14 BinHex:** both forks round-trip with valid CRCs, including long runs and literal 0x90 bytes. _Validates 4.3._
- **P15 EBCDIC cards:** COBOL-like decks decode to the original lines and are identified by content. _Validates 5.1, 5.2._

Plus the engine's robustness properties (arbitrary bytes, bit-flipped and truncated samples) for every handler.
