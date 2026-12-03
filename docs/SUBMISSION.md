# Kiroween 2026 submission kit: Planchette

Deadline: **December 4, 2026, 2:00 pm Pacific Time** (December 5, 01:00 in Türkiye, UTC+3). No extensions.

## 1. Checklist (from the official rules)

- [ ] Public GitHub repo, with `LICENSE` (MIT) detected in the About section
- [ ] `/.kiro` directory at the repo root and **not** in `.gitignore` (already true)
- [ ] Working app URL: enable GitHub Pages with Settings → Pages → Source = GitHub Actions, then push to `main`
- [ ] Demo video under 3 minutes, **public** on YouTube, with no copyrighted music and no third-party logos
- [ ] Category: **Resurrection**
- [ ] Text description (section 2 below)
- [ ] "How Kiro was used" write-up (section 3 below). **Complete it with your own real experience in Kiro**
- [ ] Optional bonus prizes: blog post (must mention Kiroween 2026), social post starting with `#KiroweenHackathon26`
- [ ] No login needed: judges just open the URL. Testing instructions are in section 4

## 2. Devpost text description

**Tagline:** A two-way séance for dead file formats.

### Inspiration
Every file format dies, but the files survive it. Attics, archives and backup CDs are full of
MacPaint drawings, WordStar manuscripts, dBase address books and Amiga pictures that no modern
computer can open. Meanwhile, the people who keep old machines alive have the opposite problem: they
want today's pictures and words on a ZX Spectrum, a C64 or a Mac Plus. We built a séance that talks
both ways.

### What it does
**Raise the dead.** Lay an old file on the spirit board. The planchette spells out what it is (PCX,
MACPAINT, ILBM, DBASE, EBCDIC…), then Planchette decodes it entirely in your browser into PNG, CSV,
HTML, Markdown or text.
- 15 dead formats: MacPaint, PCX, Amiga IFF (HAM6/HAM8, Extra Half-Brite), ZX Spectrum with animated
  FLASH, Koala Painter, Netpbm, XBM, Microsoft Write, WordStar, Windows Cardfile, dBase/FoxPro, ANSI
  art with SAUCE, uuencode, BinHex 4.0, and EBCDIC / Mac Roman / CP437 text.
- Identification by content, with fallback between decoders.
- A preview styled for each era, deleted dBase "ghost records", and nested séances (a PCX buried in
  a 1993 Usenet post, a MacPaint drawing inside BinHex).
