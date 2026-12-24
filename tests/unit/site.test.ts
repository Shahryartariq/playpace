import { afterEach, describe, expect, it, vi } from 'vitest';
import { absoluteUrl, gaMeasurementId, siteUrl } from '@/lib/site';

afterEach(() => vi.unstubAllEnvs());

describe('site address', () => {
  it.each([
    ['', 'https://getplaypace.vercel.app'],
    ['https://example.com/', 'https://example.com'],
    [' https://example.com ', 'https://example.com'],
    ['http://localhost:3000', 'http://localhost:3000'],
    // A typo must not take every page down, so anything that isn't a web address is ignored.
    ['example.com', 'https://getplaypace.vercel.app'],
    ['https://', 'https://getplaypace.vercel.app'],
    ['javascript:alert(1)', 'https://getplaypace.vercel.app'],
  ])('SITE_URL=%j gives %s', (value, expected) => {
    vi.stubEnv('SITE_URL', value);
    expect(siteUrl()).toBe(expected);
    expect(() => new URL(absoluteUrl('/privacy'))).not.toThrow();
  });

  it('only accepts a real Analytics ID', () => {
    vi.stubEnv('GA_MEASUREMENT_ID', ' G-ABC1234567 ');
    expect(gaMeasurementId()).toBe('G-ABC1234567');
    for (const bad of ['', 'UA-1234-1', "G-ABC');alert(1)//"]) {
      vi.stubEnv('GA_MEASUREMENT_ID', bad);
      expect(gaMeasurementId()).toBeNull();
    }
  });
});
