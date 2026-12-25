import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/og/route';
import { resetRateLimits } from '@/lib/server/rate-limit';

const COURSE = 'p:PLplaypaceSampleCourse01';
const MUSIC = 'p:PLplaypaceSampleMusic001';

async function card(query: Record<string, string>) {
  const res = await GET(new Request(`https://playpace.test/api/og?${new URLSearchParams(query)}`));
  const bytes = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    type: res.headers.get('content-type'),
    cache: res.headers.get('cache-control'),
    size: [bytes.readUInt32BE(16), bytes.readUInt32BE(20)],
    hash: createHash('sha1').update(bytes).digest('hex'),
  };
}

beforeAll(() => vi.stubEnv('PLAYPACE_SAMPLE_DATA', '1'));
beforeEach(() => resetRateLimits());
afterAll(() => vi.unstubAllEnvs());

describe('GET /api/og', { timeout: 60_000 }, () => {
  it('draws the page card, and falls back to English for unknown languages', async () => {
    const en = await card({});
    expect(en).toMatchObject({ status: 200, type: 'image/png', size: [1200, 630] });
    expect((await card({ l: 'es' })).hash).not.toBe(en.hash);
    expect((await card({ l: 'xx' })).hash).toBe(en.hash);
  });

  it('draws the numbers of a shared result, and changes with its speed', async () => {
    const plain = await card({});
    const course = await card({ q: COURSE });
    expect(course.hash).not.toBe(plain.hash);
    expect((await card({ q: COURSE, s: '1.5' })).hash).not.toBe(course.hash);
  });

  it('counts every list of a shared link, not only the first three', async () => {
    const three = [COURSE, MUSIC, 'v:aaaaaaaaaaa'];
    const all = await card({ q: [...three, 'v:bbbbbbbbbbb', 'v:ccccccccccc'].join(',') });
    // Titles are cut to fit, so only the time and the number of videos can differ.
    expect(all.hash).not.toBe((await card({ q: three.join(',') })).hash);
  });

  it('shows no total when a list is missing from it', async () => {
    const plain = await card({});
    const partial = await card({ q: `${COURSE},p:PLplaypaceNotFound00001` });
    expect(partial.hash).toBe(plain.hash);
    // The list may only be unavailable for a moment, so this answer is kept briefly.
    expect(partial.cache).toContain('s-maxage=300');
  });

  it.each(['nope', 'p:', '%', ','.repeat(500)])('survives q=%j', async (q) => {
    expect((await card({ q })).hash).toBe((await card({})).hash);
  });
});
