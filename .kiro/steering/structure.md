---
inclusion: always
---

# Project structure

```
src/
  core/        format-agnostic engine: types, ByteReader, codecs (PackBits, CRC),
               code pages, identification + resurrection pipeline, exporters
  formats/     one decoder ("FormatHandler") per dead format + registry.ts
  encoders/    inverse of each decoder; used by tests, scripts/make-samples.ts and src/possess
  possess/     the séance in reverse: quantisers and possession targets (modern → dead)
tools/         Node-only: PNG codec, CLI (npm run planchette), MCP server (npm run mcp)
  ui/          DOM UI: spirit board, result renderers, X-ray hex map, spirit cards, possession gallery
  styles/      CSS (design tokens in tokens.css)
scripts/
  make-samples.ts   builds the spooky demo corpus with the encoders
  art.ts            tiny raster + 5x7 font used to paint sample artwork
tests/         Vitest suites (unit, golden, property-based)
public/samples/     generated demo files (committed so judges can try them)
.kiro/         steering, specs, hooks, custom agents, MCP settings
docs/          format notes, submission kit
```

## Naming

- Handler ids are lowercase kebab: `macpaint`, `pcx`, `iff-ilbm`, `zx-scr`, `koala`, `netpbm`, `xbm`,
  `write`, `wordstar`, `cardfile`, `dbase`, `ansi`, `uuencode`, `binhex`, `legacy-text`.
- A handler file exports `const handler: FormatHandler`. The matching encoder file in
  `src/encoders/` has the same base name.
- Result kinds are fixed: `image`, `text`, `table`, `cards`, `ansi`, `container`.
