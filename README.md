# Planchette

**A two-way séance for dead file formats.**

Planchette talks to file formats that modern computers have forgotten, and the conversation goes
both ways:

- **Raise the dead.** Drop a MacPaint drawing, a WordStar manuscript, a dBase table, an Amiga HAM
  picture, BBS ANSI art, a BinHex'd Mac file or an EBCDIC punched-card deck on the spirit board. The
  planchette spells out what the file is, and Planchette decodes it into PNG, CSV, HTML, Markdown or
  text.
- **Possess the living.** Drop a modern photo, text or CSV, and the planchette spells A-L-I-V-E.
  Planchette then rewrites the file for machines that died decades ago, within their real limits:
  two colours per cell on the ZX Spectrum, four per cell on the C64, Hold-And-Modify on the Amiga, one
  bit on the first Mac, 80 columns of ANSI. You get genuine files for emulators and real hardware.

Everything runs **in your browser**. Nothing is uploaded, and it keeps working offline.

- **Live demo:** https://kayrayavuz.github.io/planchette/ <!-- update after the first deploy -->
- **Demo video:** https://youtu.be/ed-E-UmdBgU
- **Kiroween 2026 category:** Resurrection

## Why

File formats die, but the files outlive them. Attics, archives and backup CDs are full of documents
and pictures no current computer can open. Getting them back usually means emulators, abandonware
and command-line converters, and most people give up first. Planchette makes it one drag and drop,
with no install, no account and no upload. That last point matters when the file is someone's
private letters.

The reverse direction serves the people who keep old machines alive: retro artists, demosceners,
museum volunteers and teachers. They want today's pictures and text on a Spectrum, a C64 or a Mac
Plus, and they want to see how those machines' limits shaped the art of their time.

## What it does

**Resurrection (dead → living)**
- **Identifies files by content, not extension.** Sixteen decoders score the first bytes for magic
  numbers and plausible structure. The most confident one decodes the file, and if it fails the next
  one tries. You can also ask a specific spirit directly.
- **A spirit board that doubles as the drop zone.** The planchette spells the detected format, then
  lands on YES. It can be skipped, and with `prefers-reduced-motion` it is skipped for you.
- **A preview styled for each era.** Write documents appear on paper, WordStar on amber phosphor,
  EBCDIC decks on green-bar printout, dBase in a ledger and Cardfile as index cards. ANSI art is
  painted on a VGA canvas.
- **Ghost records.** dBase files keep deleted rows on disk, and Planchette shows them.
- **Nested séances.** A uuencoded PCX buried in a 1993 Usenet post, or a MacPaint drawing inside
  BinHex: open the buried file and keep going, with breadcrumbs back.
- **Death certificate and X-ray.** Each format's history, the facts about this file, and a colour-coded
  hex map of its bytes.
- **Mass séance.** Drop many files or a whole folder and every file is triaged: its spirit, confidence,
  size and SHA-256. "Take everything home" downloads one ZIP with the modern rendition of every
  resurrected file (buried files included) and a `manifest.json` / `manifest.csv` for your records.
- **Optional séance sounds,** synthesised in the browser and off by default: a low drone, the scrape of
  the planchette, a bell for YES and a knock for NO.

**Possession (living → dead)**

| Machine | Year | Limit Planchette works within |
| --- | --- | --- |
| ZX Spectrum (SCREEN$) | 1982 | 2 colours of one brightness per 8×8 cell: searches all 72 pairs per cell, then ordered dithering |
| Commodore 64 (Koala Painter) | 1984 | One background + 3 colours per 4×8 cell, double-wide pixels |
| Amiga (IFF ILBM, HAM6) | 1985 | 16 median-cut base colours; other pixels change one RGB component of their neighbour |
| Macintosh (MacPaint) | 1984 | 1-bit 576×720 page with Atkinson dithering |
| IBM PC VGA (PCX) | 1987 | One 256-colour palette, Floyd–Steinberg |
| BBS (ANSI art + SAUCE) | 1990 | 80 columns, 16 colours, half-block characters |
| WordStar 4 · Microsoft Write | 1987 · 1992 | `**bold**` and `*italic*` become print codes or formatting pages |
| IBM System/360 (punched cards) | 1964 | 72 columns of EBCDIC, sequence numbers in 73–80 |
| dBase III | 1984 | Typed fixed-width fields, 10-character names |
| Usenet (uuencode) | 1993 | Any file, 45 bytes per line |

