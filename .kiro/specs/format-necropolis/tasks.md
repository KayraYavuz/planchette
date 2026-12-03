# Implementation plan: The format necropolis

- [x] 1. Image spirits
  - [x] 1.1 MacPaint decoder (+ MacBinary detection) and encoder; property P1
  - [x] 1.2 PCX decoder (mono, CGA, EGA planar, VGA, 24/32-bit) and encoder; property P2
  - [x] 1.3 IFF ILBM/PBM decoder with ByteRun1, EHB, HAM6/HAM8, masks; encoder + greedy HAM encoder; property P3
  - [x] 1.4 ZX Spectrum decoder with FLASH frames and +3DOS header; encoder; property P4
  - [x] 1.5 Koala Painter decoder and colour-budget encoder; property P5
  - [x] 1.6 Netpbm P1–P6 decoder and encoder; property P6
  - [x] 1.7 XBM X10/X11 decoder and encoder; property P7
  - _Requirements: 1.1–1.8_

- [x] 2. Document spirits
  - [x] 2.1 Microsoft Write decoder (CHP/PAP FKP pages) and encoder; property P8
  - [x] 2.2 WordStar decoder (high bit, soft returns, toggles, dot commands, WS5 header) and encoder; property P9
  - [x] 2.3 Cardfile MGC/RRG decoder and encoder; property P10
  - _Requirements: 2.1–2.5_

- [x] 3. Data spirits
  - [x] 3.1 dBase/FoxPro decoder with ghost records and code-page selection; encoder; property P11
  - _Requirements: 3.1–3.4_

- [x] 4. Art and container spirits
  - [x] 4.1 ANSI.SYS emulator + SAUCE reader; encoder; property P12
  - [x] 4.2 uuencode / begin-base64 extractor; encoders; property P13
  - [x] 4.3 BinHex 4.0 decoder with RLE and CRC checks; encoder; property P14
  - _Requirements: 4.1–4.3_

- [x] 5. Lost encodings
  - [x] 5.1 EBCDIC / Mac Roman / CP437 detection and decoding, punched-card records; property P15
  - _Requirements: 5.1–5.3_

- [x] 6. Demo corpus
  - [x] 6.1 `scripts/art.ts` raster + 5×7 font; `scripts/make-samples.ts` paints one original spooky sample per format
  - [x] 6.2 Golden tests in `tests/golden.test.ts`; `npm run samples:check` keeps the corpus in sync

- [ ]* 7. More spirits for the next full moon
  - [ ]* 7.1 Lotus 1-2-3 WK1 worksheets (see `.kiro/specs/lotus-123-resurrection`)
  - [ ]* 7.2 Deluxe Paint ANIM (IFF ANIM op-5 deltas)
  - [ ]* 7.3 WordPerfect 5.1 documents
  - [ ]* 7.4 Amiga ProTracker MOD music, rendered to WAV
