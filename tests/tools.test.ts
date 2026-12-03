/**
 * CLI / MCP layer properties (.kiro/specs/planchette-mcp/design.md):
 *  P1 PNG round trip, P2 batch resurrection of the corpus, P3 MCP end to end over stdio.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import fc from 'fast-check';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { HANDLERS } from '../src/formats/registry';
import { possessFile, resurrectPaths, sha256 } from '../tools/convert';
import { decodePng, encodePng } from '../tools/png';

const ROOT = join(__dirname, '..');
const SAMPLES = join(ROOT, 'public', 'samples');
const tmp = mkdtempSync(join(tmpdir(), 'planchette-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('PNG codec', () => {
  it('P1: decodePng(encodePng(img)) returns the same pixels', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 40 }), fc.integer(), (width, height, seed) => {
        const data = Uint8Array.from({ length: width * height * 4 }, (_, i) => Math.abs(seed ^ (i * 2654435761)) & 255);
        const back = decodePng(encodePng({ width, height, data }));
        expect([back.width, back.height]).toEqual([width, height]);
        expect(Buffer.from(back.data).equals(Buffer.from(data))).toBe(true);
      }),
      { numRuns: 60 },
    );
  });

  it('decodes the RGB living sample (colour type 2, filtered rows)', () => {
    const img = decodePng(new Uint8Array(readFileSync(join(SAMPLES, 'living', 'moonlit-pumpkins.png'))));
    expect([img.width, img.height]).toEqual([640, 400]);
  });
});

describe('batch resurrection', () => {
  it('P2: the whole corpus is resurrected with checksummed outputs and a manifest', () => {
    const out = join(tmp, 'corpus');
    const manifest = resurrectPaths([SAMPLES], out);
    const bySample = new Map(HANDLERS.map((h) => [h.sample, h.id]));
    for (const f of manifest.files) {
      const name = basename(f.path);
      if (bySample.has(name)) {
        expect(f.verdict, name).toBe('resurrected');
        expect(f.spirit, name).toBe(bySample.get(name));
      } else expect(f.verdict, name).toBe('alive');
      for (const o of f.outputs) expect(sha256(new Uint8Array(readFileSync(o.path)))).toBe(o.sha256);
    }
    const saved = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
    expect(saved.files).toHaveLength(manifest.files.length);
    const hqx = manifest.files.find((f) => f.path.endsWith('haunted.hqx'))!;
    expect(hqx.buried?.[0]?.spirit).toBe('macpaint');
  });

  it('possesses the living samples from disk', () => {
    const outs = possessFile(join(SAMPLES, 'living', 'moonlit-pumpkins.png'), ['zx', 'koala', 'macpaint'], join(tmp, 'possessed'));
    expect(outs.map((o) => o.target)).toEqual(['zx', 'koala', 'macpaint']);
    expect(possessFile(join(SAMPLES, 'living', 'haunted-places.csv'), ['dbase'], join(tmp, 'possessed'))[0]!.path.endsWith('.dbf')).toBe(true);
  });
});

describe('MCP server', () => {
  it('P3: a real MCP client lists the tools and identifies a sample over stdio', async () => {
    const transport = new StdioClientTransport({ command: join(ROOT, 'node_modules', '.bin', 'tsx'), args: [join(ROOT, 'tools', 'mcp-server.ts')], cwd: ROOT, stderr: 'ignore' });
    const client = new Client({ name: 'planchette-test', version: '1.0.0' });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(['identify_file', 'list_spirits', 'possess_file', 'resurrect_file', 'xray_file']);
      expect(tools.find((t) => t.name === 'identify_file')?.annotations?.readOnlyHint).toBe(true);
      const res = await client.callTool({ name: 'identify_file', arguments: { path: 'public/samples/haunted-house.mac' } });
      const text = (res.content as { type: string; text: string }[]).map((c) => c.text).join('\n');
      expect(text).toContain('MacPaint');
      const doc = await client.callTool({ name: 'resurrect_file', arguments: { path: 'public/samples/last-will.wri', out_dir: join(tmp, 'mcp') } });
      expect((doc.content as { text: string }[])[0]!.text).toContain('THE LAST WILL AND TESTAMENT');
    } finally {
      await client.close();
    }
  }, 30000);
});
