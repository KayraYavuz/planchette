---
inclusion: fileMatch
fileMatchPattern: ["src/formats/**/*.ts", "src/encoders/**/*.ts", "tests/**/*.test.ts"]
---

# Writing a format handler (a "spirit")

Follow this checklist whenever you add or change a decoder.

1. **Identify cheaply.** `sniff(bytes, ctx)` must run in O(header) time and return a confidence in
   `[0, 1]`. Use magic numbers first (0.95–0.99), structural plausibility next (0.6–0.9), and file
   extension / Mac type code only as a tie-breaker (+0.05–0.2). Sniffers must never throw.
2. **Decode defensively.** Read through `ByteReader`; validate every count/offset before using it;
   call `assertImageSize(w, h)` before allocating. Throw `CorruptFileError` with a human sentence
   ("The PackBits stream ends before row 312") – that text is shown to users.
3. **Map the bytes.** Return `regions` that cover the meaningful parts of the file (header, palette,
   body, index, …). They power the X-ray view, so labels must be short and meaningful.
4. **Explain.** Fill `meta` with user-facing facts (dimensions, colours, records, encoding).
5. **Write the encoder** in `src/encoders/<id>.ts` (it may support a subset of the format) and add a
   round-trip property test. Add the format to the robustness property in
   `tests/robustness.test.ts` (automatic via the registry).
6. **Add a sample.** Paint something spooky in `scripts/make-samples.ts`, run `npm run samples`, and
   add a golden test.
7. **Register** the handler in `src/formats/registry.ts` with born/died years, origin, cause of death
   and an epitaph (≤ 90 characters, playful but accurate).

Reference: #[[file:src/core/types.ts]]
