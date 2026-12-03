import { latin1Bytes } from './util';

/** Encode a 1-bit bitmap (1 = ink) as X11 XBM C source. */
export function encodeXbm(name: string, width: number, height: number, bits: ArrayLike<number>, hot?: [number, number]): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const values: string[] = [];
  for (let y = 0; y < height; y++) {
    for (let bx = 0; bx < rowBytes; bx++) {
      let v = 0;
      for (let b = 0; b < 8; b++) {
        const x = bx * 8 + b;
        if (x < width && bits[y * width + x]) v |= 1 << b;
      }
      values.push(`0x${v.toString(16).padStart(2, '0')}`);
    }
  }
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += 12) lines.push('   ' + values.slice(i, i + 12).join(', '));
  let src = `#define ${name}_width ${width}\n#define ${name}_height ${height}\n`;
  if (hot) src += `#define ${name}_x_hot ${hot[0]}\n#define ${name}_y_hot ${hot[1]}\n`;
  src += `static unsigned char ${name}_bits[] = {\n${lines.join(',\n')}};\n`;
  return latin1Bytes(src);
}
