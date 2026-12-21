import { MockAnalyzer } from '../src/ai/analyzer';
import { AnalyzerError, FRAMING_STYLES, Frame, toAnalyzerError } from '../src/ai/types';
import { backoffDelay } from '../src/camera/backoff';
import { planFrame } from '../src/camera/framePlan';
import { statusLabel } from '../src/ui/StatusChip';

describe('backoffDelay', () => {
  const cfg = { baseMs: 2000, maxMs: 60000 };
  const mid = () => 0.5; // jitter factor exactly 1.0

  it('is 0 before any failure', () => {
    expect(backoffDelay(0, cfg, undefined, mid)).toBe(0);
    expect(backoffDelay(-1, cfg, undefined, mid)).toBe(0);
    expect(backoffDelay(NaN, cfg, undefined, mid)).toBe(0);
  });

  it('doubles per failure and caps', () => {
    expect(backoffDelay(1, cfg, undefined, mid)).toBe(2000);
    expect(backoffDelay(2, cfg, undefined, mid)).toBe(4000);
    expect(backoffDelay(3, cfg, undefined, mid)).toBe(8000);
    expect(backoffDelay(10, cfg, undefined, mid)).toBe(60000);
    expect(backoffDelay(1000, cfg, undefined, mid)).toBe(60000);
  });

  it('applies ±20% jitter', () => {
    expect(backoffDelay(1, cfg, undefined, () => 0)).toBe(1600);
    expect(backoffDelay(1, cfg, undefined, () => 1)).toBe(2400);
  });

  it('honors a longer server retry time', () => {
    expect(backoffDelay(1, cfg, 30000, mid)).toBe(30000);
    expect(backoffDelay(3, cfg, 1000, mid)).toBe(8000);
  });
});

describe('planFrame', () => {
  it('crops 16:9 then shrinks the long side to 512', () => {
    const plan = planFrame(3024, 4032, '16:9', 512);
    expect(plan.crop).toEqual({ originX: 378, originY: 0, width: 2268, height: 4032 });
    expect(plan.resize).toEqual({ width: 288, height: 512 });
  });

  it('handles 4:3 and 1:1', () => {
    expect(planFrame(3024, 4032, '4:3', 512).resize).toEqual({ width: 384, height: 512 });
    expect(planFrame(3024, 4032, '1:1', 512).resize).toEqual({ width: 512, height: 512 });
  });

  it('never upscales', () => {
    expect(planFrame(300, 400, '4:3', 512).resize).toEqual({ width: 300, height: 400 });
  });

  it('survives bad input', () => {
    expect(planFrame(0, 0, '4:3', 512).resize).toEqual({ width: 0, height: 0 });
    expect(planFrame(300, 400, '4:3', NaN).resize).toEqual({ width: 300, height: 400 });
  });
});

describe('MockAnalyzer', () => {
  const frame: Frame = { base64: '', mimeType: 'image/jpeg', width: 288, height: 512 };

  it('returns in-range suggestions', async () => {
    const mock = new MockAnalyzer({ latencyMs: 1, failEvery: 0 });
    for (let i = 0; i < 5; i++) {
      const s = await mock.analyze(frame, new AbortController().signal);
      expect(s.subjectX).toBeGreaterThanOrEqual(0);
      expect(s.subjectX).toBeLessThanOrEqual(1);
      expect(s.idealZoomFactor).toBeGreaterThanOrEqual(1);
      expect(FRAMING_STYLES).toContain(s.style);
      expect(s.tip.split(/\s+/).length).toBeLessThanOrEqual(8);
    }
  });

  it('fails every Nth call with a rate limit', async () => {
    const mock = new MockAnalyzer({ latencyMs: 1, failEvery: 2 });
    await expect(mock.analyze(frame, new AbortController().signal)).resolves.toBeDefined();
    await expect(mock.analyze(frame, new AbortController().signal)).rejects.toMatchObject({ kind: 'rate_limit' });
  });

  it('rejects when aborted', async () => {
    const mock = new MockAnalyzer({ latencyMs: 1000, failEvery: 0 });
    const controller = new AbortController();
    const pending = mock.analyze(frame, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' });
  });
});

describe('toAnalyzerError', () => {
  it('keeps AnalyzerError, maps AbortError and anything else', () => {
    const e = new AnalyzerError('network', 'x');
    expect(toAnalyzerError(e)).toBe(e);
    const abort = new Error('stop');
    abort.name = 'AbortError';
    expect(toAnalyzerError(abort).kind).toBe('aborted');
    expect(toAnalyzerError('boom').kind).toBe('unknown');
  });
});

describe('statusLabel', () => {
  it('describes each phase', () => {
    expect(statusLabel({ phase: 'off' }, 0)).toBe('AI off');
    expect(statusLabel({ phase: 'idle' }, 0)).toBe('Tap Scan to find a shot');
    expect(statusLabel({ phase: 'scanning' }, 0)).toBe('Looking for a shot…');
    expect(statusLabel({ phase: 'guiding', hint: 'Move right and up' }, 0)).toBe('Move right and up');
    expect(statusLabel({ phase: 'guiding', hint: null }, 0)).toBe('Hold it there…');
    expect(statusLabel({ phase: 'zooming', finalZoom: 1.84 }, 0)).toBe('Centered. Zooming to 1.8x');
    expect(statusLabel({ phase: 'framed' }, 0)).toBe('Framed. Take the shot');
  });

  it('shows the last error, with a countdown while scanning is blocked', () => {
    expect(statusLabel({ phase: 'idle', error: 'rate_limit', retryAt: 4500 }, 1000)).toBe('Rate limited · wait 4s');
    expect(statusLabel({ phase: 'idle', error: 'timeout', retryAt: 900 }, 1000)).toBe('AI too slow · tap Scan to retry');
    expect(statusLabel({ phase: 'idle', error: 'auth' }, 0)).toBe('API key rejected · tap Scan to retry');
  });
});
