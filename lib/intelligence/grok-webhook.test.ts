import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { openRoutine, postRoutine, routineCredentials, sealRoutine, testPayload } from './grok-webhook';

const routine = { url: 'https://hooks.grok.com/fictional/test', key: 'fictional-key-123' };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Grok Bot wire contract', () => {
  it('encrypts both values and binds them to this workspace and connection', () => {
    vi.stubEnv('BETTER_AUTH_SECRET', 'synthetic-only-'.repeat(4));
    const sealed = sealRoutine('a', '1', routine);
    expect(sealed).not.toContain(routine.url);
    expect(sealed).not.toContain(routine.key);
    expect(openRoutine('a', '1', sealed)).toEqual(routine);
    expect(() => openRoutine('b', '1', sealed)).toThrow();
    expect(() => openRoutine('a', '2', sealed)).toThrow();
  });
  it.each([
    'http://grok.com/path',
    'https://grok.com/',
    'https://api.cursor.com/hook',
    'https://127.0.0.1/hook',
    'https://grok.com.attacker.test/path',
    'https://grok.com@attacker.test/a',
    'https://foo@grok.com/test',
    'https://grok.com:444/hook',
    'https://grok.com/path#secret',
    'https://localhost/path',
    'https://badgrok.com/hook',
    'https://[::1]/x',
  ])('rejects invalid destination %s', (url) => {
    expect(() => routineCredentials({ ...routine, url })).toThrow();
  });
  it.each(['', 'whsec_never_use', 'xai-credential', 'value\r\nheader: injected'])(
    'rejects wrong credentials',
    (key) => {
      expect(() => routineCredentials({ ...routine, key })).toThrow();
    },
  );
  it.each([
    [200, 'accepted'],
    [202, 'unknown'],
    [302, 'rejected'],
    [401, 'rejected'],
    [408, 'unknown'],
    [429, 'rejected'],
    [502, 'unknown'],
  ])('records HTTP %s without retaining response data or following redirects', async (http, status) => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response('private response', {
          status: Number(http),
          headers: { location: 'https://example.invalid' },
        }),
      );
    vi.stubGlobal('fetch', fetch);
    const payload = testPayload('synthetic');
    expect(await postRoutine({ ...routine, key: 'Authorization: Bearer ' + routine.key }, payload)).toEqual({
      status,
      http,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      routine.url,
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        cache: 'no-store',
        signal: expect.any(AbortSignal),
        headers: { Authorization: 'Bearer ' + routine.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
  });
  it('treats an interrupted POST as unknown and sends once', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error(routine.url));
    vi.stubGlobal('fetch', fetch);
    expect(await postRoutine(routine, testPayload('synthetic'))).toEqual({ status: 'unknown', http: null });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
