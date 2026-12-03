import { HANDLERS } from '../formats/registry';
import { CorruptFileError } from './bytes';
import { entropy, histogram16 } from './codecs';
import type { Bytes, FormatHandler, Resurrection, SniffContext } from './types';

export interface Candidate {
  handler: FormatHandler;
  confidence: number;
}

export interface Attempt {
  handler: FormatHandler;
  error: string;
}

export type PlanchetteOutcome =
  | {
      ok: true;
      handler: FormatHandler;
      confidence: number;
      result: Resurrection;
      candidates: Candidate[];
      attempts: Attempt[];
      stats: ByteStats;
    }
  | {
      ok: false;
      reason: string;
      candidates: Candidate[];
      attempts: Attempt[];
      stats: ByteStats;
    };

export interface ByteStats {
  size: number;
  entropy: number;
  printable: number;
  histogram: number[];
}

/** Minimum confidence for a spirit to be summoned without the user explicitly choosing it. */
export const THRESHOLD = 0.3;

export function byteStats(bytes: Bytes): ByteStats {
  const n = Math.min(bytes.length, 1 << 20);
  let printable = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i]!;
    if ((b >= 0x20 && b < 0x7f) || b === 0x0a || b === 0x0d || b === 0x09) printable++;
  }
  return { size: bytes.length, entropy: entropy(bytes), printable: n ? printable / n : 0, histogram: histogram16(bytes) };
}

/** Ask every spirit how strongly it recognises the bytes. Never throws. */
export function identify(bytes: Bytes, ctx: SniffContext = {}, handlers: readonly FormatHandler[] = HANDLERS): Candidate[] {
  const out: Candidate[] = [];
  for (const handler of handlers) {
    let confidence = 0;
    try {
      confidence = handler.sniff(bytes, ctx);
    } catch {
      confidence = 0;
    }
    if (Number.isFinite(confidence) && confidence > 0) out.push({ handler, confidence: Math.min(1, confidence) });
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

function describe(e: unknown): string {
  if (e instanceof CorruptFileError) return e.message;
  return `An unexpected error occurred (${e instanceof Error ? e.message : String(e)}).`;
}

/**
 * Hold the séance: identify, then try candidates from most to least confident until one decodes.
 * When `forceId` is given, only that spirit is consulted.
 */
export function holdPlanchette(bytes: Bytes, ctx: SniffContext = {}, forceId?: string): PlanchetteOutcome {
  const stats = byteStats(bytes);
  const candidates = identify(bytes, ctx);
  const attempts: Attempt[] = [];
  if (bytes.length === 0) {
    return { ok: false, reason: 'The file is empty – there is no spirit to speak with.', candidates, attempts, stats };
  }
  const order: Candidate[] = forceId
    ? [candidates.find((c) => c.handler.id === forceId) ?? { handler: HANDLERS.find((h) => h.id === forceId)!, confidence: 0 }].filter((c) => c.handler)
    : candidates.filter((c) => c.confidence >= THRESHOLD);
  for (const c of order) {
    try {
      const result = c.handler.decode(bytes, ctx);
      return { ok: true, handler: c.handler, confidence: c.confidence, result, candidates, attempts, stats };
    } catch (e) {
      attempts.push({ handler: c.handler, error: describe(e) });
    }
  }
  const reason = attempts.length
    ? `The spirits answered but could not speak clearly: ${attempts[0]!.error}`
    : 'No spirit recognised these bytes. It may be a living format, an unknown one, or encrypted.';
  return { ok: false, reason, candidates, attempts, stats };
}
