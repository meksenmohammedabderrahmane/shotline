/**
 * Shared types for composition analysis.
 */

export const FRAMING_STYLES = ['centered', 'thirds', 'leading_lines', 'tight_detail', 'wide_context'] as const;
export type FramingStyle = (typeof FRAMING_STYLES)[number];

/**
 * One composition suggestion for one frame, after validation and clamping.
 * Coordinates are relative to the analyzed frame, which has the same framing
 * as the preview: (0, 0) is top left, (1, 1) is bottom right.
 */
export type Suggestion = {
  /** Where the main subject is now, 0..1. */
  subjectX: number;
  subjectY: number;
  /** Suggested zoom multiplier relative to the current view, >= 1. */
  idealZoomFactor: number;
  /** Short advice, at most 8 words. */
  tip: string;
  /** What the subject is, 2-4 words. */
  subject: string;
  style: FramingStyle;
};

/** A downscaled camera frame ready to send to an analyzer. */
export type Frame = {
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
};

export type AnalyzerErrorKind =
  | 'no_key'
  | 'auth'
  | 'rate_limit'
  | 'network'
  | 'timeout'
  | 'server'
  | 'invalid_response'
  | 'aborted'
  | 'unknown';

export class AnalyzerError extends Error {
  readonly kind: AnalyzerErrorKind;
  /** Server-provided wait time, if any. */
  readonly retryAfterMs?: number;
  readonly status?: number;

  constructor(kind: AnalyzerErrorKind, message: string, opts: { retryAfterMs?: number; status?: number } = {}) {
    super(message);
    this.name = 'AnalyzerError';
    this.kind = kind;
    this.retryAfterMs = opts.retryAfterMs;
    this.status = opts.status;
  }
}

export function toAnalyzerError(error: unknown): AnalyzerError {
  if (error instanceof AnalyzerError) return error;
  if (error instanceof Error && error.name === 'AbortError') return new AnalyzerError('aborted', 'Aborted');
  const message = error instanceof Error ? error.message : String(error);
  return new AnalyzerError('unknown', message);
}
