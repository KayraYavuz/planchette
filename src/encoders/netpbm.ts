import { latin1Bytes } from './util';

export interface NetpbmImage {
  kind: 1 | 2 | 3 | 4 | 5 | 6;
  width: number;
  height: number;
  /** One value per sample: bits for P1/P4, grey for P2/P5, RGB triples for P3/P6. */
  samples: ArrayLike<number>;
  maxval?: number;
  comment?: string;
}

export function encodeNetpbm(img: NetpbmImage): Uint8Array {
  const { kind, width, height, samples } = img;
  const maxval = img.maxval ?? 255;
  let header = `P${kind}\n`;
  if (img.comment) header += `# ${img.comment}\n`;
  header += `${width} ${height}\n`;
  if (kind !== 1 && kind !== 4) header += `${maxval}\n`;
  const head = latin1Bytes(header);
  if (kind <= 3) {
    const perPixel = kind === 3 ? 3 : 1;
    const lines: string[] = [];
    for (let y = 0; y < height; y++) {
      const row: number[] = [];
      for (let i = 0; i < width * perPixel; i++) row.push(samples[y * width * perPixel + i]!);
      lines.push(row.join(kind === 1 ? '' : ' '));
    }
    const body = latin1Bytes(lines.join('\n') + '\n');
    const out = new Uint8Array(head.length + body.length);
    out.set(head);
    out.set(body, head.length);
    return out;
  }
  let body: Uint8Array;
  if (kind === 4) {
    const rowBytes = Math.ceil(width / 8);
    body = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (samples[y * width + x]) body[y * rowBytes + (x >> 3)]! |= 0x80 >> (x & 7);
  } else {
    const n = width * height * (kind === 6 ? 3 : 1);
    const wide = maxval > 255;
    body = new Uint8Array(n * (wide ? 2 : 1));
    for (let i = 0; i < n; i++) {
      if (wide) {
        body[i * 2] = samples[i]! >> 8;
        body[i * 2 + 1] = samples[i]! & 255;
      } else body[i] = samples[i]!;
    }
  }
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}