Every possessed file is **decoded again by Planchette's own decoder** before you see it, and that
decoded file is what the preview shows. A resurrected picture can also be passed on to the other
machines ("transmigration"): for example, a C64 picture redrawn for the ZX Spectrum.

## The spirits (supported dead formats)

| Format | Lived | What Planchette decodes |
| --- | --- | --- |
| Text in a lost encoding | 1963– | EBCDIC (CP037) incl. 80-column punched-card decks, Mac OS Roman, CP437 |
| WordStar | 1978–1999 | High-bit word ends, soft returns, ^B ^S ^Y ^X toggles, dot commands, WS5 header |
| Lotus 1-2-3 (.WK1 / .WKS) | 1983–2013 | BOF/RANGE/INTEGER/NUMBER/LABEL/FORMULA records, cached formula results, label alignment |
| dBase / FoxPro (.DBF) | 1980–2000 | C N F L D I B Y M G fields, CP437/ANSI, deleted "ghost" records |
| uuencode | 1980–2000 | `begin` / `begin-base64` blocks inside any text |
| ANSI art (BBS) | 1981–1997 | ANSI.SYS cursor + SGR emulation, CP437, SAUCE, iCE colours |
| ZX Spectrum SCREEN$ | 1982–1992 | Interleaved thirds, attributes, BRIGHT, animated FLASH, +3DOS header |
| MacPaint | 1984–1998 | PackBits scanlines, MacBinary wrapper |
| Koala Painter (C64) | 1984–1994 | Multicolour bitmap, screen/colour RAM, VIC-II palette |
| PC Paintbrush (PCX) | 1985–2000 | Mono, CGA, EGA planar, VGA 256, 24/32-bit |
| Amiga IFF ILBM / PBM | 1985–1996 | Bitplanes, ByteRun1, EHB, HAM6/HAM8, masks, chunky PBM |
| Microsoft Write (.WRI) | 1985–1995 | Bold/italic/underline from formatting pages, picture placeholders |
| Windows Cardfile (.CRD) | 1985–1995 | MGC & RRG cards with titles, text and pictures |
| BinHex 4.0 (.HQX) | 1985–2001 | 6-bit decoding, 0x90 RLE, three CRCs, both forks |
| X BitMap (XBM) | 1985–2006 | X10 and X11 C arrays |
| Netpbm | 1988– | P1–P6, comments, 16-bit samples |

Each spirit has an **original sample file** painted by `scripts/make-samples.ts` with Planchette's own
encoders, and the spirit card's portrait is that file decoded live. The three "living" samples
(a PNG, a letter, a CSV) are generated the same way. Nothing is copied from third parties.

## For archivists and agents: CLI and MCP server

The same engine runs outside the browser.

```bash
npm run planchette -- identify ./old-disks            # spirit, confidence, size, SHA-256 per file
npm run planchette -- resurrect ./old-disks --out rescued   # modern exports + manifest.json
npm run planchette -- possess photo.png --to zx,koala,ham   # PNG/TXT/CSV → dead formats, verified
npm run mcp                                           # stdio MCP server
```

The **Planchette MCP server** (`tools/mcp-server.ts`) gives any MCP client, Kiro included, five
tools:

- `list_spirits`
- `identify_file`
- `xray_file`
- `resurrect_file`, which returns the document text so the agent can read it
- `possess_file`

The first three are read-only and auto-approved. Inside this repo, Kiro's `format-archaeologist`
agent uses them to check real files while it adds a new format.

## How it works

