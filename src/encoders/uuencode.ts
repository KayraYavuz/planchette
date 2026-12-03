const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const enc = (v: number) => (v === 0 ? '`' : String.fromCharCode(v + 32));

/** Classic uuencode: 45 bytes per line, '`' for zero. */
export function uuencodeText(name: string, data: Uint8Array, mode = '644'): string {
  const lines = [`begin ${mode} ${name}`];
  for (let i = 0; i < data.length; i += 45) {
    const chunk = data.subarray(i, i + 45);
    let line = enc(chunk.length);
    for (let k = 0; k < chunk.length; k += 3) {
      const a = chunk[k]!;
      const b = chunk[k + 1] ?? 0;
      const c = chunk[k + 2] ?? 0;
      line += enc(a >> 2) + enc(((a << 4) | (b >> 4)) & 63) + enc(((b << 2) | (c >> 6)) & 63) + enc(c & 63);
    }
    lines.push(line);
  }
  lines.push('`', 'end');
  return lines.join('\n') + '\n';
}

/** "begin-base64" variant produced by `uuencode -m`. */
export function base64BlockText(name: string, data: Uint8Array, mode = '644'): string {
  let b64 = '';
  for (let i = 0; i < data.length; i += 3) {
    const a = data[i]!;
    const b = data[i + 1];
    const c = data[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    b64 += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (b === undefined ? '=' : B64[(n >> 6) & 63]!) + (c === undefined ? '=' : B64[n & 63]!);
  }
  const lines = [`begin-base64 ${mode} ${name}`];
  for (let i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76));
  lines.push('====');
  return lines.join('\n') + '\n';
}
