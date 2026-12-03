import type { Bytes } from './types';

/**
 * Code pages the browser's TextDecoder does not know about.
 */

/** IBM PC code page 437, upper half (0x80–0xFF). */
const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

/** CP437 glyphs for control codes 0x00–0x1F when shown as graphics (ANSI art, NFO files). */
const CP437_LOW_GLYPHS = '\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼';

export const CP437: readonly string[] = (() => {
  const t: string[] = [];
  for (let i = 0; i < 128; i++) t.push(i < 32 ? CP437_LOW_GLYPHS[i]! : i === 127 ? '⌂' : String.fromCharCode(i));
  for (const ch of CP437_HIGH) t.push(ch);
  t[0] = ' ';
  return t;
})();

/** Decode CP437 text. Control codes CR/LF/TAB/FF stay controls; other low codes become glyphs. */
export function decodeCp437(bytes: Bytes): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b === 0x0a || b === 0x0d || b === 0x09 || b === 0x0c) s += String.fromCharCode(b);
    else s += CP437[b]!;
  }
  return s;
}

let cp437Reverse: Map<string, number> | undefined;
/** Encode a string into CP437; unknown characters become '?'. */
export function encodeCp437(text: string): Bytes {
  if (!cp437Reverse) {
    cp437Reverse = new Map();
    CP437.forEach((ch, i) => {
      if (!cp437Reverse!.has(ch)) cp437Reverse!.set(ch, i);
    });
  }
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (ch.length === 1 && code < 0x80 && code !== 0x7f) out.push(code);
    else out.push(cp437Reverse.get(ch) ?? 0x3f);
  }
  return Uint8Array.from(out);
}

/**
 * IBM EBCDIC code page 037 (US/Canada) → Unicode. Control codes we care about map to
 * \t, \n, \r, \f; other controls map to U+FFFD so scoring can detect them.
 */
export const CP037: readonly string[] = (() => {
  const t: string[] = new Array(256).fill('�');
  t[0x05] = '\t';
  t[0x0c] = '\f';
  t[0x0d] = '\r';
  t[0x15] = '\n'; // NEL
  t[0x25] = '\n'; // LF
  const rows: [number, string][] = [
    [0x40, '  âäàáãåçñ¢.<(+|'],
    [0x50, '&éêëèíîïìß!$*);¬'],
    [0x60, '-/ÂÄÀÁÃÅÇÑ¦,%_>?'],
    [0x70, 'øÉÊËÈÍÎÏÌ`:#@\'="'],
    [0x80, 'Øabcdefghi«»ðýþ±'],
    [0x90, '°jklmnopqrªºæ¸Æ¤'],
    [0xa0, 'µ~stuvwxyz¡¿ÐÝÞ®'],
    [0xb0, '^£¥·©§¶¼½¾[]¯¨´×'],
    [0xc0, '{ABCDEFGHI­ôöòóõ'],
    [0xd0, '}JKLMNOPQR¹ûüùúÿ'],
    [0xe0, '\\÷STUVWXYZ²ÔÖÒÓÕ'],
    [0xf0, '0123456789³ÛÜÙÚ\u009f'],
  ];
  for (const [base, chars] of rows) {
    [...chars].forEach((ch, i) => {
      t[base + i] = ch;
    });
  }
  return t;
})();

export function decodeEbcdic(bytes: Bytes): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += CP037[bytes[i]!]!;
  return s;
}

let cp037Reverse: Map<string, number> | undefined;
export function encodeEbcdic(text: string): Bytes {
  if (!cp037Reverse) {
    cp037Reverse = new Map();
    CP037.forEach((ch, i) => {
      if (ch !== '�' && !cp037Reverse!.has(ch)) cp037Reverse!.set(ch, i);
    });
    cp037Reverse.set('\n', 0x25);
  }
  const out: number[] = [];
  for (const ch of text) out.push(cp037Reverse.get(ch) ?? 0x6f /* '?' */);
  return Uint8Array.from(out);
}

/** Decode with a WHATWG label (windows-1252, macintosh, …), falling back to Latin-1. */
export function decodeWith(label: string, bytes: Bytes): string {
  try {
    return new TextDecoder(label, { fatal: false }).decode(bytes);
  } catch {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
    return s;
  }
}
