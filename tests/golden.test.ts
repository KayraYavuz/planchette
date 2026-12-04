/**
 * Golden tests: every committed demo sample is identified as the right spirit and decodes to the
 * expected shape. Containers are resurrected recursively (BinHex → MacPaint, uuencode → PCX).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { holdPlanchette } from '../src/core/seance';
import { HANDLERS } from '../src/formats/registry';

const load = (name: string) => new Uint8Array(readFileSync(join(__dirname, '..', 'public', 'samples', name)));

function summon(name: string) {
  const out = holdPlanchette(load(name), { filename: name });
  if (!out.ok) throw new Error(`${name}: ${out.reason}`);
  return out;
}

describe('demo corpus', () => {
  it('every handler has a sample that resurrects with that handler', () => {
    for (const h of HANDLERS) {
      expect(h.sample, `${h.id} has no sample`).toBeTruthy();
      const out = summon(h.sample!);
      expect(out.handler.id, h.sample).toBe(h.id);
      expect(out.result.warnings, h.sample).toEqual([]);
    }
  });

  it('samples are recognised by content alone, without their file names', () => {
    for (const h of HANDLERS) {
      const out = holdPlanchette(load(h.sample!), {});
      expect(out.ok && out.handler.id, h.sample).toBe(h.id);
    }
  });

  it.each([
    ['haunted-house.mac', 576, 720],
    ['pumpkin-patch.pcx', 320, 200],
    ['crystal-ball.iff', 320, 200],
    ['graveyard.scr', 256, 192],
    ['witch-moon.koa', 320, 200],
    ['ghost.ppm', 64, 64],
    ['skull.xbm', 48, 48],
  ])('%s is a %i × %i image', (name, w, h) => {
    const r = summon(name).result.revived;
    expect(r.kind).toBe('image');
    if (r.kind === 'image') expect([r.width, r.height]).toEqual([w, h]);
  });

  it('the ZX Spectrum sample flashes', () => {
    const r = summon('graveyard.scr').result.revived;
    expect(r.kind === 'image' && r.frames?.length).toBe(2);
  });

  it('the dBase sample keeps three ghost records', () => {
    const r = summon('haunts.dbf').result.revived;
    if (r.kind !== 'table') throw new Error('not a table');
    expect(r.rows).toHaveLength(14);
    expect(r.deleted?.filter(Boolean)).toHaveLength(3);
    expect(r.rows[13]).toEqual(['Fax Machine', 1964, null, 'Medical offices', 3, null, 'Refuses to die.']);
  });

  it('the Lotus 1-2-3 sample is a table with the ledger header and numeric cells', () => {
    const out = summon('ledger-of-the-dead.wk1');
    expect(out.handler.id).toBe('lotus-wk1');
    const r = out.result.revived;
    if (r.kind !== 'table') throw new Error('not a table');
    // Column A (index 0) of row 0 should be the title
    expect(r.rows[0]?.[0]).toBe('LEDGER OF THE DEAD');
    // FRIGHT values in column E (index 4) rows 4–15 should be numbers
    const frightValues = [6, 9, 4, 5, 8, 6, 7, 9, 6, 7, 4, 10];
    frightValues.forEach((v, i) => expect(r.rows[4 + i]?.[4]).toBe(v));
    // Summary row: total spirits = 12
    expect(r.rows[17]?.[1]).toBe(12);
  });

  it('documents keep their formatting', () => {
    const will = summon('last-will.wri').result.revived;
    expect(will.kind === 'text' && will.runs?.some((r) => r.bold && r.underline)).toBe(true);
    expect(will.kind === 'text' && will.text.includes('3½-inch')).toBe(true);
    const story = summon('ghost-story.ws').result.revived;
    expect(story.kind === 'text' && story.text.startsWith('THE FLOPPY IN THE ATTIC\n')).toBe(true);
    expect(story.kind === 'text' && story.runs?.some((r) => r.underline && r.text === '5.25-inch floppy disk')).toBe(true);
  });

  it('the Cardfile sample has six cards, three with pictures', () => {
    const r = summon('spellbook.crd').result.revived;
    if (r.kind !== 'cards') throw new Error('not cards');
    expect(r.cards).toHaveLength(6);
    expect(r.cards.filter((c) => c.picture)).toHaveLength(3);
  });

  it('the COBOL deck is 23 punched cards with the program id in columns 73–80', () => {
    const out = summon('graveyrd.cbl');
    const r = out.result.revived;
    if (r.kind !== 'text') throw new Error('not text');
    const lines = r.text.split('\n');
    expect(lines).toHaveLength(23);
    expect(lines[1]!.slice(72)).toBe('GRAVEYRD');
  });

  it('the ANSI sample carries SAUCE metadata and an 80 × 25 canvas', () => {
    const out = summon('kiroween.ans');
    expect(out.result.meta).toContainEqual(['Title', 'Kiroween 2026']);
    const r = out.result.revived;
    expect(r.kind === 'ansi' && [r.columns, r.rows]).toEqual([80, 25]);
  });

  it.each([
    ['haunted.hqx', 'macpaint'],
    ['usenet-post.txt', 'pcx'],
  ])('%s contains a buried file that resurrects as %s', (name, inner) => {
    const r = summon(name).result.revived;
    if (r.kind !== 'container') throw new Error('not a container');
    const e = r.entries[0]!;
    const nested = holdPlanchette(e.bytes, { filename: e.name, ...(e.macType ? { macType: e.macType } : {}) });
    expect(nested.ok && nested.handler.id).toBe(inner);
  });
});
