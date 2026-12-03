/**
 * File names found inside dead files (BinHex, uuencode) are untrusted: a crafted archive could name
 * a buried file "../../.bashrc". Everything that writes a name to disk or into a ZIP goes through here.
 */

/** A single, harmless file name: no directories, no control characters, no leading dots. */
export function safeFileName(name: string, fallback = 'file'): string {
  const last = name.split(/[\\/:]/).pop() ?? '';
  const cleaned = last
    .replace(/[\x00-\x1f\x7f<>"|?*]/g, '_')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '')
    .slice(0, 120);
  return cleaned || fallback;
}

/** A relative path for a ZIP entry: every segment made safe, "." and ".." removed. */
export function safeRelativePath(path: string, fallback = 'file'): string {
  const segments = path
    .split(/[\\/]+/)
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => safeFileName(s, '_'));
  return segments.join('/') || fallback;
}
