/**
 * Shared Node layer for the CLI and the MCP server: walk folders, hold séances, write modern exports
 * and a preservation manifest with SHA-256 checksums.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { safeFileName } from '../src/core/filename';
import { ansiToHtml, ansiToText, cardsToJson, cardsToText, tableToCsv, tableToJson, textToHtml, textToMarkdown } from '../src/core/exporters';
import { holdPlanchette } from '../src/core/seance';
import type { Bytes, Revived } from '../src/core/types';
import { HANDLERS } from '../src/formats/registry';
import { TARGETS, classifyLiving, possess, targetsFor, type LivingInput } from '../src/possess/index';
import { decodePng, encodePng } from './png';

export const VERSION = '1.0.0';

export const sha256 = (data: Bytes): string => createHash('sha256').update(data).digest('hex');

/** Expand files and folders (recursively, skipping dot-files) into a sorted list of file paths. */
export function walk(paths: string[]): string[] {
  const out: string[] = [];
  const visit = (p: string) => {
    const s = statSync(p);
    if (s.isDirectory()) {
      for (const name of readdirSync(p).sort()) if (!name.startsWith('.')) visit(join(p, name));
    } else if (s.isFile()) out.push(p);
  };
  for (const p of paths) visit(resolve(p));
  return out;
}

const stem = (name: string) => safeFileName(basename(name)).replace(/\.[^.]+$/, '') || 'file';
const utf8 = (s: string) => new TextEncoder().encode(s);

export interface ExportFile {
  name: string;
  data: Bytes;
}

/** Modern renditions of a resurrected result (same choices as the browser's export buttons). */
export function exportsFor(r: Revived, base: string): ExportFile[] {
  switch (r.kind) {
    case 'image':
      return [{ name: `${base}.png`, data: encodePng({ width: r.width, height: r.height, data: r.rgba }) }];
    case 'text': {
      const files = [
        { name: `${base}.txt`, data: utf8(r.text) },
        { name: `${base}.html`, data: utf8(textToHtml(r, base)) },
      ];
      if (r.runs?.some((x) => x.bold || x.italic || x.underline || x.strike)) files.push({ name: `${base}.md`, data: utf8(textToMarkdown(r)) });
      return files;
    }
    case 'table':
      return [
        { name: `${base}.csv`, data: utf8(tableToCsv(r)) },
        { name: `${base}.json`, data: utf8(tableToJson(r)) },
      ];
    case 'cards':
      return [
        { name: `${base}.txt`, data: utf8(cardsToText(r)) },
        { name: `${base}.json`, data: utf8(cardsToJson(r)) },
        ...r.cards.flatMap((c, i) => (c.picture ? [{ name: `${base}-card${i + 1}.png`, data: encodePng({ width: c.picture.width, height: c.picture.height, data: c.picture.rgba }) }] : [])),
      ];
    case 'ansi':
      return [
        { name: `${base}.txt`, data: utf8(ansiToText(r)) },
        { name: `${base}.html`, data: utf8(ansiToHtml(r, base)) },
      ];
    case 'container':
      return [];
  }
}

export interface Output {
  path: string;
  sha256: string;
  size: number;
}

export interface ManifestEntry {
  path: string;
  size: number;
  sha256: string;
  verdict: 'resurrected' | 'alive' | 'silent' | 'error';
  spirit?: string;
  format?: string;
  confidence?: number;
  living?: string;
  meta?: [string, string][];
  warnings?: string[];
  outputs: Output[];
  buried?: ManifestEntry[];
  error?: string;
}

function writeOut(dir: string, file: ExportFile): Output {
  const root = resolve(dir);
  const path = resolve(root, safeFileName(file.name));
  if (!path.startsWith(root + sep)) throw new Error(`Refusing to write ${file.name} outside ${root}.`);
  mkdirSync(root, { recursive: true });
  writeFileSync(path, file.data);
  return { path, sha256: sha256(file.data), size: file.data.length };
}

