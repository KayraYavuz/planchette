# Implementation plan: Lotus 1-2-3 resurrection

- [ ] 1. Implement the WK1 record walker and sniffer in `src/formats/lotus-wk1.ts`
  - _Requirements: 1.1, 1.2_
- [ ] 2. Decode INTEGER, NUMBER, LABEL and FORMULA records into a sparse grid and a `table` result
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
- [ ] 3. Write the encoder in `src/encoders/lotus-wk1.ts`
  - [ ]* 3.1 Property test P1 (round trip) and P2 (formula cache) in `tests/roundtrip.test.ts`
  - _Requirements: 2.1–2.3_
- [ ] 4. Register the handler with its death certificate and regions
  - _Requirements: 3.1, 3.2_
- [ ] 5. Paint an original sample worksheet in `scripts/make-samples.ts` and add a golden test
  - _Requirements: 3.2_
