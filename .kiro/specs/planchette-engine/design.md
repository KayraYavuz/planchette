# Design: Planchette engine

## Overview

```mermaid
flowchart LR
  F[File bytes + hints] --> S{Sniff every handler}
  S -->|ranked candidates| D[Decode best candidate]
  D -->|CorruptFileError| N[Next candidate]
  N --> D
  D -->|Resurrection| R[revived + meta + regions + warnings]
  R --> UI[Renderers & exporters]
  S -->|none ≥ 0.3| X[Failure outcome + byte stats]
```

## Components and interfaces

| Module | Responsibility |
| --- | --- |
| `src/core/types.ts` | `FormatHandler`, `Resurrection`, `Revived` union (`image`, `text`, `table`, `cards`, `ansi`, `container`), `Region` |
| `src/core/bytes.ts` | `ByteReader`, `CorruptFileError`, `assertImageSize`, helpers |
| `src/core/codecs.ts` | PackBits/ByteRun1, CRC-16/XMODEM, entropy, histogram |
| `src/core/codepages.ts` | CP437 and EBCDIC CP037 tables (not available in `TextDecoder`) |
| `src/core/seance.ts` | `identify()`, `holdPlanchette()`, `byteStats()` |
| `src/core/exporters.ts` | CSV, JSON, HTML, Markdown, ANSI→text/HTML |
| `src/formats/registry.ts` | Ordered list of handlers |

### Key decisions

- **Confidence, not booleans.** Several dead formats have no magic number (ZX Spectrum screens are just
  6,912 bytes). Graded confidence lets structural evidence and hints combine, and lets the UI offer
  "other spirits that answered".
- **Decoders are pure functions of bytes.** No DOM, no async, no network. This keeps them testable in
  Node and safe to run on untrusted input.
- **Regions are part of the contract.** The X-ray view is a teaching tool, so every decoder must
  describe the bytes it understood.
- **Containers return entries, not recursion.** BinHex/uuencode return buried files; the UI decides to
  hold a nested séance, passing the Mac type code as a hint.

## Error handling

`CorruptFileError` messages are written for end users ("The PCX picture data stops after 1,204 of
64,000 bytes"). Any other exception escaping a decoder is a bug and is caught by the robustness
property tests; at runtime `holdPlanchette` still converts it into a failed attempt.

## Correctness properties

- **Property 1 – Total identification:** for all byte arrays, `identify()` returns without throwing and
  every confidence is in [0, 1]. _Validates 1.2, 3.4._
- **Property 2 – Total séance:** for all byte arrays, `holdPlanchette()` returns an outcome whose
  `stats.size` equals the input length. _Validates 2.3, 3.4._
- **Property 3 – Error discipline:** for every handler and arbitrary bytes, `decode()` either returns or
  throws `CorruptFileError`. _Validates 3.1._
- **Property 4 – Noise is not a ghost:** random noise is never identified with confidence ≥ 0.9.
  _Validates 1.1, 1.4._
- **Property 5 – CSV round trip:** parsing `tableToCsv(t)` yields the header and cell strings of `t`.
  _Validates 5.1._
- **Property 6 – PackBits round trip:** `unpackBits(packBits(x)) = x`. _Validates 3.2._

## Testing strategy

Vitest + fast-check. Property tests live in `tests/codecs.test.ts` and `tests/robustness.test.ts`;
golden tests over the committed sample corpus live in `tests/golden.test.ts`.
