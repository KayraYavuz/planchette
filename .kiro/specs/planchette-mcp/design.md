# Design: Planchette MCP server + CLI

```
tools/
  png.ts          encodePng / decodePng (node:zlib), no dependencies
  convert.ts      shared: sha256, exportsFor(revived) → files, resurrectToDir, possessToDir, walk
  cli.ts          `npm run planchette -- <identify|resurrect|possess|spirits> …`
  mcp-server.ts   McpServer + StdioServerTransport, five tools, zod input schemas
```

- `exportsFor()` mirrors the browser exporters: images and ANSI become PNG (ANSI through a built-in
  8×16 block renderer for block characters, plus UTF-8 text and colour HTML), text becomes
  TXT/HTML/Markdown, tables become CSV/JSON, cards become TXT/JSON, and containers write their
  buried entries.
- The manifest uses the shape `{ tool, version, created, files: [{ path, sha256, size, spirit,
  confidence, outputs: [{ path, sha256 }], error? }] }`, which suits digital-preservation ingest.
- MCP tools return a short human summary as `text` content plus structured JSON as a second text block.

## Correctness properties

- **P1 PNG round trip:** `decodePng(encodePng(img))` equals `img` for random RGBA images. _Validates 3.1, 3.2._
- **P2 Batch resurrection:** resurrecting the whole sample corpus writes a manifest whose every entry names the expected spirit and whose output checksums match the files on disk. _Validates 1.2, 1.3._
- **P3 MCP end to end:** a real MCP client over stdio lists the five tools and gets the right spirit from `identify_file` for a sample. _Validates 2.1, 2.2._
