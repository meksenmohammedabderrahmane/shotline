/**
 * Validation of the model's JSON output. Anything that does not fit is rejected
 * (the scan fails with 'invalid_response'); values that fit loosely are clamped.
 * Pure, unit tested.
 */
import { AnalyzerError, FRAMING_STYLES, FramingStyle, Suggestion } from './types';

export const LIMITS = {
  tipMaxWords: 8,
  subjectMaxWords: 4,
  /** Zoom factors above this are treated as this (the camera clamps further). */
  maxZoomFactor: 10,
} as const;

function invalid(reason: string): never {
  throw new AnalyzerError('invalid_response', `Invalid model output: ${reason}`);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function num(obj: Record<string, unknown>, key: string): number {
  const v = obj[key];
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) invalid(`${key} is not a number`);
  return n;
}

/** First `max` words of `s`, whitespace collapsed, without trailing punctuation dangling. */
export function limitWords(s: string, max: number): string {
  const words = s.trim().split(/\s+/).filter(Boolean);
  const kept = words.slice(0, max).join(' ');
  return words.length > max ? kept.replace(/[,;:\-–—]+$/, '') : kept;
}

function text(obj: Record<string, unknown>, key: string, maxWords: number): string {
  const v = obj[key];
  if (typeof v !== 'string') invalid(`${key} is not a string`);
  const out = limitWords(v, maxWords);
  if (!out) invalid(`${key} is empty`);
  return out;
}

export function parseSuggestion(raw: unknown): Suggestion {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      invalid('not JSON');
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid('not an object');
  const obj = value as Record<string, unknown>;

  const style = obj.style;
  if (typeof style !== 'string' || !(FRAMING_STYLES as readonly string[]).includes(style)) {
    invalid('unknown style');
  }

  return {
    subjectX: clamp(num(obj, 'subjectX'), 0, 1),
    subjectY: clamp(num(obj, 'subjectY'), 0, 1),
    idealZoomFactor: clamp(num(obj, 'idealZoomFactor'), 1, LIMITS.maxZoomFactor),
    tip: text(obj, 'tip', LIMITS.tipMaxWords),
    subject: text(obj, 'subject', LIMITS.subjectMaxWords),
    style: style as FramingStyle,
  };
}
