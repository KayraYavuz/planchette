# Design: Lotus 1-2-3 resurrection

## Record walk

WK1 files are a flat sequence of little-endian records: `opcode u16, length u16, body[length]`,
ending with EOF (0x0001). Cell records share a prefix: `format u8, column u16, row u16`.

| Opcode | Name | Body after prefix |
| --- | --- | --- |
| 0x0000 | BOF | version u16 |
| 0x0006 | RANGE | start col/row, end col/row |
| 0x000D | INTEGER | i16 |
| 0x000E | NUMBER | IEEE double (8 bytes) |
| 0x000F | LABEL | NUL-terminated CP437 text with alignment prefix |
| 0x0010 | FORMULA | double result, u16 formula length, compiled formula |
| 0x0001 | EOF | – |

## Files

- `src/formats/lotus-wk1.ts` – handler (`id: 'lotus-wk1'`)
- `src/encoders/lotus-wk1.ts` – encoder for tests and the sample
- `scripts/make-samples.ts` – add `ledger-of-the-dead.wk1`

## Correctness properties

- **P1 Round trip:** a random sparse grid of integers, doubles and labels survives encode → decode. _Validates 2.1, 2.3._
- **P2 Formula cache:** formula records always surface their cached value. _Validates 2.2._
- **P3 Robustness:** arbitrary bytes never escape as anything but `CorruptFileError`. _Validates 1.2._
