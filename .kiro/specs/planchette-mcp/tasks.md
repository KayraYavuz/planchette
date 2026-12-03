# Implementation plan: Planchette MCP server + CLI

- [x] 1. PNG encoder/decoder in `tools/png.ts` with property test P1
  - _Requirements: 3.1, 3.2_
- [x] 2. Shared conversion layer in `tools/convert.ts` (exports, manifest, directory walk, SHA-256)
  - _Requirements: 1.2, 1.3, 1.5_
- [x] 3. CLI commands `identify`, `resurrect`, `possess`, `spirits` in `tools/cli.ts`
  - _Requirements: 1.1–1.5_
- [x] 4. MCP server with five tools and read-only annotations in `tools/mcp-server.ts`
  - _Requirements: 2.1–2.5_
- [x] 5. Tests P2 (corpus batch) and P3 (stdio MCP client) in `tests/tools.test.ts`
- [x] 6. Register the server in `.kiro/settings/mcp.json` and give the format-archaeologist agent `@planchette`
