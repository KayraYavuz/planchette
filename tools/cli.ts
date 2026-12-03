#!/usr/bin/env node
/**
 * Planchette on the command line.
 *
 *   npm run planchette -- identify <files or folders…> [--json]
 *   npm run planchette -- resurrect <files or folders…> [--out dir]
 *   npm run planchette -- possess <png|txt|csv> [--to zx,koala,…] [--out dir]
 *   npm run planchette -- spirits
 */
import { readFileSync } from 'node:fs';
import { basename, relative } from 'node:path';
import { holdPlanchette } from '../src/core/seance';
import { classifyLiving } from '../src/possess/index';
import { possessFile, resurrectPaths, sha256, spiritsSummary, walk, type ManifestEntry } from './convert';

function parse(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--') && key !== 'json') {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    } else positional.push(a);
  }
  return { command: positional[0], paths: positional.slice(1), flags };
}

const USAGE = `Planchette – a two-way séance for dead file formats

  planchette identify <files or folders…> [--json]
  planchette resurrect <files or folders…> [--out planchette-out]
  planchette possess <file.png|.txt|.csv> [--to zx,koala,ham,macpaint,pcx,ansi,wordstar,write,cards,dbase,uuencode] [--out dir]
  planchette spirits`;

/** Show paths relative to the current folder when they are inside it. */
function show(p: string): string {
  const r = relative(process.cwd(), p);
  return r.startsWith('..') ? p : r;
}

function row(cells: string[], widths: number[]): string {
  return cells.map((c, i) => c.slice(0, widths[i]).padEnd(widths[i]!)).join('  ');
}

function main(): number {
  const { command, paths, flags } = parse(process.argv.slice(2));
  if (!command || command === 'help' || flags.help) {
    console.log(USAGE);
    return 0;
  }
  if (command === 'spirits') {
    console.log(spiritsSummary());
    return 0;
  }
  if (!paths.length) {
    console.error(`${command} needs at least one file or folder.\n\n${USAGE}`);
    return 2;
  }
  if (command === 'identify') {
    const results = walk(paths).map((p) => {
      const bytes = new Uint8Array(readFileSync(p));
      const out = holdPlanchette(bytes, { filename: basename(p) });
      const living = out.ok ? null : classifyLiving(bytes, p);
      return {
        path: p,
        size: bytes.length,
        sha256: sha256(bytes),
        verdict: out.ok ? 'resurrectable' : living ? 'alive' : 'silent',
        spirit: out.ok ? out.handler.id : living ? living.label : null,
        confidence: out.ok ? Math.round(out.confidence * 100) / 100 : null,
      };
    });
    if (flags.json) console.log(JSON.stringify(results, null, 2));
    else {
      const w = [44, 13, 22, 5, 9, 16];
      console.log(row(['file', 'verdict', 'spirit', 'conf', 'bytes', 'sha256'], w));
      for (const r of results) console.log(row([show(r.path), r.verdict, r.spirit ?? '–', r.confidence === null ? '' : String(r.confidence), String(r.size), r.sha256.slice(0, 16)], w));
    }
    return 0;
  }
  if (command === 'resurrect') {
    const outDir = typeof flags.out === 'string' ? flags.out : 'planchette-out';
    const manifest = resurrectPaths(paths, outDir);
    const print = (e: ManifestEntry, indent = '') => {
      const what = e.verdict === 'resurrected' ? `${e.format} → ${e.outputs.map((o) => basename(o.path)).join(', ') || 'buried files'}` : e.verdict === 'alive' ? `still alive (${e.living}); try "possess"` : `${e.verdict}: ${e.error ?? ''}`;
      console.log(`${indent}${e.verdict === 'resurrected' ? '✓' : e.verdict === 'alive' ? '♥' : '✗'} ${basename(e.path)}  ${what}`);
      for (const b of e.buried ?? []) print(b, `${indent}    `);
    };
    manifest.files.forEach((e) => print(e));
    const ok = manifest.files.filter((f) => f.verdict === 'resurrected').length;
    console.log(`\n${ok} of ${manifest.files.length} files resurrected. Manifest: ${show(manifest.outDir)}/manifest.json`);
    return 0;
  }
  if (command === 'possess') {
    const targets = typeof flags.to === 'string' ? flags.to.split(',').map((s) => s.trim()).filter(Boolean) : [];
    let failed = 0;
    for (const p of paths) {
      try {
        for (const o of possessFile(p, targets, typeof flags.out === 'string' ? flags.out : undefined)) {
          console.log(`✓ ${basename(p)} → ${show(o.path)}  (${o.format}, ${o.machine}; read back and verified)`);
        }
      } catch (e) {
        failed++;
        console.error(`✗ ${basename(p)}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return failed ? 1 : 0;
  }
  console.error(`Unknown command "${command}".\n\n${USAGE}`);
  return 2;
}

process.exitCode = main();
