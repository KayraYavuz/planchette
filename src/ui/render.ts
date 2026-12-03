import { CP437 } from '../core/codepages';
import {
  VGA_PALETTE,
  ansiToHtml,
  ansiToText,
  cardsToJson,
  cardsToText,
  tableToCsv,
  tableToJson,
  textToHtml,
  textToMarkdown,
} from '../core/exporters';
import type { AnsiResult, CardsResult, ContainerEntry, ContainerResult, ImageResult, Revived, TableResult, TextResult } from '../core/types';
import { download, h, prefersReducedMotion } from './dom';

export interface ExportAction {
  label: string;
  run: () => void;
}

export interface Rendered {
  stage: HTMLElement;
  exports: ExportAction[];
  dispose?: () => void;
}

export interface RenderContext {
  base: string;
  onNested: (entry: ContainerEntry) => void;
}

function toCanvas(width: number, height: number, rgba: Uint8ClampedArray): HTMLCanvasElement {
  const canvas = h('canvas', { width, height, class: 'pixels' });
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvas;
}

function pngExport(canvas: HTMLCanvasElement, name: string): ExportAction {
  return {
    label: 'Download PNG',
    run: () => canvas.toBlob((blob) => blob && download(name, blob), 'image/png'),
  };
}

function zoomBar(target: HTMLElement, width: number, height: number): HTMLElement {
  const fitZoom = () => Math.max(1, Math.min(8, Math.floor(720 / Math.max(width, height * 1.25))));
  const options: [string, number | 'fit'][] = [['Fit', 'fit'], ['1×', 1], ['2×', 2], ['4×', 4]];
  const bar = h('div', { class: 'toolbar', role: 'group', 'aria-label': 'Zoom' });
  const apply = (z: number | 'fit') => {
    if (z === 'fit') {
      target.style.width = `${width * fitZoom()}px`;
      target.style.maxWidth = '100%';
    } else {
      target.style.width = `${width * z}px`;
      target.style.maxWidth = 'none';
    }
    bar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zoom === String(z))));
  };
  for (const [label, z] of options) {
    bar.append(h('button', { type: 'button', class: 'chip', 'data-zoom': String(z), onclick: () => apply(z) }, label));
  }
  apply('fit');
  return bar;
}

function renderImage(img: ImageResult, ctx: RenderContext): Rendered {
  const canvas = toCanvas(img.width, img.height, img.rgba);
  const frame = h('div', { class: 'stage-image checker' }, canvas);
  let timer: number | undefined;
  const extras: HTMLElement[] = [];
  if (img.frames && img.frames.length > 1) {
    const c2d = canvas.getContext('2d')!;
    const frames = img.frames.map((f) => new ImageData(new Uint8ClampedArray(f), img.width, img.height));
    let i = 0;
    let playing = !prefersReducedMotion();
    const toggle = h('button', { type: 'button', class: 'chip' }, playing ? 'Pause flashing' : 'Play flashing');
    const tick = () => {
      i = (i + 1) % frames.length;
      c2d.putImageData(frames[i]!, 0, 0);
    };
    const start = () => (timer = window.setInterval(tick, img.frameDelayMs ?? 320));
    toggle.addEventListener('click', () => {
      playing = !playing;
      toggle.textContent = playing ? 'Pause flashing' : 'Play flashing';
      if (playing) start();
      else {
        window.clearInterval(timer);
        c2d.putImageData(frames[0]!, 0, 0);
        i = 0;
      }
    });
    if (playing) start();
    extras.push(toggle);
  }
  const bar = zoomBar(canvas, img.width, img.height);
  bar.append(...extras);
  return {
    stage: h('div', { class: 'stage-inner' }, bar, frame),
    exports: [pngExport(canvas, `${ctx.base}.png`)],
    dispose: () => window.clearInterval(timer),
  };
}