/** Hold a séance for one file and write its exports into `outDir`. Containers recurse (depth ≤ 3). */
export function resurrectBytes(bytes: Bytes, name: string, outDir: string, depth = 0, macType?: string): ManifestEntry {
  const entry: ManifestEntry = { path: name, size: bytes.length, sha256: sha256(bytes), verdict: 'silent', outputs: [] };
  try {
    const out = holdPlanchette(bytes, { filename: basename(name), ...(macType ? { macType } : {}) });
    if (!out.ok) {
      const living = classifyLiving(bytes, name);
      if (living) {
        entry.verdict = 'alive';
        entry.living = living.label;
      } else entry.error = out.reason;
      return entry;
    }
    entry.verdict = 'resurrected';
    entry.spirit = out.handler.id;
    entry.format = out.handler.name;
    entry.confidence = Math.round(out.confidence * 100) / 100;
    entry.meta = out.result.meta;
    entry.warnings = out.result.warnings;
    const base = stem(name);
    entry.outputs = exportsFor(out.result.revived, base).map((f) => writeOut(outDir, f));
    const r = out.result.revived;
    if (r.kind === 'container' && depth < 3) {
      const buriedDir = join(outDir, `${base}.buried`);
      entry.buried = r.entries.map((e) => {
        const raw = writeOut(buriedDir, { name: e.name, data: e.bytes });
        const child = resurrectBytes(e.bytes, e.name, buriedDir, depth + 1, e.macType);
        child.path = raw.path;
        return child;
      });
    }
  } catch (e) {
    entry.verdict = 'error';
    entry.error = e instanceof Error ? e.message : String(e);
  }
  return entry;
}

export interface Manifest {
  tool: string;
  version: string;
  created: string;
  outDir: string;
  files: ManifestEntry[];
}

/** Resurrect every file under `paths`, mirroring each into its own folder, and write manifest.json. */
export function resurrectPaths(paths: string[], outDir: string): Manifest {
  const root = resolve(outDir);
  const files = walk(paths).map((p) => {
    let bytes: Bytes;
    try {
      bytes = new Uint8Array(readFileSync(p));
    } catch (e) {
      return { path: p, size: 0, sha256: '', verdict: 'error' as const, outputs: [], error: e instanceof Error ? e.message : String(e) };
    }
    const entry = resurrectBytes(bytes, basename(p), join(root, stem(p)));
    entry.path = p;
    return entry;
  });
  const manifest: Manifest = { tool: 'planchette', version: VERSION, created: new Date().toISOString(), outDir: root, files };
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

/** Read a living file from disk into a possession input. Images must be PNG outside the browser. */
export function livingInputFromFile(path: string): LivingInput {
  const bytes = new Uint8Array(readFileSync(path));
  const name = basename(path);
  const living = classifyLiving(bytes, name);
  if (!living) throw new Error(`${name} is not a living file Planchette can possess (PNG, text or CSV).`);
  if (living.kind === 'image') {
    if (!(bytes[0] === 0x89 && bytes[1] === 0x50)) {
      throw new Error(`${name} is ${living.label}. Outside the browser only PNG images can be possessed; the web app also takes JPEG, GIF and WebP.`);
    }
    const png = decodePng(bytes);
    return { kind: 'image', name, rgba: png, bytes };
  }
  return { kind: living.kind, name, text: new TextDecoder().decode(bytes), bytes };
}

export interface PossessionOutput extends Output {
  target: string;
  format: string;
  machine: string;
}

/** Possess a living file into the given targets (all applicable ones when empty). */
export function possessFile(path: string, targetIds: string[], outDir?: string): PossessionOutput[] {
  const input = livingInputFromFile(path);
  const dir = resolve(outDir ?? join(dirname(path), `${stem(path)}.possessed`));
  const available = targetsFor(input);
  const chosen = targetIds.length ? targetIds.map((id) => {
    const t = TARGETS.find((x) => x.id === id);
    if (!t) throw new Error(`Unknown possession target "${id}". Choose from: ${TARGETS.map((x) => x.id).join(', ')}.`);
    if (!available.includes(t)) throw new Error(`${t.format} cannot possess ${input.kind} files.`);
    return t;
  }) : available;
  return chosen.map((t) => {
    const out = possess(t, input);
    return { ...writeOut(dir, { name: out.fileName, data: out.bytes }), target: t.id, format: t.format, machine: `${t.machine} (${t.year})` };
  });
}

export function spiritsSummary(): string {
  const lines = ['Dead formats Planchette can resurrect:'];
  for (const h of HANDLERS) lines.push(`  ${h.id.padEnd(12)} ${h.name} (${h.born}–${h.died}) .${h.extensions.join(' .')}`);
  lines.push('', 'Possession targets (living → dead):');
  for (const t of TARGETS) lines.push(`  ${t.id.padEnd(12)} ${t.format}, ${t.machine} ${t.year}: accepts ${t.accepts.join('/')}`);
  return lines.join('\n');
}
