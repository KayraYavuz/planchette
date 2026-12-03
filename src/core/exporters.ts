import { CP437 } from './codepages';
import type { AnsiResult, CardsResult, Cell, TableResult, TextResult } from './types';

/** VGA text-mode palette (index order: black, blue, green, cyan, red, magenta, brown, light grey, …). */
export const VGA_PALETTE = [
  '#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa',
  '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff',
];

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function csvCell(v: Cell): string {
  if (v === null) return '';
  const s = typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180 CSV. Deleted ("ghost") rows are included with a `_deleted` column when requested. */
export function tableToCsv(t: TableResult, includeDeleted = true): string {
  const header = t.columns.map((c) => c.name);
  const withFlag = includeDeleted && t.deleted?.some(Boolean);
  if (withFlag) header.push('_deleted');
  const lines = [header.map(csvCell).join(',')];
  t.rows.forEach((row, i) => {
    const ghost = t.deleted?.[i] ?? false;
    if (ghost && !includeDeleted) return;
    const cells = row.map(csvCell);
    if (withFlag) cells.push(ghost ? 'TRUE' : 'FALSE');
    lines.push(cells.join(','));
  });
  return lines.join('\r\n') + '\r\n';
}

export function tableToJson(t: TableResult): string {
  const records = t.rows.map((row, i) => {
    const o: Record<string, Cell> = {};
    t.columns.forEach((c, k) => (o[c.name] = row[k] ?? null));
    if (t.deleted?.[i]) o._deleted = true;
    return o;
  });
  return JSON.stringify(records, null, 2);
}

const PAGE_STYLE =
  'body{font-family:Georgia,serif;max-width:46rem;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#222}' +
  'pre{white-space:pre-wrap;font-family:inherit}';

export function textToHtml(t: TextResult, title: string): string {
  const runs = t.runs ?? [{ text: t.text }];
  const body = runs
    .map((r) => {
      let s = escapeHtml(r.text);
      if (r.bold) s = `<b>${s}</b>`;
      if (r.italic) s = `<i>${s}</i>`;
      if (r.underline) s = `<u>${s}</u>`;
      if (r.strike) s = `<s>${s}</s>`;
      return s;
    })
    .join('');
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${PAGE_STYLE}</style></head>\n<body><pre>${body}</pre>\n<!-- Resurrected by Planchette -->\n</body></html>\n`;
}

export function textToMarkdown(t: TextResult): string {
  const runs = t.runs ?? [{ text: t.text }];
  return runs
    .map((r) => {
      if (!r.text.trim()) return r.text;
      // Keep whitespace outside the markers so Markdown parses them.
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!;
      let s = m[2]!.replace(/([*_`~])/g, '\\$1');
      if (r.bold) s = `**${s}**`;
      if (r.italic) s = `*${s}*`;
      if (r.strike) s = `~~${s}~~`;
      if (r.underline) s = `<u>${s}</u>`;
      return m[1] + s + m[3];
    })
    .join('');
}

export function cardsToText(c: CardsResult): string {
  return c.cards.map((card) => `${card.title}\n${'='.repeat(Math.max(3, card.title.length))}\n${card.body}\n`).join('\n');
}

export function cardsToJson(c: CardsResult): string {
  return JSON.stringify(
    c.cards.map((card) => ({ title: card.title, body: card.body, hasPicture: !!card.picture })),
    null,
    2,
  );
}

/** UTF-8 text rendition of an ANSI grid (colours dropped). */
export function ansiToText(a: AnsiResult): string {
  const lines: string[] = [];
  for (let y = 0; y < a.rows; y++) {
    let line = '';
    for (let x = 0; x < a.columns; x++) line += CP437[a.chars[y * a.columns + x]!]!;
    lines.push(line.trimEnd());
  }
  return lines.join('\n') + '\n';
}

/** Standalone HTML rendition of an ANSI grid with colours, using runs of identical attributes. */
export function ansiToHtml(a: AnsiResult, title: string): string {
  const rows: string[] = [];
  for (let y = 0; y < a.rows; y++) {
    let row = '';
    let run = '';
    let key = -1;
    const flush = () => {
      if (run) row += `<span style="color:${VGA_PALETTE[key & 15]};background:${VGA_PALETTE[key >> 4]}">${escapeHtml(run)}</span>`;
      run = '';
    };
    for (let x = 0; x < a.columns; x++) {
      const i = y * a.columns + x;
      const k = (a.bg[i]! << 4) | a.fg[i]!;
      if (k !== key) {
        flush();
        key = k;
      }
      run += CP437[a.chars[i]!]!;
    }
    flush();
    rows.push(row);
  }
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{background:#000;margin:2rem}pre{font:16px/1 "Cascadia Mono",Consolas,Menlo,monospace;letter-spacing:0}</style></head>\n<body><pre>${rows.join('\n')}</pre></body></html>\n`;
}