function renderText(t: TextResult, ctx: RenderContext): Rendered {
  const runs = t.runs ?? [{ text: t.text }];
  const body = h('div', { class: `doc costume-${t.costume ?? 'terminal'}`, tabindex: 0, 'aria-label': 'Resurrected document' });
  for (const r of runs) {
    const cls = [r.bold && 'b', r.italic && 'i', r.underline && 'u', r.strike && 's'].filter(Boolean).join(' ');
    body.append(cls ? h('span', { class: cls }, r.text) : document.createTextNode(r.text));
  }
  const exports: ExportAction[] = [
    { label: 'Download text (.txt)', run: () => download(`${ctx.base}.txt`, t.text) },
    { label: 'Download HTML', run: () => download(`${ctx.base}.html`, textToHtml(t, ctx.base), 'text/html;charset=utf-8') },
  ];
  if (t.runs?.some((r) => r.bold || r.italic || r.underline || r.strike)) {
    exports.push({ label: 'Download Markdown', run: () => download(`${ctx.base}.md`, textToMarkdown(t), 'text/markdown;charset=utf-8') });
  }
  return { stage: h('div', { class: 'stage-inner' }, body), exports };
}

const MAX_ROWS = 1000;

function renderTable(t: TableResult, ctx: RenderContext): Rendered {
  const ghosts = t.deleted?.filter(Boolean).length ?? 0;
  const table = h('table', { class: 'ledger' });
  table.append(
    h('thead', null, h('tr', null, ghosts ? h('th', { scope: 'col', class: 'flag' }, h('span', { class: 'sr-only' }, 'Status')) : null, t.columns.map((c) => h('th', { scope: 'col', title: c.type }, c.name, h('small', null, c.type))))),
  );
  const tbody = h('tbody');
  t.rows.slice(0, MAX_ROWS).forEach((row, i) => {
    const ghost = t.deleted?.[i] ?? false;
    tbody.append(
      h(
        'tr',
        { class: ghost ? 'ghost' : undefined },
        ghosts ? h('td', { class: 'flag' }, ghost ? h('span', { class: 'ghost-tag' }, 'deleted') : '') : null,
        row.map((cell, k) => h('td', { class: [typeof cell === 'number' && 'num', cell === null && 'null', /^(Date|DateTime|Logical)/.test(t.columns[k]?.type ?? '') && 'nowrap'].filter(Boolean).join(' ') || undefined }, cell === null ? '—' : typeof cell === 'boolean' ? (cell ? 'Yes' : 'No') : String(cell))),
      ),
    );
  });
  table.append(tbody);
  const wrap = h('div', { class: 'ledger-wrap', tabindex: 0, role: 'region', 'aria-label': 'Resurrected table' }, table);
  const controls = h('div', { class: 'toolbar' });
  if (ghosts) {
    const box = h('input', { type: 'checkbox', id: 'show-ghosts', checked: true });
    box.addEventListener('change', () => wrap.classList.toggle('hide-ghosts', !box.checked));
    controls.append(h('label', { class: 'check', for: 'show-ghosts' }, box, ` Show ${ghosts} deleted ghost record${ghosts === 1 ? '' : 's'}`));
  }
  if (t.rows.length > MAX_ROWS) controls.append(h('span', { class: 'hint' }, `Showing the first ${MAX_ROWS} of ${t.rows.length} records; exports include all of them.`));
  return {
    stage: h('div', { class: 'stage-inner' }, controls, wrap),
    exports: [
      { label: 'Download CSV', run: () => download(`${ctx.base}.csv`, tableToCsv(t), 'text/csv;charset=utf-8') },
      { label: 'Download JSON', run: () => download(`${ctx.base}.json`, tableToJson(t), 'application/json') },
    ],
  };
}

function renderCards(c: CardsResult, ctx: RenderContext): Rendered {
  const list = h('div', { class: 'cardfile' });
  c.cards.forEach((card) => {
    const pic = card.picture ? toCanvas(card.picture.width, card.picture.height, card.picture.rgba) : null;
    if (pic) pic.style.width = `${card.picture!.width * 2}px`;
    list.append(h('article', { class: 'index-card' }, h('h3', null, card.title || 'Untitled card'), h('div', { class: 'index-card-body' }, pic, h('p', null, card.body))));
  });
  return {
    stage: h('div', { class: 'stage-inner' }, list),
    exports: [
      { label: 'Download text (.txt)', run: () => download(`${ctx.base}.txt`, cardsToText(c)) },
      { label: 'Download JSON', run: () => download(`${ctx.base}.json`, cardsToJson(c), 'application/json') },
    ],
  };
}

const ANSI_FONT = '"Cascadia Mono", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

