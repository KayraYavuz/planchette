import { ansiToHtml, ansiToText, cardsToJson, cardsToText, tableToCsv, tableToJson, textToHtml, textToMarkdown } from '../core/exporters';
import type { Revived } from '../core/types';
import type { ZipEntry } from '../core/zip';
import { ansiCanvas } from './render';

const utf8 = (s: string) => new TextEncoder().encode(s);

async function canvasPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
}

async function rgbaPng(width: number, height: number, rgba: Uint8ClampedArray): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvasPng(canvas);
}

/** The same modern renditions as the export buttons, as files for a ZIP. */
export async function exportFiles(r: Revived, base: string): Promise<ZipEntry[]> {
  switch (r.kind) {
    case 'image':
      return [{ name: `${base}.png`, data: await rgbaPng(r.width, r.height, r.rgba) }];
    case 'ansi':
      return [
        { name: `${base}.png`, data: await canvasPng(ansiCanvas(r)) },
        { name: `${base}.txt`, data: utf8(ansiToText(r)) },
        { name: `${base}.html`, data: utf8(ansiToHtml(r, base)) },
      ];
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
    case 'cards': {
      const pics = await Promise.all(r.cards.map(async (c, i) => (c.picture ? [{ name: `${base}-card${i + 1}.png`, data: await rgbaPng(c.picture.width, c.picture.height, c.picture.rgba) }] : [])));
      return [{ name: `${base}.txt`, data: utf8(cardsToText(r)) }, { name: `${base}.json`, data: utf8(cardsToJson(r)) }, ...pics.flat()];
    }
    case 'container':
      return r.entries.map((e) => ({ name: `buried/${e.name}`, data: e.bytes }));
  }
}
