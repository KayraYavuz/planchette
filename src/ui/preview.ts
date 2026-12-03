import type { Revived } from '../core/types';
import { h } from './dom';
import { ansiCanvas } from './render';

function imageCanvas(width: number, height: number, rgba: Uint8ClampedArray): HTMLCanvasElement {
  const canvas = h('canvas', { width, height, class: 'pixels mini' });
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvas;
}

/** A small, non-interactive rendering of any resurrected result, for cards and galleries. */
export function miniPreview(r: Revived): HTMLElement {
  switch (r.kind) {
    case 'image':
      return h('div', { class: 'mini-frame mini-image' }, imageCanvas(r.width, r.height, r.rgba));
    case 'ansi':
      return h('div', { class: 'mini-frame mini-image crt' }, ansiCanvas(r));
    case 'text': {
      const lines = r.text.split('\n').slice(0, 14).join('\n');
      return h('div', { class: `mini-frame mini-doc costume-${r.costume ?? 'terminal'}`, 'aria-hidden': 'true' }, lines);
    }
    case 'table': {
      const table = h('table', { class: 'ledger mini-ledger' });
      table.append(h('thead', null, h('tr', null, r.columns.slice(0, 4).map((c) => h('th', null, c.name)))));
      table.append(h('tbody', null, r.rows.slice(0, 5).map((row, i) => h('tr', { class: r.deleted?.[i] ? 'ghost' : undefined }, row.slice(0, 4).map((c) => h('td', null, c === null ? '—' : String(c)))))));
      return h('div', { class: 'mini-frame mini-table', 'aria-hidden': 'true' }, table);
    }
    case 'cards': {
      const card = r.cards[0];
      return h('div', { class: 'mini-frame mini-cards', 'aria-hidden': 'true' }, card ? h('div', { class: 'index-card' }, h('h3', null, card.title), h('p', null, card.body.split('\n').slice(0, 3).join('\n'))) : null);
    }
    case 'container':
      return h(
        'div',
        { class: 'mini-frame mini-doc costume-terminal', 'aria-hidden': 'true' },
        r.entries.map((e) => `begin 644 ${e.name}\n  … ${e.bytes.length.toLocaleString('en-US')} bytes buried here …\nend\n`).join('\n'),
      );
  }
}