/** Paint an ANSI grid onto a canvas; block elements are drawn as exact rectangles. */
export function ansiCanvas(a: AnsiResult): HTMLCanvasElement {
  const cw = 9;
  const ch = 18;
  const canvas = h('canvas', { width: a.columns * cw, height: a.rows * ch, class: 'pixels ansi' });
  const g = canvas.getContext('2d')!;
  g.font = `16px ${ANSI_FONT}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  for (let y = 0; y < a.rows; y++) {
    for (let x = 0; x < a.columns; x++) {
      const i = y * a.columns + x;
      const code = a.chars[i]!;
      const fg = VGA_PALETTE[a.fg[i]!]!;
      const px = x * cw;
      const py = y * ch;
      g.fillStyle = VGA_PALETTE[a.bg[i]!]!;
      g.fillRect(px, py, cw, ch);
      if (code === 0x20 || code === 0 || code === 0xff) continue;
      g.fillStyle = fg;
      switch (code) {
        case 0xdb: g.fillRect(px, py, cw, ch); break;
        case 0xdf: g.fillRect(px, py, cw, ch / 2); break;
        case 0xdc: g.fillRect(px, py + ch / 2, cw, ch / 2); break;
        case 0xdd: g.fillRect(px, py, Math.ceil(cw / 2), ch); break;
        case 0xde: g.fillRect(px + Math.floor(cw / 2), py, Math.ceil(cw / 2), ch); break;
        case 0xb0:
        case 0xb1:
        case 0xb2: {
          const density = code === 0xb0 ? 1 : code === 0xb1 ? 2 : 3;
          for (let yy = 0; yy < ch; yy++) {
            for (let xx = 0; xx < cw; xx++) {
              const on = density === 2 ? (xx + yy) % 2 === 0 : density === 1 ? (xx + 2 * yy) % 4 === 0 : (xx + 2 * yy) % 4 !== 0;
              if (on) g.fillRect(px + xx, py + yy, 1, 1);
            }
          }
          break;
        }
        default:
          g.save();
          g.beginPath();
          g.rect(px, py, cw, ch);
          g.clip();
          g.fillText(CP437[code]!, px + cw / 2, py + ch / 2 + 1);
          g.restore();
      }
    }
  }
  return canvas;
}

function renderAnsi(a: AnsiResult, ctx: RenderContext): Rendered {
  const canvas = ansiCanvas(a);
  const frame = h('div', { class: 'stage-image crt' }, canvas);
  return {
    stage: h('div', { class: 'stage-inner' }, zoomBar(canvas, canvas.width, canvas.height), frame),
    exports: [
      pngExport(canvas, `${ctx.base}.png`),
      { label: 'Download HTML', run: () => download(`${ctx.base}.html`, ansiToHtml(a, ctx.base), 'text/html;charset=utf-8') },
      { label: 'Download text (UTF-8)', run: () => download(`${ctx.base}.txt`, ansiToText(a)) },
    ],
  };
}

function renderContainer(c: ContainerResult, ctx: RenderContext): Rendered {
  const list = h('ul', { class: 'buried' });
  c.entries.forEach((e) => {
    list.append(
      h(
        'li',
        null,
        h('div', null, h('strong', null, e.name), h('span', { class: 'hint' }, ` ${e.bytes.length.toLocaleString('en-US')} bytes${e.note ? `, ${e.note}` : ''}`)),
        h(
          'div',
          { class: 'buried-actions' },
          h('button', { type: 'button', class: 'button', onclick: () => ctx.onNested(e) }, 'Hold a séance for this file'),
          h('button', { type: 'button', class: 'chip', onclick: () => download(e.name, new Blob([new Uint8Array(e.bytes)]), 'application/octet-stream') }, 'Download raw'),
        ),
      ),
    );
  });
  const intro = h('p', { class: 'stage-note' }, `This file is a coffin: ${c.entries.length === 1 ? 'one file was' : `${c.entries.length} files were`} buried inside it. Open one to continue the séance.`);
  return { stage: h('div', { class: 'stage-inner container-stage' }, intro, list), exports: [] };
}

export function renderRevived(r: Revived, ctx: RenderContext): Rendered {
  switch (r.kind) {
    case 'image':
      return renderImage(r, ctx);
    case 'text':
      return renderText(r, ctx);
    case 'table':
      return renderTable(r, ctx);
    case 'cards':
      return renderCards(r, ctx);
    case 'ansi':
      return renderAnsi(r, ctx);
    case 'container':
      return renderContainer(r, ctx);
  }
}
