# Design: The séance interface

## Visual concept

A candle-lit séance table: aubergine velvet background, a walnut spirit board with gilt lettering,
parchment certificates. One bold element (the board); everything else stays quiet. Tokens live in
`src/styles/tokens.css` and are summarised in the `design-system` steering file.

## Layout

```
┌──────────────────────────────────────────────┐
│ Planchette (wordmark)  spirits · possess · how │
├──────────────────────────────────────────────┤
│        [ spirit board = drop zone ]           │
│    YES   prompt + Choose a file    NO        │
│       A B C … M   /   N O P … Z              │
│            1 2 3 … 0      planchette         │
│               GOOD BYE                        │
├──────────────────────────────────────────────┤
│ <name> has returned                           │
│ ┌───────────── stage ─────────┐ ┌─certificate┐│
│ │ costume-specific renderer   │ │ history    ││
│ └─────────────────────────────┘ │ exports    ││
│ X-ray: vitals, legend, hex    └────────────┘│
├──────────────────────────────────────────────┤
│ The spirits: cabinet cards with live portraits│
│ Possess the living: three living samples     │
│ How the séance works: I · II · III            │
└──────────────────────────────────────────────┘
```

## Components

| File | Role |
| --- | --- |
| `src/ui/board.ts` | SVG board, letter coordinates, planchette path animation, skip token |
| `src/ui/app.ts` | Orchestration: file input, drag & drop, samples, nested séances, certificate |
| `src/ui/render.ts` | Renderers per `Revived` kind + export actions; ANSI canvas painter |
| `src/ui/X-ray.ts` | Vitals, legend and paged hex dump |
| `src/ui/dom.ts` | `h()` helper (text-only children), downloads, reduced-motion check |

## Accessibility

- Planchette and board are `aria-hidden`; an `aria-live` region announces the spelled word.
- Result title receives focus after each séance; every control is a native button/input/select.
- Focus ring uses the spirit-mist colour with a velvet gap for contrast on all surfaces.

## Correctness properties

- Decoded strings only enter the DOM through `document.createTextNode` (enforced by `h()`).
- The privacy hook (`scripts/hooks/privacy-check.mjs`) fails if network APIs appear in `src/core` or `src/formats`.
