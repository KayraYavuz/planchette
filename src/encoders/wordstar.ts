import type { TextRun } from '../core/types';

export interface WordStarOptions {
  /** Soft-wrap column (WordStar's right margin). */
  margin?: number;
  /** Dot commands written at the top of the document, e.g. ['.op', '.he GHOST STORY']. */
  dotCommands?: string[];
}

const isLetter = (c: number) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);

/**
 * Encode runs as a WordStar 3/4 document: high bit on the last letter of every word, soft returns
 * (0x8D 0x0A) where the editor wrapped lines, and ^B / ^S / ^Y / ^X print toggles.
 */
export function encodeWordStar(runs: TextRun[], opts: WordStarOptions = {}): Uint8Array {
  const margin = opts.margin ?? 65;
  const out: number[] = [];
  for (const cmd of opts.dotCommands ?? []) {
    for (const ch of cmd) out.push(ch.charCodeAt(0));
    out.push(0x0d, 0x0a);
  }
  const state = { bold: false, italic: false, underline: false, strike: false };
  let column = 0;
  for (const run of runs) {
    const toggles: [keyof typeof state, number][] = [
      ['bold', 0x02],
      ['underline', 0x13],
      ['italic', 0x19],
      ['strike', 0x18],
    ];
    for (const [key, code] of toggles) {
      const want = !!run[key];
      if (want !== state[key]) {
        out.push(code);
        state[key] = want;
      }
    }
    const chars = [...run.text].map((c) => c.charCodeAt(0) & 0x7f);
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i]!;
      if (c === 0x0a) {
        out.push(0x0d, 0x0a);
        column = 0;
        continue;
      }
      if (c === 0x20 && column >= margin) {
        out.push(0x8d, 0x0a); // soft return replaces the space
        column = 0;
        continue;
      }
      const next = chars[i + 1];
      const endOfWord = isLetter(c) && (next === undefined || !isLetter(next));
      out.push(endOfWord ? c | 0x80 : c);
      column++;
    }
  }
  for (const [key, code] of [['bold', 0x02], ['underline', 0x13], ['italic', 0x19], ['strike', 0x18]] as const) {
    if (state[key]) out.push(code);
  }
  out.push(0x1a);
  return Uint8Array.from(out);
}
