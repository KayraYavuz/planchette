/**
 * Core types shared by every format handler ("spirit") and the UI.
 */

export type Bytes = Uint8Array;

/** Hints that help a sniffer decide; never required. */
export interface SniffContext {
  /** Original file name, if known (used only as a tie-breaker). */
  filename?: string;
  /** Classic Mac OS type code (e.g. "PNTG"), when unwrapped from BinHex/MacBinary. */
  macType?: string;
}

export interface ImageResult {
  kind: 'image';
  width: number;
  height: number;
  /** RGBA pixels, row-major, 4 bytes per pixel. */
  rgba: Uint8ClampedArray;
  /** Optional extra frames (e.g. ZX Spectrum FLASH). When present, `rgba` is frame 0. */
  frames?: Uint8ClampedArray[];
  frameDelayMs?: number;
}

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

export interface TextResult {
  kind: 'text';
  /** Plain UTF-8 text. */
  text: string;
  /** Optional formatted runs; concatenating their text must equal `text`. */
  runs?: TextRun[];
  /** Visual costume for the preview. */
  costume?: 'paper' | 'phosphor' | 'greenbar' | 'terminal';
}

export type Cell = string | number | boolean | null;

export interface TableColumn {
  name: string;
  type: string;
}

export interface TableResult {
  kind: 'table';
  columns: TableColumn[];
  rows: Cell[][];
  /** Same length as rows; true marks a deleted ("ghost") record still present in the file. */
  deleted?: boolean[];
}

export interface Card {
  title: string;
  body: string;
  picture?: ImageResult;
}

export interface CardsResult {
  kind: 'cards';
  cards: Card[];
}

export interface AnsiResult {
  kind: 'ansi';
  columns: number;
  rows: number;
  /** CP437 code per cell. */
  chars: Uint8Array;
  /** Foreground colour index 0–15 per cell. */
  fg: Uint8Array;
  /** Background colour index 0–15 per cell. */
  bg: Uint8Array;
}

export interface ContainerEntry {
  name: string;
  bytes: Bytes;
  macType?: string;
  note?: string;
}

export interface ContainerResult {
  kind: 'container';
  entries: ContainerEntry[];
}

export type Revived =
  | ImageResult
  | TextResult
  | TableResult
  | CardsResult
  | AnsiResult
  | ContainerResult;

export type RegionTone = 'header' | 'palette' | 'body' | 'index' | 'meta' | 'text' | 'trailer';

/** A labelled byte range [start, end) used by the X-ray hex map. */
export interface Region {
  start: number;
  end: number;
  label: string;
  tone: RegionTone;
}

export interface Resurrection {
  revived: Revived;
  /** User-facing facts, in display order. */
  meta: [string, string][];
  regions: Region[];
  warnings: string[];
}

export type Family = 'image' | 'document' | 'data' | 'art' | 'container' | 'text';

export interface FormatInfo {
  id: string;
  name: string;
  family: Family;
  extensions: string[];
  born: number;
  /** Year it effectively died, or a word such as "undead". */
  died: number | string;
  origin: string;
  causeOfDeath: string;
  epitaph: string;
  /** Sample file in public/samples/ demonstrating the format. */
  sample?: string;
}

export interface FormatHandler extends FormatInfo {
  /** Confidence 0–1 that `bytes` is this format. Must never throw. */
  sniff(bytes: Bytes, ctx: SniffContext): number;
  /** Decode or throw CorruptFileError. */
  decode(bytes: Bytes, ctx: SniffContext): Resurrection;
}
