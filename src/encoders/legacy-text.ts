import { encodeEbcdic } from '../core/codepages';

/** Encode lines as a deck of 80-column EBCDIC punched-card records (no line terminators). */
export function encodePunchedCards(lines: string[]): Uint8Array {
  const out = new Uint8Array(lines.length * 80);
  lines.forEach((line, i) => out.set(encodeEbcdic(line.slice(0, 80).padEnd(80)), i * 80));
  return out;
}
