# Design: Mass séance

- **Input:** `DataTransferItem.webkitGetAsEntry()` walks dropped folders, and `<input multiple webkitdirectory>` is not needed because a multi-select file input is enough.
- **Processing:** files run sequentially with a yield to the event loop between them, and `crypto.subtle.digest('SHA-256')` checksums each one.
- **ZIP:** `src/core/zip.ts` writes a store-only (no compression) ZIP with CRC-32. Most outputs are already compressed (PNG) or small. The writer is pure TypeScript and property-tested.
- **Exports:** the same export actions as the single-file view. PNGs come from `canvas.toBlob`.

## Correctness properties

- **P1 ZIP integrity:** every entry's local header, CRC-32 and size match its data, and the central directory lists each entry once at the right offset. A random set of files survives a round trip through a reference reader written in the test. _Validates 2.1._
- **P2 CRC-32:** matches the standard check value for "123456789" (0xCBF43926).
