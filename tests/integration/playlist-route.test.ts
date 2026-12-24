import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/playlist/route';
import { resetRateLimits } from '@/lib/server/rate-limit';
import type { StreamEvent } from '@/lib/youtube/types';

const get = (src: string | null, headers: Record<string, string> = {}) =>
  GET(new Request(`https://playpace.test/api/playlist${src === null ? '' : `?src=${encodeURIComponent(src)}`}`, { headers }));

const events = async (res: Response) =>
  (await res.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as StreamEvent);

beforeEach(() => {
  resetRateLimits();
  vi.stubEnv('PLAYPACE_SAMPLE_DATA', '1');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/playlist', () => {
  it('streams the details first, then progress, then every video', async () => {
    const res = await get('p:PLplaypaceSampleLong0001');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    const list = await events(res);
    expect(list[0]).toMatchObject({ type: 'meta', meta: { itemCount: 1200 } });
    expect(list.slice(1, -1).every((e) => e.type === 'progress')).toBe(true);
    const last = list.at(-1)!;
    expect(last.type).toBe('done');
    expect(last.type === 'done' && last.data.videos).toHaveLength(1200);
  });

  it.each([null, '', 'nope', 'p:', 'p:../../etc/passwd', `p:${'A'.repeat(5000)}`, 'x:PLplaypaceSampleCourse01', 'p:<script>'])(
    'refuses the source %j',
    async (src) => {
      const res = await get(src);
      expect(res.status).toBe(400);
      expect(await events(res)).toEqual([{ type: 'error', code: 'invalid_input' }]);
    },
  );

  it.each([
    ['p:PLplaypaceNotFound00001', 'not_found'],
    ['p:PLplaypaceQuota00000001', 'quota'],
  ])('ends %s with the reason %s', async (src, code) => {
    expect((await events(await get(src))).at(-1)).toEqual({ type: 'error', code });
  });

  it("refuses calls from other sites' pages, and allows its own", async () => {
    const other = await get('p:PLplaypaceSampleMusic001', { 'sec-fetch-site': 'cross-site' });
    expect(other.status).toBe(403);
    expect(await other.text()).toBe('');
    expect((await get('p:PLplaypaceSampleMusic001', { 'sec-fetch-site': 'same-origin' })).status).toBe(200);
  });

  it('stops one address from using up the quota, without blocking others', async () => {
    const codes = async (ip: string, id: string) =>
      (await events(await get(`p:${id}`, { 'x-real-ip': ip }))).map((e) => (e.type === 'error' ? e.code : e.type));
    // Every sample ID that isn't known gets a small list, so each one is a fresh lookup.
    let refused = 0;
    for (let i = 0; i < 160 && !refused; i++) {
      if ((await codes('203.0.113.1', `PLfreshList${String(i).padStart(6, '0')}`)).includes('rate_limited')) refused = i;
    }
    expect(refused).toBeGreaterThan(10);
    expect(await codes('203.0.113.2', 'PLfreshListOtherViewer')).not.toContain('rate_limited');
  });

  it('never tells the browser what went wrong inside', async () => {
    vi.stubEnv('PLAYPACE_SAMPLE_DATA', '');
    vi.stubEnv('YOUTUBE_API_KEY', 'secret-key');
    vi.stubGlobal('fetch', async (url: URL) => {
      throw new Error(`connect failed for ${String(url)}`);
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await get('p:PLbrokenUpstream00001');
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ type: 'error', code: 'upstream' });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-key');
  });

  it('finishes and keeps a lookup when the viewer leaves early', async () => {
    const reader = (await get('p:PLplaypaceSampleCourse01')).body!.getReader();
    await reader.read();
    await reader.cancel();
    const again = await events(await get('p:PLplaypaceSampleCourse01'));
    expect(again.at(-1)).toMatchObject({ type: 'done' });
  });
});
