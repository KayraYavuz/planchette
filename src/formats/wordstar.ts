import { CorruptFileError, hasExtension } from '../core/bytes';
import { CP437 } from '../core/codepages';
import type { Bytes, FormatHandler, Resurrection, TextRun } from '../core/types';

const BOLD = 0x02; // ^B
const DOUBLE = 0x04; // ^D double-strike (rendered bold)
const UNDERLINE = 0x13; // ^S
const ITALIC = 0x19; // ^Y
const STRIKE = 0x18; // ^X
const SOFT_HYPHEN = [0x1e, 0x1f];

interface WsStats {
  softReturns: number;
  highBitWordEnds: number;
  letters: number;
  /** Fraction of bytes that are plausible in a WordStar document (text, print codes, soft returns). */
  textual: number;
}

const WS_CONTROLS = new Set([0x02, 0x04, 0x09, 0x0a, 0x0c, 0x0d, 0x13, 0x14, 0x16, 0x18, 0x19, 0x1a, 0x1e, 0x1f]);

function stats(bytes: Bytes, limit = 32768): WsStats {
  const n = Math.min(bytes.length, limit);
  let softReturns = 0;
  let highBitWordEnds = 0;
  let letters = 0;
  let textual = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i]!;
    const low = b & 0x7f;
    if ((low >= 0x20 && low < 0x7f) || WS_CONTROLS.has(low)) textual++;
    const isLetter = (low >= 0x41 && low <= 0x5a) || (low >= 0x61 && low <= 0x7a);
    if (isLetter) letters++;
    if (b === 0x8d && bytes[i + 1] === 0x0a) softReturns++;
    if (b >= 0x80 && isLetter) {
      const next = bytes[i + 1];
      if (next === undefined || next === 0x20 || next === 0xa0 || next === 0x8d || next === 0x0d || (next >= 0x21 && next <= 0x2f)) highBitWordEnds++;
    }
  }
  return { softReturns, highBitWordEnds, letters, textual: n ? textual / n : 0 };
}

