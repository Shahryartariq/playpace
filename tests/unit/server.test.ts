import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargeUnits, clientIp, resetRateLimits } from '@/lib/server/rate-limit';
import { loadList } from '@/lib/server/lists';

afterEach(() => {
  resetRateLimits();
  vi.unstubAllEnvs();
});

describe('rate limit by quota units', () => {
  it('allows about three huge lists per address per 10 minutes', () => {
    expect(chargeUnits('1.1.1.1', 202, 0)).toBe(true);
    expect(chargeUnits('1.1.1.1', 202, 1)).toBe(true);
    expect(chargeUnits('1.1.1.1', 202, 2)).toBe(false);
    expect(chargeUnits('2.2.2.2', 202, 3)).toBe(true);
    expect(chargeUnits('1.1.1.1', 202, 10 * 60 * 1000 + 1)).toBe(true);
  });

  it('caps the whole instance per day', () => {
    let ok = 0;
    for (let i = 0; i < 100; i++) if (chargeUnits(`10.0.0.${i}`, 500, i)) ok += 1;
    expect(ok).toBe(18);
  });

  it('groups IPv6 addresses by network', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '2001:db8:1:2:aaaa:bbbb:cccc:dddd' }))).toBe('2001:db8:1:2');
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }))).toBe('203.0.113.9');
  });

  it('groups shortened IPv6 addresses the same way', () => {
    const network = (ip: string) => clientIp(new Headers({ 'x-real-ip': ip }));
    // Two addresses of one /64, written short and long.
    expect(network('2001:db8::1')).toBe(network('2001:0db8:0:0:ffff::2'));
    expect(network('2001:db8::1')).not.toBe(network('2001:db8:0:1::1'));
    expect(network('2001:DB8:1:2::9')).toBe('2001:db8:1:2');
    // An IPv4 address written as IPv6 is one address, not a network everyone shares.
    expect(network('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(network('::1')).toBe('0:0:0:0');
  });
});

describe('loadList', () => {
  it('lets a second viewer join a lookup in progress and see its progress', async () => {
    vi.stubEnv('PLAYPACE_SAMPLE_DATA', '1');
    const source = { kind: 'playlist', id: 'PLplaypaceSampleLong0001' } as const;
    const first: number[] = [];
    const second: number[] = [];
    const a = loadList(source, { onProgress: (n) => first.push(n) });
    await new Promise((r) => setTimeout(r, 5));
    const b = loadList(source, { onProgress: (n) => second.push(n) });
    const [da, db] = await Promise.all([a, b]);
    expect(db).toBe(da);
    expect(second.length).toBeGreaterThan(1);
    expect(second.at(-1)).toBe(1200);
  });

  it('refuses a fresh lookup when the budget is spent, but serves cached lists', async () => {
    vi.stubEnv('PLAYPACE_SAMPLE_DATA', '1');
    const cachedSource = { kind: 'playlist', id: 'PLplaypaceSampleMusic001' } as const;
    await loadList(cachedSource);
    await expect(loadList({ kind: 'playlist', id: 'PLbrandNewList0000001' }, { charge: () => false })).rejects.toMatchObject({
      code: 'rate_limited',
    });
    await expect(loadList(cachedSource, { charge: () => false })).resolves.toMatchObject({ meta: { id: 'PLplaypaceSampleMusic001' } });
  });

  it('needs an API key outside sample mode', async () => {
    vi.stubEnv('PLAYPACE_SAMPLE_DATA', '');
    vi.stubEnv('YOUTUBE_API_KEY', '');
    await expect(loadList({ kind: 'playlist', id: 'PLnoKeyList0000000001' })).rejects.toMatchObject({ code: 'config' });
  });
});

describe('clientIp', () => {
  it("prefers Vercel's own header over ones a client could send elsewhere", () => {
    expect(
      clientIp(new Headers({ 'x-vercel-forwarded-for': '198.51.100.7', 'x-real-ip': '10.0.0.1', 'x-forwarded-for': '6.6.6.6' })),
    ).toBe('198.51.100.7');
    expect(clientIp(new Headers({}))).toBe('unknown');
  });
});
