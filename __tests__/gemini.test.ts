import {
  GeminiAnalyzer,
  buildRequestBody,
  errorFromResponse,
  parseRetryDelay,
  suggestionFromResponse,
} from '../src/ai/gemini';
import { limitWords, parseSuggestion } from '../src/ai/schema';
import { AnalyzerError, Frame } from '../src/ai/types';

const frame: Frame = { base64: 'AAAA', mimeType: 'image/jpeg', width: 288, height: 512 };
const good = {
  subjectX: 0.62,
  subjectY: 0.35,
  idealZoomFactor: 1.8,
  style: 'thirds',
  subject: 'sunlit palm tree',
  tip: 'Wait for the cloud to pass',
};

function kindOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AnalyzerError ? e.kind : 'other';
  }
  return undefined;
}

describe('parseSuggestion', () => {
  it('accepts valid output, as object or JSON text', () => {
    expect(parseSuggestion(good)).toEqual(good);
    expect(parseSuggestion(JSON.stringify(good))).toEqual(good);
  });

  it('clamps numbers into range', () => {
    const s = parseSuggestion({ ...good, subjectX: 1.4, subjectY: -0.2, idealZoomFactor: 0.5 });
    expect(s.subjectX).toBe(1);
    expect(s.subjectY).toBe(0);
    expect(s.idealZoomFactor).toBe(1);
    expect(parseSuggestion({ ...good, idealZoomFactor: 40 }).idealZoomFactor).toBe(10);
    expect(parseSuggestion({ ...good, subjectX: '0.5' }).subjectX).toBe(0.5);
  });

  it('trims the tip to 8 words and the subject to 4', () => {
    const s = parseSuggestion({
      ...good,
      tip: 'Step two paces left so the tree frames the sunset nicely',
      subject: 'old  red  wooden fishing boat',
    });
    expect(s.tip).toBe('Step two paces left so the tree frames');
    expect(s.subject).toBe('old red wooden fishing');
  });

  it('rejects broken output', () => {
    expect(kindOf(() => parseSuggestion('not json'))).toBe('invalid_response');
    expect(kindOf(() => parseSuggestion([good]))).toBe('invalid_response');
    expect(kindOf(() => parseSuggestion({ ...good, style: 'golden_spiral' }))).toBe('invalid_response');
    expect(kindOf(() => parseSuggestion({ ...good, subjectX: 'left' }))).toBe('invalid_response');
    expect(kindOf(() => parseSuggestion({ ...good, idealZoomFactor: NaN }))).toBe('invalid_response');
    expect(kindOf(() => parseSuggestion({ ...good, tip: '   ' }))).toBe('invalid_response');
    const { subject: _omit, ...missing } = good;
    expect(kindOf(() => parseSuggestion(missing))).toBe('invalid_response');
  });

  it('limitWords drops dangling punctuation', () => {
    expect(limitWords('one two, three', 2)).toBe('one two');
    expect(limitWords('  a  b ', 5)).toBe('a b');
  });
});

describe('Gemini response handling', () => {
  it('builds a JSON-mode request with the image first', () => {
    const body = buildRequestBody(frame, {
      system: 'sys',
      user: 'go',
      schema: { type: 'OBJECT' },
      temperature: 0.4,
      maxOutputTokens: 256,
    });
    expect(body.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } });
    expect(body.contents[0].parts[1]).toEqual({ text: 'go' });
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema).toEqual({ type: 'OBJECT' });
  });

  it('extracts the text part and skips thoughts', () => {
    const body = {
      candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: JSON.stringify(good) }] } }],
    };
    expect(suggestionFromResponse(body)).toEqual(good);
  });

  it('rejects blocked or empty responses', () => {
    expect(kindOf(() => suggestionFromResponse({ promptFeedback: { blockReason: 'SAFETY' } }))).toBe('invalid_response');
    expect(kindOf(() => suggestionFromResponse({ candidates: [{ finishReason: 'MAX_TOKENS' }] }))).toBe('invalid_response');
    expect(kindOf(() => suggestionFromResponse(null))).toBe('invalid_response');
  });

  it('parses retry delays', () => {
    expect(parseRetryDelay('30s')).toBe(30000);
    expect(parseRetryDelay('1.5s')).toBe(1500);
    expect(parseRetryDelay('soon')).toBeUndefined();
    expect(parseRetryDelay(undefined)).toBeUndefined();
  });

  it('maps HTTP errors', () => {
    const badKey = { error: { code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
    expect(errorFromResponse(400, badKey, null).kind).toBe('auth');
    expect(errorFromResponse(403, {}, null).kind).toBe('auth');
    const limited = {
      error: { code: 429, details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '21s' }] },
    };
    const e = errorFromResponse(429, limited, null);
    expect(e.kind).toBe('rate_limit');
    expect(e.retryAfterMs).toBe(21000);
    expect(errorFromResponse(429, null, '5').retryAfterMs).toBe(5000);
    expect(errorFromResponse(503, null, null).kind).toBe('server');
    expect(errorFromResponse(400, { error: { status: 'INVALID_ARGUMENT' } }, null).kind).toBe('unknown');
  });
});

describe('GeminiAnalyzer', () => {
  const okResponse = (body: unknown, status = 200) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      json: async () => body,
    }) as unknown as Response;

  it('sends the key in a header, never in the URL', async () => {
    const fetchMock = jest.fn(async (_url: string, _init: RequestInit) =>
      okResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] }),
    );
    const analyzer = new GeminiAnalyzer(' test-key ', fetchMock as unknown as typeof fetch);
    const s = await analyzer.analyze(frame, new AbortController().signal);
    expect(s.subject).toBe('sunlit palm tree');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain('test-key');
    expect(url).toContain(':generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });

  it('reports errors by kind', async () => {
    const signal = new AbortController().signal;
    await expect(new GeminiAnalyzer('').analyze(frame, signal)).rejects.toMatchObject({ kind: 'no_key' });
    const offline = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(new GeminiAnalyzer('k', offline as unknown as typeof fetch).analyze(frame, signal)).rejects.toMatchObject(
      { kind: 'network' },
    );
    const limited = jest.fn(async () => okResponse({ error: { code: 429 } }, 429));
    await expect(new GeminiAnalyzer('k', limited as unknown as typeof fetch).analyze(frame, signal)).rejects.toMatchObject(
      { kind: 'rate_limit' },
    );
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const never = jest.fn();
    await expect(new GeminiAnalyzer('k', never as unknown as typeof fetch).analyze(frame, controller.signal)).rejects.toMatchObject(
      { kind: 'aborted' },
    );
    expect(never).not.toHaveBeenCalled();
  });
});