export const wordstar: FormatHandler = {
  id: 'wordstar',
  name: 'WordStar',
  family: 'document',
  extensions: ['ws', 'ws3', 'ws4', 'ws5', 'ws6', 'ws7', 'wsd'],
  born: 1978,
  died: 1999,
  origin: 'MicroPro International, for CP/M and later MS-DOS',
  causeOfDeath: 'WordPerfect, then Microsoft Word, ate its lunch; last release 1999.',
  epitaph: 'Some novelists still swear by it. Everyone else lost the high bit.',
  sample: 'ghost-story.ws',

  sniff(bytes, ctx) {
    if (bytes.length >= 128 && bytes[0] === 0x1d && bytes[1] === 0x7d) return 0.9;
    const s = stats(bytes);
    if (s.letters < 20 || s.textual < 0.97) return 0;
    let score = 0;
    if (s.softReturns >= 2) score = 0.8;
    else if (s.highBitWordEnds / Math.max(1, s.letters / 5) > 0.25) score = 0.7;
    if (score && hasExtension(ctx.filename, this.extensions)) score = Math.min(0.97, score + 0.15);
    return score;
  },

  decode(bytes): Resurrection {
    if (bytes.length === 0) throw new CorruptFileError('The document is empty.');
    const ws5 = bytes.length >= 128 && bytes[0] === 0x1d && bytes[1] === 0x7d;
    const start = ws5 ? 128 : 0;
    const runs: TextRun[] = [];
    const state = { bold: false, italic: false, underline: false, strike: false };
    const dotCommands = new Map<string, number>();
    let pending = '';
    let atLineStart = true;
    let skipLine = false;

    const flush = () => {
      if (!pending) return;
      const run: TextRun = { text: pending };
      if (state.bold) run.bold = true;
      if (state.italic) run.italic = true;
      if (state.underline) run.underline = true;
      if (state.strike) run.strike = true;
      const last = runs[runs.length - 1];
      if (last && !!last.bold === !!run.bold && !!last.italic === !!run.italic && !!last.underline === !!run.underline && !!last.strike === !!run.strike) last.text += pending;
      else runs.push(run);
      pending = '';
    };
    const toggle = (key: keyof typeof state) => {
      flush();
      state[key] = !state[key];
    };

    for (let i = start; i < bytes.length; i++) {
      const raw = bytes[i]!;
      if (raw === 0x1a) break; // CP/M end-of-file
      // Dot commands: a '.' at the start of a line makes the whole line a printer command.
      if (atLineStart && (raw & 0x7f) === 0x2e) {
        let cmd = '';
        let j = i + 1;
        while (j < bytes.length && cmd.length < 2 && /[a-zA-Z.]/.test(String.fromCharCode(bytes[j]! & 0x7f))) {
          cmd += String.fromCharCode(bytes[j]! & 0x7f).toLowerCase();
          j++;
        }
        if (cmd.length === 2 || cmd.startsWith('.')) {
          const key = cmd.startsWith('.') ? '.. (comment)' : `.${cmd}`;
          dotCommands.set(key, (dotCommands.get(key) ?? 0) + 1);
          if (cmd === 'pa') pending += '\n';
          skipLine = true;
        }
      }
      atLineStart = false;
      if (raw === 0x0a) {
        atLineStart = true;
        if (skipLine) {
          skipLine = false;
          continue;
        }
        pending += '\n';
        continue;
      }
      if (skipLine) continue;
      if (raw === 0x0d) continue; // hard return: the LF carries the newline
      if (raw === 0x8d) {
        // Soft return: WordStar wrapped the line; the paragraph continues.
        if (bytes[i + 1] === 0x0a) i++;
        if (!pending.endsWith(' ')) pending += ' ';
        atLineStart = false;
        continue;
      }
      if (ws5 && raw === 0x1b && bytes[i + 2] === 0x1c) {
        pending += CP437[bytes[i + 1]!]!;
        i += 2;
        continue;
      }
      if (ws5 && raw === 0x1d) {
        // Embedded WS5+ command block: 0x1D, length (LE16), payload…, 0x1D.
        const len = (bytes[i + 1] ?? 0) | ((bytes[i + 2] ?? 0) << 8);
        const end = i + 3 + len;
        i = end < bytes.length && bytes[end - 1] === 0x1d ? end - 1 : i;
        continue;
      }
      if (raw === BOLD || raw === DOUBLE) toggle('bold');
      else if (raw === UNDERLINE) toggle('underline');
      else if (raw === ITALIC) toggle('italic');
      else if (raw === STRIKE) toggle('strike');
      else if (SOFT_HYPHEN.includes(raw)) {
        // Soft hyphen: visible only at a line end; drop it.
      } else if (raw === 0xa0) {
        if (!pending.endsWith(' ')) pending += ' ';
      } else if (raw === 0x09) pending += '\t';
      else if (raw === 0x0c) pending += '\n';
      else {
        const c = raw & 0x7f;
        if (c >= 0x20 && c < 0x7f) {
          // Collapse justification spaces inside wrapped paragraphs.
          if (c === 0x20 && pending.endsWith(' ') && runs.length + pending.length > 0) continue;
          pending += String.fromCharCode(c);
        }
      }
    }
    flush();
    // Trim trailing spaces before newlines introduced by soft returns.
    for (const r of runs) r.text = r.text.replace(/ +\n/g, '\n');
    const text = runs.map((r) => r.text).join('');
    if (!text.trim()) throw new CorruptFileError('No readable WordStar text was found.');
    const formatted = runs.filter((r) => r.bold || r.italic || r.underline || r.strike).length;
    return {
      revived: { kind: 'text', text, runs, costume: 'phosphor' },
      meta: [
        ['Generation', ws5 ? 'WordStar 5.0+ (with header)' : 'WordStar 3.x / 4.x'],
        ['Words', text.split(/\s+/).filter(Boolean).length.toLocaleString('en-US')],
        ['Formatted runs', String(formatted)],
        ['Dot commands', dotCommands.size ? [...dotCommands].map(([k, v]) => `${k}×${v}`).join(', ') : 'none'],
        ['High-bit word ends', stats(bytes).highBitWordEnds.toLocaleString('en-US')],
      ],
      regions: [
        ...(ws5 ? [{ start: 0, end: 128, label: 'WS5 file header', tone: 'header' as const }] : []),
        { start, end: bytes.length, label: 'Text with high-bit word ends & control codes', tone: 'text' },
      ],
      warnings: [],
    };
  },
};
