import { formatBytes } from '../core/bytes';
import { holdPlanchette } from '../core/seance';
import type { Bytes } from '../core/types';
import { zip, type ZipEntry } from '../core/zip';
import { classifyLiving } from '../possess/index';
import { baseName, download, h } from './dom';
import { exportFiles } from './export-files';

export interface IncomingFile {
  /** Path inside a dropped folder, or the bare file name. */
  path: string;
  file: File;
}

/** Collect files from a drop, walking folders recursively. */
export async function filesFromDrop(dt: DataTransfer): Promise<IncomingFile[]> {
  const out: IncomingFile[] = [];
  const entries = [...dt.items].map((i) => (typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() : null));
  if (entries.some((e) => e?.isDirectory)) {
    const visit = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
      if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        if (!entry.name.startsWith('.')) out.push({ path: prefix + entry.name, file });
      } else if (entry.isDirectory) {
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        let batch: FileSystemEntry[];
        do {
          batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
          for (const child of batch) await visit(child, `${prefix}${entry.name}/`);
        } while (batch.length);
      }
    };
    for (const e of entries) if (e) await visit(e, '');
  } else {
    for (const file of dt.files) out.push({ path: file.name, file });
  }
  return out;
}

async function sha256Hex(bytes: Bytes): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Row {
  path: string;
  size: number;
  sha256: string;
  verdict: 'resurrected' | 'alive' | 'silent';
  spirit: string;
  confidence: number | null;
  outputs: string[];
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The mass séance: triage many files at once and take everything home in one ZIP.
 * `onOpen` opens a single file in the normal séance.
 */
export function massSeance(files: IncomingFile[], onOpen: (name: string, bytes: Bytes) => void): HTMLElement {
  const tbody = h('tbody');
  const progress = h('p', { class: 'lede', 'aria-live': 'polite' }, `Consulting the spirits about ${files.length} files…`);
  const takeHome = h('button', { type: 'button', class: 'button button-primary', disabled: true }, 'Take everything home (ZIP)');
  const status = h('p', { class: 'hint', 'aria-live': 'polite' });
  const rows: Row[] = [];
  const zipEntries: ZipEntry[] = [];

  void (async () => {
    let done = 0;
    for (const { path, file } of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const out = holdPlanchette(bytes, { filename: file.name });
      const living = out.ok ? null : classifyLiving(bytes, file.name);
      const row: Row = {
        path,
        size: bytes.length,
        sha256: await sha256Hex(bytes),
        verdict: out.ok ? 'resurrected' : living ? 'alive' : 'silent',
        spirit: out.ok ? out.handler.name : living ? `alive: ${living.label}` : 'no spirit answered',
        confidence: out.ok ? out.confidence : null,
        outputs: [],
      };
      if (out.ok) {
        const folder = path.replace(/\.[^./]+$/, '');
        for (const f of await exportFiles(out.result.revived, baseName(file.name))) {
          const name = `${folder}/${f.name}`;
          zipEntries.push({ name, data: f.data });
          row.outputs.push(name);
        }
        const revived = out.result.revived;
        if (revived.kind === 'container') {
          // Resurrect what was buried, one level deep.
          for (const e of revived.entries) {
            const inner = holdPlanchette(e.bytes, { filename: e.name, ...(e.macType ? { macType: e.macType } : {}) });
            if (!inner.ok) continue;
            for (const f of await exportFiles(inner.result.revived, baseName(e.name))) {
              const name = `${folder}/buried/${f.name}`;
              zipEntries.push({ name, data: f.data });
              row.outputs.push(name);
            }
          }
        }
      }
      rows.push(row);
      tbody.append(
        h(
          'tr',
          { class: `verdict-${row.verdict}` },
          h('td', null, h('button', { type: 'button', class: 'link', onclick: () => onOpen(file.name, bytes) }, path)),
          h('td', null, row.spirit),
          h('td', { class: 'num' }, row.confidence === null ? '—' : `${Math.round(row.confidence * 100)}%`),
          h('td', { class: 'num' }, formatBytes(row.size)),
          h('td', { class: 'hash', title: row.sha256 }, `${row.sha256.slice(0, 12)}…`),
        ),
      );
      done++;
      progress.textContent = `Consulted ${done} of ${files.length} files…`;
      await pause();
    }
    const counts = { resurrected: 0, alive: 0, silent: 0 };
    for (const r of rows) counts[r.verdict]++;
    progress.textContent = `${counts.resurrected} resurrected, ${counts.alive} still alive, ${counts.silent} silent.`;
    takeHome.disabled = counts.resurrected === 0;
    takeHome.addEventListener('click', () => {
      const manifest = {
        tool: 'planchette',
        created: new Date().toISOString(),
        files: rows,
      };
      const csv = ['path,verdict,spirit,confidence,size,sha256', ...rows.map((r) => [r.path, r.verdict, r.spirit, r.confidence ?? '', r.size, r.sha256].map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','))].join('\r\n');
      const enc = new TextEncoder();
      const archive = zip([...zipEntries, { name: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)) }, { name: 'manifest.csv', data: enc.encode(csv + '\r\n') }]);
      download('planchette-seance.zip', new Blob([new Uint8Array(archive)], { type: 'application/zip' }), 'application/zip');
      status.textContent = `Downloaded planchette-seance.zip with ${zipEntries.length} resurrected files and two manifests.`;
    });
  })();

  return h(
    'div',
    { class: 'mass' },
    progress,
    h('div', { class: 'toolbar' }, takeHome),
    status,
    h(
      'div',
      { class: 'ledger-wrap', tabindex: 0, role: 'region', 'aria-label': 'Séance inventory' },
      h('table', { class: 'ledger inventory' }, h('thead', null, h('tr', null, ['File', 'Verdict', 'Sure', 'Size', 'SHA-256'].map((t) => h('th', { scope: 'col' }, t)))), tbody),
    ),
  );
}
