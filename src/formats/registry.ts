import type { FormatHandler } from '../core/types';
import { ansi } from './ansi';
import { binhex } from './binhex';
import { cardfile } from './cardfile';
import { dbase } from './dbase';
import { iffIlbm } from './iff-ilbm';
import { koala } from './koala';
import { legacyText } from './legacy-text';
import { macpaint } from './macpaint';
import { netpbm } from './netpbm';
import { pcx } from './pcx';
import { uuencode } from './uuencode';
import { wordstar } from './wordstar';
import { write } from './write';
import { xbm } from './xbm';
import { zxScr } from './zx-scr';

/** Every spirit Planchette can summon, in chronological order of birth. */
export const HANDLERS: readonly FormatHandler[] = [
  legacyText,
  wordstar,
  dbase,
  uuencode,
  ansi,
  zxScr,
  macpaint,
  koala,
  pcx,
  iffIlbm,
  write,
  cardfile,
  binhex,
  xbm,
  netpbm,
].sort((a, b) => a.born - b.born || a.name.localeCompare(b.name));

export function handlerById(id: string): FormatHandler | undefined {
  return HANDLERS.find((h) => h.id === id);
}
