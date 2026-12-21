import { checkApiKey } from '../src/ai/gemini';
import { DEFAULT_PREFS, maskKey, normalizeKey, parsePrefs } from '../src/storage/settings';

describe('settings', () => {
  it('parses stored prefs and falls back to defaults', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"aiFraming":false,"onboarded":true,"aiEdit":"yes"}')).toEqual({
      aiFraming: false,
      aiEdit: true,
      onboarded: true,
      androidMaxZoom: 8,
    });
  });

  it('keeps a valid Android max zoom and rejects bad ones', () => {
    expect(parsePrefs('{"androidMaxZoom":15}').androidMaxZoom).toBe(15);
    for (const bad of ['1', '0', '500', '"10"', 'null']) {
      expect(parsePrefs(`{"androidMaxZoom":${bad}}`).androidMaxZoom).toBe(8);
    }
  });

  it('cleans pasted keys', () => {
    expect(normalizeKey('  abc-123_XY \n')).toBe('abc-123_XY');
    expect(normalizeKey('"abc def"')).toBe('abcdef');
    expect(normalizeKey('   ')).toBe('');
  });

  it('masks keys for display', () => {
    expect(maskKey('abcdefgh1234')).toBe('••••1234');
    expect(maskKey('abc')).toBe('••••');
  });
});

describe('checkApiKey', () => {
  const response = (status: number, body: unknown = {}) =>
    ({ ok: status === 200, status, headers: { get: () => null }, json: async () => body }) as unknown as Response;

  it('reads model metadata with the key in a header', async () => {
    const fetchMock = jest.fn(async (_url: string, _init: RequestInit) => response(200));
    await checkApiKey('k-123', new AbortController().signal, fetchMock as unknown as typeof fetch);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain('k-123');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k-123');
  });

  it('reports a rejected key as auth', async () => {
    const bad = jest.fn(async () => response(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } }));
    await expect(
      checkApiKey('k', new AbortController().signal, bad as unknown as typeof fetch),
    ).rejects.toMatchObject({ kind: 'auth' });
    await expect(checkApiKey(' ', new AbortController().signal)).rejects.toMatchObject({ kind: 'no_key' });
  });
});
