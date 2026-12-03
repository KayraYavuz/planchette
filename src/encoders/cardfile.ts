import { ByteWriter } from './util';

export interface CardInput {
  title: string;
  body: string;
  /** Optional monochrome picture: bits 1 = black. */
  picture?: { width: number; height: number; bits: ArrayLike<number> };
}

const latin = (s: string) => [...s].map((c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f));

/** Encode cards as a Windows 3.0 Cardfile ("MGC"). */
export function encodeCardfile(cards: CardInput[]): Uint8Array {
  const w = new ByteWriter();
  w.ascii('MGC').u16le(cards.length);
  const indexAt = w.length;
  w.zeros(cards.length * 52);
  cards.forEach((card, i) => {
    const offset = w.length;
    const at = indexAt + i * 52;
    w.setU32le(at + 6, offset);
    const title = latin(card.title).slice(0, 39);
    title.forEach((b, k) => w.set(at + 11 + k, b));
    if (card.picture) {
      const { width, height, bits } = card.picture;
      const rowBytes = ((width + 15) >> 4) << 1;
      const data = new Uint8Array(rowBytes * height).fill(0xff);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) if (bits[y * width + x]) data[y * rowBytes + (x >> 3)]! &= ~(0x80 >> (x & 7));
      }
      w.u16le(data.length).u16le(width).u16le(height).u16le(8).u16le(8).bytes(data);
    } else {
      w.u16le(0);
    }
    const body = latin(card.body.replace(/\n/g, '\r\n'));
    w.u16le(body.length).bytes(body);
  });
  return w.toBytes();
}