- A death certificate (the format's history) and an X-ray (a colour-coded hex map) for every file.

**Possess the living.** Drop a modern photo, text or CSV and the planchette spells A-L-I-V-E. Planchette
then rewrites the file for dead machines, within their real limits:
- ZX Spectrum: two colours per 8×8 cell. A solver tries all 72 colour pairs per cell, then dithers.
- C64: one background and three colours per 4×8 cell.
- Amiga: Hold-And-Modify from 16 median-cut colours.
- MacPaint: Atkinson dithering.
- VGA PCX: 256 colours.
- ANSI art: 80 columns of half-blocks.
- Text: WordStar, Microsoft Write, or EBCDIC punched cards.
- CSV: a typed dBase III table.

Every possessed file is decoded again by Planchette's own decoder before you see it, so the preview
proves the file is real. Resurrected pictures can be passed between machines too: a C64 picture,
redrawn for the Spectrum.

Everything runs in the browser. Nothing is uploaded, and it works offline.

**A whole box of floppies at once.** Drop a folder and every file is triaged with its SHA-256. One ZIP
takes everything home: the modern rendition of every resurrected file, buried files included, plus
manifests.

**For archivists and agents.** A CLI (`identify`, `resurrect`, `possess`) handles batch rescues. A
**Planchette MCP server** gives Kiro and any other agent tools to identify, X-ray, resurrect and
possess dead files.

### How we built it
TypeScript and Vite, with no UI framework and no runtime dependencies besides self-hosted fonts. Each
dead format has both a decoder and an encoder. That pairing made property-based testing (fast-check)
the backbone of the project, and it is also what makes possession possible. Random images,
documents, tables and archives are encoded and must decode back exactly. Possessed files must obey
each machine's limits. Random noise and bit-flipped samples must never crash a decoder. All sample
files, dead and living, are original art painted by a script.

### Challenges
- Formats with no magic number (a Spectrum screen is just 6,912 bytes) need graded confidence, not
  yes/no detection.
- Constraint solving per machine: attribute clash on the Spectrum, per-cell colour budgets on the
  C64, and HAM's "change one channel of the previous pixel".
- EBCDIC detection: ASCII must never look like EBCDIC, and the other way round.
- Microsoft Write keeps formatting in separate 128-byte pages. Rebuilding bold/italic runs meant
  walking those pages.

### Accomplishments
- 15 formats decoded, 11 possession targets, a CLI and an MCP server, and 92 tests. They include property tests and a real MCP client that talks to the server over stdio.
- The spooky effects do real work. The planchette is the progress indicator. The spirit cards'
  portraits are the real sample files, decoded live. The X-ray teaches how file formats work.
- About 46 KB of gzipped JavaScript, and it works offline.

### What we learned
Writing the encoder alongside the decoder makes both trustworthy. Once both directions existed, the
reverse séance cost very little: possession is mostly the encoders we already had for testing, plus
one constraint solver per machine.

### What's next
Lotus 1-2-3 worksheets (spec already written in `.kiro/specs/lotus-123-resurrection`), Deluxe Paint
animations, Amiga MOD music, and possession into more machines (Atari ST, BBC Micro).

## 3. How Kiro was used (draft to complete)

> **Important:** the rules require the project to be built with Kiro, and judges score how well Kiro
> was used. The `.kiro/` directory below is real, working configuration. Before submitting, open the
> repo in Kiro, use these features for real, and replace every _[your experience]_ marker with what
> actually happened. One good option is to implement the ready-made `lotus-123-resurrection` spec
> with Kiro. Do not claim anything you did not do.

**Spec-driven development.** The project is split into seven specs (`planchette-engine`,
`format-necropolis`, `planchette-ui`, `possession`, `planchette-mcp`, `mass-seance`,
`lotus-123-resurrection`). Requirements are written in EARS
notation, and each design lists **correctness properties** that map one-to-one to fast-check tests
(P1–P15 in `format-necropolis/design.md`, P1–P7 in `possession/design.md`). _[your experience: how running the tasks in Kiro compared
with vibe coding]_

**Property-based testing.** We turned on PBT for every decoding requirement: a round-trip property per
format, plus robustness properties (arbitrary bytes, mutated samples, noise never mistaken for a
format). _[your experience: did PBT catch anything that unit tests would have missed?]_

**Steering.** `product.md`, `tech.md` and `structure.md` are always included.
`format-handlers.md` is included by fileMatch only when decoders, encoders or tests are open: it is
the 7-step checklist for adding a format. `design-system.md` is included by fileMatch for UI and CSS
files. _[your experience: which steering file changed Kiro's output the most]_

**Agent hooks.** `test-on-save` re-runs the tests when the engine, a decoder or an encoder changes.
`possession-proof` re-runs the possession properties when a quantiser changes. `tools-on-save` re-runs
the MCP and CLI tests, including a real MCP client over stdio.
`samples-in-sync` regenerates and compares the demo corpus. `spirit-review` asks the agent to
review a changed format against the checklist. `privacy-guard` fails if a network API appears in the
decoding engine. `typecheck-on-stop` typechecks when the agent stops. _[your experience]_

**Custom agents.** `format-archaeologist` researches a dead format and adds it end to end: spec,
decoder, encoder, property test, sample and registry entry. `planchette-critic` reviews the UI in a real
browser through Playwright MCP. _[your experience: which Kiro app you ran them in, IDE or CLI]_

**MCP.** We wrote our own **Planchette MCP server** (`tools/mcp-server.ts`, registered in
`.kiro/settings/mcp.json`). It gives Kiro five tools: `list_spirits`, `identify_file`, `xray_file`,
`resurrect_file` and `possess_file`. The read-only ones are auto-approved. With it, the agent can
open a legacy file in the middle of a conversation: read a WordStar manuscript, X-ray a broken PCX
while debugging a decoder, or check that a new decoder recognises real samples. The
`format-archaeologist` custom agent has `@planchette` in its tool list for exactly that. We also use
Playwright MCP for visual and accessibility review and Fetch for archived format specifications.
_[your experience: e.g. ask Kiro "what is in public/samples/haunts.dbf?" and describe what happened]_

**Kiro IDE vs CLI vs Web.** _[your experience]_

## 4. Testing instructions for judges

1. Open the live URL. No login is needed.
2. **Raise the dead.** Under **The spirits**, press **Summon a sample** on any card. Good ones to try:
   - *MacPaint*: a 1984 haunted house
   - *Amiga IFF*: a HAM6 crystal ball
   - *dBase*: deleted ghost records
   - *BinHex*: a container; press **Hold a séance for this file** to open the MacPaint inside
   - *uuencode*: a 1993 Usenet post
   - *Text in a lost encoding*: EBCDIC punched cards
3. **Possess the living.** Under **Possess the living**, try:
   - **Possess a photo**: one PNG becomes six dead machines' files
   - **Possess a letter**
   - **Possess a spreadsheet**

   Download any of them, or press **Hold a séance for it** to watch Planchette read its own creation.
4. On a resurrected picture, press **Possess it into other machines** on the death certificate.
5. Drop your own old file, any modern photo, text or CSV, or **a whole folder** for a mass séance, then press **Take everything home (ZIP)**.
6. Optional: turn on **Sound** in the header.
7. Optional, from the repo:
   - `npm run planchette -- resurrect public/samples --out rescued` writes everything with a manifest.
   - `npm run mcp` starts the MCP server.

Local run: `npm install && npm run dev`. Tests: `npm test`.

## 5. Demo video script (about 2:50)

| Time | Shot | Voice-over (suggested) |
| --- | --- | --- |
| 0:00–0:12 | Dusty floppy, then "Unknown file type" on a modern OS | "Every file format dies. The files don't." |
| 0:12–0:25 | Planchette home: the spirit board under candlelight | "Planchette is a séance for dead file formats, and it talks both ways." |
| 0:25–0:50 | Drop `haunted-house.mac`. The planchette spells M-A-C-P-A-I-N-T, then YES. Result and certificate | "Drop an old file and the spirits name it from its bytes. A 1984 MacPaint drawing, back as a PNG." |
| 0:50–1:10 | dBase ghost records, then the BinHex nested séance | "Deleted records still haunting a database. Archives inside archives." |
| 1:10–1:20 | X-ray hex map | "And an X-ray of every byte, so you can see why it could be read." |
| 1:20–1:50 | Drop `moonlit-pumpkins.png`. The planchette spells A-L-I-V-E, lands on NO. Possession gallery fills in | "But drop a living file, and the dead take it. The same photo, as a ZX Spectrum would draw it, a C64, an Amiga in Hold-And-Modify, a Mac with one bit per pixel." |
| 1:50–2:05 | Click **Hold a séance for it** on the Spectrum card: it resurrects, flashing | "Every possessed file is read back by our own decoders. These are real files." |
| 2:05–2:15 | Drop a folder: the inventory fills, then "Take everything home" | "A whole box of floppies? Drop the folder. Everything comes home in one ZIP, with checksums." |
| 2:15–2:35 | Kiro chat: "What is in haunts.dbf?" Kiro calls the Planchette MCP tool and reads the table | "And Kiro itself can now read dead files, through our own MCP server." |
| 2:35–2:42 | `npm test` passing, then specs and hooks in Kiro | "Ninety-two tests, built spec-first with Kiro." |
| 2:42–2:52 | Planchette on GOOD BYE | "Planchette. Speak with the files the future forgot." |

Tips: record at 1080p, keep the cursor slow, use no copyrighted music, and do not show third-party
logos or trademarks.

## 6. Bonus prizes (optional)

- **Blog post:** write it in your own words on a public platform. It must say it was written for the
  Kiroween 2026 hackathon.
- **Social Blitz:** the post must **start with** `#KiroweenHackathon26` and share your favourite thing
  about Kiro. The judges reward original thoughts over AI writing, so write it yourself.
