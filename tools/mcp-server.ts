#!/usr/bin/env node
/**
 * Planchette MCP server: lets coding agents (Kiro, or any MCP client) identify, X-ray, resurrect and
 * possess files in dead formats. stdio transport; no network access.
 *
 *   npx tsx tools/mcp-server.ts
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { holdPlanchette } from '../src/core/seance';
import { TARGETS, classifyLiving } from '../src/possess/index';
import { VERSION, possessFile, resurrectBytes, sha256, spiritsSummary } from './convert';

type Content = { content: { type: 'text'; text: string }[]; isError?: boolean };

const reply = (summary: string, data?: unknown): Content => ({
  content: [{ type: 'text', text: summary }, ...(data === undefined ? [] : [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }])],
});
const fail = (message: string): Content => ({ content: [{ type: 'text', text: message }], isError: true });

function load(path: string): { abs: string; bytes: Uint8Array } {
  const abs = resolve(path);
  return { abs, bytes: new Uint8Array(readFileSync(abs)) };
}

function hexDump(bytes: Uint8Array, offset: number, length: number): string {
  const lines: string[] = [];
  for (let at = offset; at < Math.min(bytes.length, offset + length); at += 16) {
    const chunk = [...bytes.subarray(at, Math.min(at + 16, bytes.length))];
    lines.push(`${at.toString(16).padStart(8, '0')}  ${chunk.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47)}  ${chunk.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')}`);
  }
  return lines.join('\n');
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'planchette', version: VERSION });

  server.registerTool(
    'list_spirits',
    {
      title: 'List dead formats and possession targets',
      description: 'Lists every dead file format Planchette can resurrect and every dead machine it can possess modern files into.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => reply(spiritsSummary()),
  );

  server.registerTool(
    'identify_file',
    {
      title: 'Identify a file by its bytes',
      description: 'Asks all 15 dead-format decoders how confident they are that the file is theirs. Returns the best spirit, all candidates, size and SHA-256. Use this before opening any legacy or unknown file.',
      inputSchema: { path: z.string().describe('Path to the file (absolute or relative to the workspace).') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) => {
      try {
        const { abs, bytes } = load(path);
        const out = holdPlanchette(bytes, { filename: basename(abs) });
        const living = out.ok ? null : classifyLiving(bytes, abs);
        const data = {
          file: abs,
          size: bytes.length,
          sha256: sha256(bytes),
          verdict: out.ok ? 'dead (resurrectable)' : living ? 'alive' : 'unknown',
          spirit: out.ok ? { id: out.handler.id, name: out.handler.name, confidence: out.confidence } : null,
          living: living?.label ?? null,
          candidates: out.candidates.map((c) => ({ id: c.handler.id, confidence: Math.round(c.confidence * 100) / 100 })),
          meta: out.ok ? out.result.meta : [],
        };
        const summary = out.ok
          ? `${basename(abs)} is ${out.handler.name} (${Math.round(out.confidence * 100)}% sure).`
          : living
            ? `${basename(abs)} is ${living.label}: alive, not dead. It can be possessed into: ${TARGETS.filter((t) => t.accepts.includes(living.kind)).map((t) => t.id).join(', ')}.`
            : `${basename(abs)} did not answer: ${out.reason}`;
        return reply(summary, data);
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    },
  );

  server.registerTool(
    'xray_file',
    {
      title: 'X-ray a file',
      description: 'Returns the labelled byte regions the decoder found (header, palette, body, index…), entropy, and a hex dump window. Useful when writing or debugging a decoder.',
      inputSchema: {
        path: z.string(),
        offset: z.number().int().min(0).optional().describe('First byte of the hex window (default 0).'),
        length: z.number().int().min(16).max(4096).optional().describe('Bytes in the hex window (default 256).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path, offset = 0, length = 256 }) => {
      try {
        const { abs, bytes } = load(path);
        const out = holdPlanchette(bytes, { filename: basename(abs) });
        const regions = out.ok ? out.result.regions.map((r) => ({ ...r, bytes: r.end - r.start })) : [];
        return reply(
          `${basename(abs)}: ${bytes.length} bytes, entropy ${out.stats.entropy.toFixed(2)} bits/byte, ${regions.length} labelled regions.\n\n${hexDump(bytes, offset, length)}`,
          { spirit: out.ok ? out.handler.id : null, stats: out.stats, regions },
        );
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    },
  );

  server.registerTool(
    'resurrect_file',
    {
      title: 'Resurrect a dead file',
      description: 'Decodes a file in a dead format and writes modern exports (PNG, CSV, JSON, TXT, HTML, Markdown; buried files from containers). Returns metadata, the written paths and, for documents and tables, the readable content.',
      inputSchema: {
        path: z.string(),
        out_dir: z.string().optional().describe('Where to write exports (default: <file>.planchette next to the file).'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ path, out_dir }) => {
      try {
        const { abs, bytes } = load(path);
        const dir = resolve(out_dir ?? join(dirname(abs), `${basename(abs)}.planchette`));
        const entry = resurrectBytes(bytes, basename(abs), dir);
        if (entry.verdict !== 'resurrected') return fail(`${basename(abs)} was not resurrected (${entry.verdict}): ${entry.error ?? entry.living ?? ''}`);
        const readable = entry.outputs.find((o) => /\.(txt|csv)$/.test(o.path));
        const preview = readable ? readFileSync(readable.path, 'utf8').slice(0, 4000) : '';
        return reply(`${basename(abs)} resurrected as ${entry.format}. Wrote ${entry.outputs.length} file(s) to ${dir}.${preview ? `\n\n--- content ---\n${preview}` : ''}`, entry);
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    },
  );

  server.registerTool(
    'possess_file',
    {
      title: 'Possess a living file into dead formats',
      description: `Rewrites a modern PNG, text or CSV file for dead machines under their real constraints and verifies each result by decoding it. Targets: ${TARGETS.map((t) => `${t.id} (${t.format})`).join(', ')}.`,
      inputSchema: {
        path: z.string(),
        targets: z.array(z.string()).optional().describe('Target ids; default: every target that accepts this kind of file.'),
        out_dir: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ path, targets, out_dir }) => {
      try {
        const outputs = possessFile(resolve(path), targets ?? [], out_dir);
        return reply(`Possessed ${basename(path)} into ${outputs.length} dead format(s); each was read back by Planchette's decoder.`, outputs);
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    },
  );

  return server;
}

if (process.argv[1] && /mcp-server\.(ts|js)$/.test(process.argv[1])) {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
