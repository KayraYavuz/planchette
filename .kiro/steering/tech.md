---
inclusion: always
---

# Tech stack and conventions

- **Language:** TypeScript (strict, `verbatimModuleSyntax`, no `any` in decoders).
- **Build:** Vite, static output with `base: './'` so it can be hosted from any sub-path (GitHub Pages).
- **UI:** framework-free DOM code. Build elements with the `h()` helper in `src/ui/dom.ts`.
  Never assign untrusted strings to `innerHTML`; decoded file content is always set via `textContent`
  or created nodes.
- **Possession:** `src/possess` may import encoders; every possession must be verified by decoding it.
- **Tests:** Vitest + fast-check. Every decoder has:
  1. a round-trip property (`decode(encode(x)) ≈ x`) using the matching encoder in `src/encoders/`;
  2. membership in the global robustness property (arbitrary bytes → result or `CorruptFileError`,
     never any other exception);
  3. a golden test against the generated sample in `public/samples/`.
- **Binary parsing:** always through `ByteReader` (`src/core/bytes.ts`), which bounds-checks every
  read and throws `CorruptFileError`. Use `assertImageSize()` before allocating pixel buffers.
- **Text encodings:** browsers' `TextDecoder` lacks CP437 and EBCDIC, so use the tables in
  `src/core/codepages.ts`.
- **No runtime dependencies** besides self-hosted fonts. Do not add network calls.

## Commands

- `npm run planchette -- identify|resurrect|possess|spirits …` – CLI
- `npm run mcp` – Planchette MCP server (stdio); registered in `.kiro/settings/mcp.json`

- `npm run dev` – local dev server
- `npm test` – unit + property-based tests
- `npm run typecheck` – TypeScript, no emit
- `npm run samples` – regenerate the demo corpus in `public/samples/` from the encoders
- `npm run build` – typecheck + production build into `dist/`
