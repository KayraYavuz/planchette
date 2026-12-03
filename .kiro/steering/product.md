---
inclusion: always
---

# Product: Planchette

Planchette is a browser-based "digital séance" that **resurrects files trapped in dead formats**.
A user drops a file from an old floppy, a backup CD, a Usenet archive or a mainframe tape onto a
spirit board. Planchette identifies the format from its bytes, decodes it entirely client-side and hands
back something a modern computer can open (PNG, CSV, TXT, HTML, JSON).

The séance runs **both ways**: living files (photos, text, CSV) can be *possessed* into dead formats under
the real constraints of old machines (ZX Spectrum attribute clash, C64 colour cells, Amiga HAM, 1-bit
MacPaint, ANSI art, WordStar, dBase…), and every possessed file is proven by decoding it back.

Hackathon: **Kiroween 2026**, category **Resurrection** ("bring dead technology back to life").

Beyond single files: a **mass séance** triages whole folders with SHA-256 checksums and exports a ZIP
with manifests, and a CLI plus an MCP server bring the same engine to archivists and coding agents.

## Who it is for

- Families and individuals who find old files (MacPaint drawings, Write letters, dBase address books)
  and have no software left that opens them.
- Librarians, archivists and digital-preservation volunteers doing triage on legacy media.
- Retro-computing enthusiasts and researchers who want a quick, private, no-install viewer.
- Retro artists, demosceners and teachers who want modern images and text on real vintage machines.

## Product principles

1. **Privacy is sacred.** Files never leave the browser. No uploads, no analytics, no network calls
   during decoding. The app must work offline once loaded.
2. **Resurrect, then explain.** Every result comes with a "death certificate" (format history) and an
   "X-ray" (annotated hex map) so users learn *why* the file could be read.
3. **Never crash on a corpse.** Arbitrary or corrupt input must yield a friendly error, never an
   uncaught exception, hang or runaway allocation.
4. **Spooky, but usable.** The haunted theme is a costume over an accessible tool: keyboard operable,
   respects `prefers-reduced-motion`, readable contrast, real buttons and labels.
5. **Exports are modern and lossless where possible.** Pixels to PNG, tables to CSV/JSON, documents to
   TXT/HTML with formatting preserved.

## Tone of voice

Playful gothic copy ("The spirits have spoken", "Ghost records") but every message must still tell the
user exactly what happened and what to do next.