```mermaid
flowchart LR
  F[Dropped file] --> S{15 sniffers score the bytes}
  S -->|a spirit answers| D[Decode → resurrection + byte regions]
  D --> R[Era renderer, death certificate, X-ray, exports]
  S -->|nobody answers| L{Living? PNG/JPEG/GIF/WebP, UTF-8 text, CSV}
  L -->|yes: ALIVE| P[Quantise under each machine's limits → encoders]
  P --> V[Decode the result again to prove it]
  V --> G[Possession gallery: preview, download, hold a séance for it]
```

| Folder | Contents |
| --- | --- |
| `src/core` | Bounds-checked `ByteReader`, PackBits, CRC-16, CP437/EBCDIC tables, `holdPlanchette()`, exporters |
| `src/formats` | One decoder per dead format |
| `src/encoders` | One encoder per format, used by tests, the sample painter and possession |
| `src/possess` | Resizing, median cut, Floyd–Steinberg, Atkinson, Bayer, and one constraint solver per machine |
| `src/ui` | Spirit board, renderers, certificate, X-ray, spirit cards, possession gallery, mass séance, sound (no framework) |
| `tools` | Node PNG codec, CLI, MCP server, shared conversion and manifest code |

### Tested like it matters

Every format has both a decoder and an encoder, so **property-based tests** (fast-check) can generate
thousands of random pictures, tables, documents and archives, encode them into the dead format, and
require them to come back exactly. Possession has its own properties: no 8×8 Spectrum cell ever has
more than two colours, no C64 cell more than four, MacPaint pages are pure 1-bit, and CSV tables
survive the trip into dBase with their types. Random noise, bit flips and truncated samples are
thrown at every decoder to prove it never crashes.

```bash
npm test               # 98 unit, golden, property-based and MCP end-to-end tests
npm run samples:check  # the committed corpus matches the encoders
npm run check:privacy  # no network APIs in the decoding engine
npm run verify         # all of the above + typecheck + build
```

## Run it

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # static site in dist/
```

Requires Node 20+. `.github/workflows/deploy.yml` deploys to GitHub Pages on every push to `main`.
Set **Settings → Pages → Source** to **GitHub Actions**.

## Kiro

The `.kiro/` directory holds the project's Kiro configuration:

| Kind | Files | Purpose |
| --- | --- | --- |
| Steering | `product.md`, `tech.md`, `structure.md` (always); `format-handlers.md` (fileMatch: decoders, encoders, tests); `design-system.md` (fileMatch: UI and CSS) | Product principles (privacy, never crash on a corpse, both directions), stack rules, the 7-step checklist for adding a format, design tokens |
| Specs | `planchette-engine`, `format-necropolis`, `planchette-ui`, `possession`, `planchette-mcp`, `mass-seance`, `lotus-123-resurrection` | EARS requirements, designs whose **correctness properties** map to fast-check tests, and task lists. The Lotus 1-2-3 spec is written but not yet built |
| Hooks | `test-on-save`, `possession-proof`, `tools-on-save`, `samples-in-sync`, `spirit-review`, `privacy-guard`, `typecheck-on-stop` | Re-run properties when decoders, quantisers or the MCP/CLI layer change, keep the corpus in sync, have the agent review a changed format, block network APIs, typecheck when the agent stops |
| Custom agents | `format-archaeologist`, `planchette-critic` | One adds a new spirit end to end, checking real files with the Planchette MCP tools. The other reviews the UI in a real browser through Playwright MCP |
| MCP | `.kiro/settings/mcp.json` | **Planchette's own MCP server**, which lets Kiro read and write dead formats; Playwright (visual and accessibility review); Fetch (archived format specifications) |

See [docs/SUBMISSION.md](docs/SUBMISSION.md) for the full write-up.

## Third-party code and assets

Dependencies come from npm: Vite, TypeScript, Vitest, fast-check and tsx for development, plus
self-hosted fonts from Fontsource (IM Fell English, Spectral and VT323, all under the SIL Open Font
License). There is no other pre-existing code. All samples and artwork are original and generated by
`scripts/make-samples.ts`. Format and machine names belong to their owners and appear only to
describe compatibility.

## License

[MIT](LICENSE)
