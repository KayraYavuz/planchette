import type { Bytes } from '../core/types';
import { possess, targetsFor, type LivingInput } from '../possess/index';
import type { Rgba } from '../possess/quantize';
import { download, h } from './dom';
import { miniPreview } from './preview';

const MAX_SIDE = 2048;

/** Decode a modern image file with the browser's own codecs. */
export async function decodeLivingImage(bytes: Bytes): Promise<Rgba> {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/**
 * The possession gallery: one card per dead machine. Cards fill in one at a time so the page stays
 * responsive while the quantisers work.
 */
export function possessionGallery(input: LivingInput, onOpen: (name: string, bytes: Bytes) => void, excludeHandler?: string): HTMLElement {
  const grid = h('ul', { class: 'possessions' });
  const targets = targetsFor(input).filter((t) => t.handlerId !== excludeHandler);
  const cards = targets.map((t) => {
    const body = h('div', { class: 'possession-body' }, h('p', { class: 'hint possessing' }, 'Possessing…'));
    const card = h(
      'li',
      { class: 'possession' },
      h('div', { class: 'possession-head' }, h('h3', null, t.format), h('p', { class: 'machine' }, `${t.machine}, ${t.year}`)),
      body,
      h('p', { class: 'constraint' }, t.constraint.replace(/\*\*|\*/g, '')),
    );
    grid.append(card);
    return { t, body };
  });

  void (async () => {
    for (const { t, body } of cards) {
      await nextFrame();
      if (!grid.isConnected) break; // the user moved on to another file
      try {
        const out = possess(t, input);
        body.replaceChildren(
          miniPreview(out.proof.revived),
          h(
            'div',
            { class: 'possession-actions' },
            h('button', { type: 'button', class: 'button', onclick: () => download(out.fileName, new Blob([new Uint8Array(out.bytes)]), 'application/octet-stream') }, `Download .${t.extension}`),
            h('button', { type: 'button', class: 'chip', onclick: () => onOpen(out.fileName, out.bytes) }, 'Hold a séance for it'),
          ),
          h('p', { class: 'proof' }, `${out.bytes.length.toLocaleString('en-US')} bytes, read back by the ${t.format} decoder.`),
        );
      } catch (e) {
        body.replaceChildren(h('p', { class: 'hint' }, `This machine refused the possession: ${e instanceof Error ? e.message : String(e)}`));
      }
    }
  })();

  return grid;
}
