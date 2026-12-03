/**
 * Encode a 160 × 200 multicolour picture of C64 colour indices as a Koala Painter file.
 * Each 4 × 8 cell may use the background plus at most three other colours; extra colours are
 * mapped to the most frequent colours of the cell.
 */
export function encodeKoala(pixels: ArrayLike<number>, background: number): Uint8Array {
  const out = new Uint8Array(10003);
  out[0] = 0x00;
  out[1] = 0x60;
  const bitmap = 2;
  const screen = 8002;
  const colour = 9002;
  for (let cy = 0; cy < 25; cy++) {
    for (let cx = 0; cx < 40; cx++) {
      const counts = new Map<number, number>();
      for (let row = 0; row < 8; row++) {
        for (let px = 0; px < 4; px++) {
          const c = pixels[(cy * 8 + row) * 160 + cx * 4 + px]! & 15;
          if (c !== background) counts.set(c, (counts.get(c) ?? 0) + 1);
        }
      }
      const chosen = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
      while (chosen.length < 3) chosen.push(background === 0 ? 1 : 0);
      const cell = cy * 40 + cx;
      out[screen + cell] = (chosen[0]! << 4) | chosen[1]!;
      out[colour + cell] = chosen[2]!;
      const lookup = (c: number) => (c === background ? 0 : chosen.indexOf(c) >= 0 ? chosen.indexOf(c) + 1 : 1);
      for (let row = 0; row < 8; row++) {
        let byte = 0;
        for (let px = 0; px < 4; px++) {
          const c = pixels[(cy * 8 + row) * 160 + cx * 4 + px]! & 15;
          byte |= lookup(c) << (6 - px * 2);
        }
        out[bitmap + cell * 8 + row] = byte;
      }
    }
  }
  out[10002] = background & 15;
  return out;
}
