/**
 * Possess living text and tables into dead document and database formats.
 */
import type { Cell, TextRun } from '../core/types';
import { encodeDbf, type DbfFieldSpec } from '../encoders/dbase';
import { encodePunchedCards } from '../encoders/legacy-text';
import { encodeWordStar } from '../encoders/wordstar';
import { encodeWrite } from '../encoders/write';

/** Strip accents and replace characters outside the given test with '?'. */
function fold(text: string, ok: (code: number) => boolean): string {
  return [...text.normalize('NFD').replace(/[̀-ͯ]/g, '')]
    .map((c) => {
      const code = c.charCodeAt(0);
      if (c === '\n' || c === '\t') return c;
      if (c === '‘' || c === '’') return "'";
      if (c === '“' || c === '”') return '"';
      if (c === '–' || c === '—') return '-';
      if (c === '…') return '...';
      return ok(code) ? c : '?';
    })
    .join('');
}

/** Normalise line endings, trailing spaces and runs of spaces. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((l) => l.replace(/ {2,}/g, ' ').replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Markdown-lite: **bold** and *italic* become formatted runs; everything else is plain. */
export function parseInline(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index) });
    runs.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2]!, italic: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.filter((r) => r.text.length);
}

export function possessWordStar(text: string, title: string): Uint8Array {
  const clean = tidyText(fold(text, (c) => c >= 0x20 && c < 0x7f))
    .split('\n')
    .map((l) => (l.startsWith('.') ? ` ${l}` : l))
    .join('\n');
  const header = fold(title, (c) => c >= 0x20 && c < 0x7f).toUpperCase().slice(0, 60);
  return encodeWordStar(parseInline(clean + '\n'), { margin: 64, dotCommands: ['.op', `.he ${header}`] });
}

export function possessWrite(text: string): Uint8Array {
  const clean = tidyText(fold(text, (c) => (c >= 0x20 && c < 0x7f) || (c >= 0xa0 && c <= 0xff)));
  return encodeWrite(parseInline(clean + '\n'));
}

/** Punch the text onto 80-column EBCDIC cards: 72 columns of text, sequence numbers in 73–80. */
export function possessPunchedCards(text: string): Uint8Array {
  const clean = tidyText(fold(text, (c) => c >= 0x20 && c < 0x7f)).replace(/\*\*|\*/g, '');
  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const w = word.slice(0, 72);
      if (line && line.length + 1 + w.length > 72) {
        lines.push(line);
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    lines.push(line);
  }
  const deck = lines.slice(0, 2000).map((l, i) => l.padEnd(72) + `PLAN${String((i + 1) * 10).padStart(4, '0')}`);
  return encodePunchedCards(deck);
}

/* ------------------------------------------------------------------ tables */

/** RFC 4180-style parser with delimiter auto-detection (comma, semicolon, tab). */
export function parseDelimited(text: string): string[][] {
  const sample = text.slice(0, 4096);
  const delim = [',', ';', '\t'].map((d) => [d, sample.split('\n')[0]!.split(d).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

/** dBase field names: A–Z, 0–9, _, at most 10 characters, starting with a letter, unique. */
export function fieldNames(headers: string[]): string[] {
  const used = new Set<string>();
  return headers.map((h, i) => {
    let base = h
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!/^[A-Z]/.test(base)) base = `F${base}`;
    if (base === 'F') base = `FIELD${i + 1}`;
    base = base.slice(0, 10);
    let name = base;
    for (let n = 2; used.has(name); n++) name = base.slice(0, 10 - String(n).length - 1) + '_' + n;
    used.add(name);
    return name;
  });
}

const NUMBER = /^-?\d+(\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BOOL = /^(true|false|yes|no|t|f|y|n)$/i;

export interface InferredTable {
  fields: DbfFieldSpec[];
  rows: Cell[][];
}

/** Infer dBase column types from string cells (first row is the header). */
export function inferTable(table: string[][]): InferredTable {
  const [header = [], ...body] = table;
  const width = Math.max(header.length, ...body.map((r) => r.length));
  const names = fieldNames(Array.from({ length: width }, (_, i) => header[i] ?? `FIELD${i + 1}`));
  const fields: DbfFieldSpec[] = [];
  const columns: ((v: string) => Cell)[] = [];
  for (let c = 0; c < width; c++) {
    const values = body.map((r) => (r[c] ?? '').trim()).filter((v) => v !== '');
    if (values.length && values.every((v) => NUMBER.test(v))) {
      const decimals = Math.min(6, Math.max(0, ...values.map((v) => (v.split('.')[1] ?? '').length)));
      const length = Math.min(19, Math.max(1, ...values.map((v) => Number(v).toFixed(decimals).length)));
      fields.push({ name: names[c]!, type: 'N', length, decimals });
      columns.push((v) => (v.trim() === '' ? null : Number(v)));
    } else if (values.length && values.every((v) => DATE.test(v))) {
      fields.push({ name: names[c]!, type: 'D', length: 8 });
      columns.push((v) => (v.trim() === '' ? null : v.trim()));
    } else if (values.length && values.every((v) => BOOL.test(v))) {
      fields.push({ name: names[c]!, type: 'L', length: 1 });
      columns.push((v) => (v.trim() === '' ? null : /^(true|yes|t|y)$/i.test(v.trim())));
    } else {
      const length = Math.min(254, Math.max(1, ...values.map((v) => v.length)));
      fields.push({ name: names[c]!, type: 'C', length });
      columns.push((v) => v.trim().slice(0, 254));
    }
  }
  const rows = body.map((r) => columns.map((f, c) => f(r[c] ?? '')));
  return { fields, rows };
}

export function possessDbf(csv: string, today: [number, number, number]): Uint8Array {
  const folded = csv.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '?');
  const { fields, rows } = inferTable(parseDelimited(folded));
  return encodeDbf({ fields, rows, updated: today, language: 0x03 });
}
