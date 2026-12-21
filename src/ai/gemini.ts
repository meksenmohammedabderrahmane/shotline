/**
 * Gemini client: calls the Gemini REST API directly from the phone with the
 * user's own key. No backend. Used for framing (GeminiAnalyzer) and for the
 * AI auto-edit (src/edit/aiEdit.ts).
 *
 * The key goes in the x-goog-api-key header, never in the URL, and is never
 * logged.
 */
import { GEMINI_MODEL } from '../config';
import type { Analyzer } from './analyzer';
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, USER_PROMPT } from './prompt';
import { parseSuggestion } from './schema';
import { AnalyzerError, Frame, Suggestion } from './types';

const MODEL_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`;
const ENDPOINT = `${MODEL_URL}:generateContent`;

/** One JSON-mode request: an image plus instructions, answered in a schema. */
export type JsonRequest = {
  system: string;
  user: string;
  schema: object;
  temperature: number;
  maxOutputTokens: number;
};

export function buildRequestBody(frame: Frame, req: JsonRequest) {
  return {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [
      {
        role: 'user',
        parts: [{ inlineData: { mimeType: frame.mimeType, data: frame.base64 } }, { text: req.user }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: req.schema,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
    },
  };
}

const ANALYZE_REQUEST: JsonRequest = {
  system: SYSTEM_PROMPT,
  user: USER_PROMPT,
  schema: RESPONSE_SCHEMA,
  temperature: 0.4,
  maxOutputTokens: 256,
};

/** "30s" or "1.5s" (protobuf Duration JSON) to milliseconds. */
export function parseRetryDelay(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(value.trim());
  return m ? Math.round(parseFloat(m[1]) * 1000) : undefined;
}

type ErrorBody = {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: { '@type'?: string; reason?: string; retryDelay?: string }[];
  };
};

/** Map an HTTP error response to an AnalyzerError. */
export function errorFromResponse(status: number, body: unknown, retryAfterHeader: string | null): AnalyzerError {
  const err = (body as ErrorBody | null)?.error;
  const details = Array.isArray(err?.details) ? err.details : [];
  const reason = details.find((d) => typeof d?.reason === 'string')?.reason;
  const retryInfo = details.find((d) => d?.['@type']?.endsWith('RetryInfo'));
  const headerMs = retryAfterHeader && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) * 1000 : undefined;
  const retryAfterMs = parseRetryDelay(retryInfo?.retryDelay) ?? headerMs;
  const message = `Gemini HTTP ${status}${err?.status ? ` ${err.status}` : ''}`;

  if (status === 401 || status === 403 || reason === 'API_KEY_INVALID' || reason === 'API_KEY_SERVICE_BLOCKED') {
    return new AnalyzerError('auth', message, { status });
  }
  if (status === 429) return new AnalyzerError('rate_limit', message, { status, retryAfterMs });
  if (status >= 500) return new AnalyzerError('server', message, { status, retryAfterMs });
  return new AnalyzerError('unknown', message, { status });
}

type GenerateResponse = {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
};

/** Pull the JSON text out of a generateContent response. */
export function textFromResponse(body: unknown): string {
  const r = body as GenerateResponse | null;
  if (r?.promptFeedback?.blockReason) {
    throw new AnalyzerError('invalid_response', `Blocked: ${r.promptFeedback.blockReason}`);
  }
  const candidate = r?.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  if (!text) {
    throw new AnalyzerError('invalid_response', `No output${candidate?.finishReason ? ` (${candidate.finishReason})` : ''}`);
  }
  return text;
}

export function suggestionFromResponse(body: unknown): Suggestion {
  return parseSuggestion(textFromResponse(body));
}

/** Send one JSON-mode request and return the model's JSON text. Errors are AnalyzerErrors. */
export async function generateJson(
  apiKey: string,
  frame: Frame,
  req: JsonRequest,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const key = apiKey.trim();
  if (!key) throw new AnalyzerError('no_key', 'No API key');
  if (signal.aborted) throw new AnalyzerError('aborted', 'Aborted');

  let response: Response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(buildRequestBody(frame, req)),
      signal,
    });
  } catch (e) {
    if (signal.aborted || (e instanceof Error && e.name === 'AbortError')) {
      throw new AnalyzerError('aborted', 'Aborted');
    }
    throw new AnalyzerError('network', 'Network request failed');
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    if (signal.aborted) throw new AnalyzerError('aborted', 'Aborted');
    if (response.ok) throw new AnalyzerError('invalid_response', 'Response is not JSON');
  }
  if (!response.ok) throw errorFromResponse(response.status, body, response.headers.get('retry-after'));
  return textFromResponse(body);
}

export class GeminiAnalyzer implements Analyzer {
  readonly name = 'Gemini';

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async analyze(frame: Frame, signal: AbortSignal): Promise<Suggestion> {
    return parseSuggestion(await generateJson(this.apiKey, frame, ANALYZE_REQUEST, signal, this.fetchImpl));
  }
}

/**
 * Check a key without spending a generation request: read the model's metadata.
 * Resolves when the key works with GEMINI_MODEL, rejects with an AnalyzerError.
 */
export async function checkApiKey(apiKey: string, signal: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<void> {
  const key = apiKey.trim();
  if (!key) throw new AnalyzerError('no_key', 'No API key');
  let response: Response;
  try {
    response = await fetchImpl(MODEL_URL, { method: 'GET', headers: { 'x-goog-api-key': key }, signal });
  } catch (e) {
    if (signal.aborted || (e instanceof Error && e.name === 'AbortError')) throw new AnalyzerError('aborted', 'Aborted');
    throw new AnalyzerError('network', 'Network request failed');
  }
  if (response.ok) return;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Error without a JSON body.
  }
  throw errorFromResponse(response.status, body, response.headers.get('retry-after'));
}
