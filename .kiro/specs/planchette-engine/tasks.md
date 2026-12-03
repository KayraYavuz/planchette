# Implementation plan: Planchette engine

- [x] 1. Define the core contracts
  - Create `FormatHandler`, `Resurrection`, `Revived`, `Region`, `SniffContext` in `src/core/types.ts`
  - _Requirements: 1.1, 4.1, 4.2, 4.4_

- [x] 2. Build defensive binary primitives
  - [x] 2.1 `ByteReader` with bounds-checked reads that throw `CorruptFileError`
  - [x] 2.2 `assertImageSize` guard (16 Mpx limit)
  - [x] 2.3 PackBits decode/encode, CRC-16/XMODEM, entropy and histogram in `src/core/codecs.ts`
  - [x] 2.4 Property test: PackBits round trip and truncation errors
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 3. Add code pages missing from `TextDecoder`
  - [x] 3.1 CP437 with graphic glyphs for control codes
  - [x] 3.2 EBCDIC CP037 with NEL/LF handling
  - [x] 3.3 Property tests: CP437 and EBCDIC round trips
  - _Requirements: 4.1_

- [x] 4. Implement the séance pipeline
  - [x] 4.1 `identify()` – ask every handler, sanitise confidences, rank
  - [x] 4.2 `holdPlanchette()` – threshold, ordered fallback, forced handler, empty-file outcome
  - [x] 4.3 `byteStats()` – size, entropy, printable ratio, histogram
  - [x] 4.4 Robustness properties over all handlers (arbitrary bytes, mutated samples)
  - _Requirements: 1.1–1.5, 2.1–2.5, 3.4, 4.3_

- [x] 5. Exporters
  - [x] 5.1 CSV (RFC 4180) and JSON with `_deleted` flag
  - [x] 5.2 HTML and Markdown from formatted runs, with escaping
  - [x] 5.3 ANSI → UTF-8 text and colour HTML
  - [x] 5.4 Property test: CSV round trip
  - _Requirements: 5.1–5.4_

- [ ]* 6. Stretch: stream very large files
  - Sniff only the first 64 KB and decode in a Web Worker so the UI never blocks on 100 MB tapes
  - _Requirements: 3.4_
