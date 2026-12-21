/**
 * Analyzer interface. Every provider (Gemini, a future on-device model, the mock)
 * implements this, so the capture loop never depends on a specific provider.
 */
import { AnalyzerError, FRAMING_STYLES, Frame, Suggestion } from './types';

export interface Analyzer {
  /** Short name for status display, e.g. "Mock" or "Gemini". */
  readonly name: string;
  /**
   * Analyze one frame. Resolves with a validated suggestion or rejects with an
   * AnalyzerError. Must stop work and reject when `signal` aborts.
   */
  analyze(frame: Frame, signal: AbortSignal): Promise<Suggestion>;
}

type MockOptions = {
  /** Simulated network + model latency. */
  latencyMs?: number;
  /** Every Nth call fails with a rate-limit error, to exercise backoff. 0 = never. */
  failEvery?: number;
  random?: () => number;
};

const MOCK_TIPS = [
  'Move subject onto the left third',
  'Step closer, fill the frame',
  'Lower the camera slightly',
  'Leave space where they look',
  'Center it, symmetry works here',
  'Use the line to lead in',
];

/**
 * Fake analyzer for testing the loop and overlay without a key or network.
 * Returns plausible suggestions whose subject position drifts slowly.
 */
export class MockAnalyzer implements Analyzer {
  readonly name = 'Mock';
  private calls = 0;
  private x = 0.5;
  private y = 0.5;
  private readonly latencyMs: number;
  private readonly failEvery: number;
  private readonly random: () => number;

  constructor(opts: MockOptions = {}) {
    this.latencyMs = opts.latencyMs ?? 900;
    this.failEvery = opts.failEvery ?? 7;
    this.random = opts.random ?? Math.random;
  }

  analyze(_frame: Frame, signal: AbortSignal): Promise<Suggestion> {
    this.calls += 1;
    const call = this.calls;

    return new Promise<Suggestion>((resolve, reject) => {
      if (signal.aborted) {
        reject(new AnalyzerError('aborted', 'Aborted'));
        return;
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        if (this.failEvery > 0 && call % this.failEvery === 0) {
          reject(new AnalyzerError('rate_limit', 'Mock rate limit', { status: 429 }));
          return;
        }
        resolve(this.next());
      }, this.latencyMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new AnalyzerError('aborted', 'Aborted'));
      };
      signal.addEventListener('abort', onAbort);
    });
  }

  private next(): Suggestion {
    const r = this.random;
    this.x = Math.min(0.9, Math.max(0.1, this.x + (r() - 0.5) * 0.15));
    this.y = Math.min(0.9, Math.max(0.1, this.y + (r() - 0.5) * 0.15));
    return {
      subjectX: this.x,
      subjectY: this.y,
      idealZoomFactor: 1 + Math.round(r() * 10) / 10,
      tip: MOCK_TIPS[Math.floor(r() * MOCK_TIPS.length)],
      subject: 'test subject',
      style: FRAMING_STYLES[Math.floor(r() * FRAMING_STYLES.length)],
    };
  }
}
