import { formatBytes } from '../core/bytes';
import type { ByteStats } from '../core/seance';
import type { Bytes, Region } from '../core/types';
import { h } from './dom';

const ROWS = 48;
const PAGE = ROWS * 16;

const TONE_NAMES: Record<Region['tone'], string> = {
  header: 'header',
  palette: 'palette & colour',
  body: 'image or record data',
  index: 'index & formatting',
  meta: 'metadata',
  text: 'text',
  trailer: 'trailing bytes',
};

function hex(n: number, width: number): string {
  return n.toString(16).toUpperCase().padStart(width, '0');
}

/** The X-ray: byte statistics, a legend of labelled regions and a paged, colour-coded hex dump. */
export function renderXray(bytes: Bytes, regions: Region[], stats: ByteStats): HTMLElement {
  const sorted = [...regions].filter((r) => r.end > r.start).sort((a, b) => a.start - b.start || b.end - a.end);
  const toneAt = (offset: number): Region | undefined => {
    let found: Region | undefined;
    for (const r of sorted) {
      if (r.start > offset) break;
      if (offset < r.end) found = r;
    }
    return found;
  };

  const dump = h('div', { class: 'hexdump', role: 'table', 'aria-label': 'Hex dump' });
  const status = h('p', { class: 'hint', 'aria-live': 'polite' });
  let page = 0;
  const pages = Math.max(1, Math.ceil(bytes.length / PAGE));
  const prev = h('button', { type: 'button', class: 'chip' }, 'Previous');
  const next = h('button', { type: 'button', class: 'chip' }, 'Next');

  const show = (p: number, highlight?: Region) => {
    page = Math.max(0, Math.min(pages - 1, p));
    dump.replaceChildren();
    const start = page * PAGE;
    for (let row = 0; row < ROWS; row++) {
      const offset = start + row * 16;
      if (offset >= bytes.length && row > 0) break;
      const line = h('div', { class: 'hexrow', role: 'row' });
      line.append(h('span', { class: 'off', role: 'rowheader' }, hex(offset, 8)));
      const hexCells = h('span', { class: 'cells', role: 'cell' });
      const ascii = h('span', { class: 'ascii', role: 'cell' });
      for (let k = 0; k < 16; k++) {
        const at = offset + k;
        if (at >= bytes.length) {
          hexCells.append(h('span', { class: 'b empty' }, '  '));
          continue;
        }
        const b = bytes[at]!;
        const region = toneAt(at);
        const cls = `b tone-${region?.tone ?? 'none'}${highlight && region === highlight ? ' hot' : ''}`;
        hexCells.append(h('span', { class: cls, title: region ? `${region.label} (byte ${at})` : `byte ${at}` }, hex(b, 2)));
        ascii.append(h('span', { class: `tone-${region?.tone ?? 'none'}` }, b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '·'));
      }
      line.append(hexCells, ascii);
      dump.append(line);
    }
    const end = Math.min(bytes.length, start + PAGE);
    status.textContent = bytes.length ? `Showing bytes ${start.toLocaleString('en-US')}–${(end - 1).toLocaleString('en-US')} of ${bytes.length.toLocaleString('en-US')}.` : 'The file is empty.';
    prev.disabled = page === 0;
    next.disabled = page >= pages - 1;
  };
  prev.addEventListener('click', () => show(page - 1));
  next.addEventListener('click', () => show(page + 1));

  const legend = h('ul', { class: 'legend' });
  sorted.slice(0, 40).forEach((r) => {
    legend.append(
      h(
        'li',
        null,
        h(
          'button',
          { type: 'button', class: 'legend-item', onclick: () => show(Math.floor(r.start / PAGE), r), title: `Jump to ${r.label}` },
          h('span', { class: `swatch tone-${r.tone}`, 'aria-hidden': 'true' }),
          h('span', null, r.label),
          h('span', { class: 'range' }, `${r.start.toLocaleString('en-US')}–${(r.end - 1).toLocaleString('en-US')}`),
        ),
      ),
    );
  });
  if (sorted.length > 40) legend.append(h('li', { class: 'hint' }, `and ${sorted.length - 40} more regions`));

  const entropyPct = (stats.entropy / 8) * 100;
  const max = Math.max(1, ...stats.histogram);
  const spark = h('div', { class: 'spark', 'aria-hidden': 'true' }, stats.histogram.map((v) => h('span', { style: `height:${Math.max(2, (v / max) * 100)}%` })));
  const tones = [...new Set(sorted.map((r) => r.tone))];

  show(0);
  return h(
    'section',
    { class: 'xray', 'aria-labelledby': 'xray-title' },
    h('h3', { id: 'xray-title' }, 'X-ray'),
    h('p', { class: 'xray-intro' }, 'Every byte of the file, coloured by what the decoder found there. Pick a region to jump to it.'),
    h(
      'div',
      { class: 'vitals' },
      h('div', null, h('span', { class: 'vital-label' }, 'Size'), h('span', { class: 'vital' }, formatBytes(stats.size))),
      h(
        'div',
        null,
        h('span', { class: 'vital-label' }, 'Entropy'),
        h('span', { class: 'vital' }, `${stats.entropy.toFixed(2)} bits per byte`),
        h('span', { class: 'meter', role: 'img', 'aria-label': `${entropyPct.toFixed(0)}% of maximum entropy` }, h('span', { style: `width:${entropyPct}%` })),
      ),
      h('div', null, h('span', { class: 'vital-label' }, 'Readable as ASCII'), h('span', { class: 'vital' }, `${(stats.printable * 100).toFixed(0)}%`)),
      h('div', null, h('span', { class: 'vital-label' }, 'Byte values, low to high'), spark),
    ),
    tones.length ? h('p', { class: 'tone-key' }, tones.map((t) => h('span', { class: 'tone-key-item' }, h('span', { class: `swatch tone-${t}`, 'aria-hidden': 'true' }), TONE_NAMES[t]))) : null,
    legend,
    dump,
    h('div', { class: 'hexnav' }, prev, next, status),
  );
}
