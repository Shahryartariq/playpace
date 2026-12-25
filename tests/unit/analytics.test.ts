import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanHit, cleanUrl, guardAnalytics } from '@/lib/analytics';

const SITE = 'https://getplaypace.vercel.app';
const LOOKUP = 'PLsecretList00000001';
const COLLECT = 'https://region1.google-analytics.com/g/collect';

describe('cleanUrl', () => {
  it.each([
    [`${SITE}/?q=p%3A${LOOKUP}&m=range&a=3&b=9&s=2`, `${SITE}/`],
    [`${SITE}/ur?q=p:${LOOKUP}&utm_source=x&gclid=1#faq`, `${SITE}/ur?utm_source=x&gclid=1`],
    [`${SITE}/speed-calculator`, `${SITE}/speed-calculator`],
    [`https://www.youtube.com/playlist?list=${LOOKUP}`, 'https://www.youtube.com/'],
    ['https://www.youtube.com/@somechannel', 'https://www.youtube.com/'],
    [`mailto:?body=${LOOKUP}`, ''],
  ])('%s becomes %s', (from, to) => {
    expect(cleanUrl(from, SITE)).toBe(to);
  });
});

it('knows its own address without the port, as Analytics writes it', () => {
  expect(cleanUrl('http://localhost/es?q=x&utm_source=y', 'http://localhost:3000')).toBe('http://localhost/es?utm_source=y');
});

describe('cleanHit', () => {
  it('removes what was looked up from every field, and keeps the rest', () => {
    const hit = new URLSearchParams({
      v: '2',
      en: 'click',
      dl: `${SITE}/?q=p:${LOOKUP}`,
      dr: `${SITE}/es?q=p:${LOOKUP}&s=2`,
      dt: 'Playlist length calculator',
      'ep.link_url': `https://wa.me/?text=${LOOKUP}`,
      'ep.search_term': `p:${LOOKUP}`,
      'ep.link_domain': 'wa.me',
    }).toString();
    const out = new URLSearchParams(cleanHit(hit, SITE));
    expect(Object.fromEntries(out)).toEqual({
      v: '2',
      en: 'click',
      dl: `${SITE}/`,
      dr: `${SITE}/es`,
      dt: 'Playlist length calculator',
      'ep.link_url': 'https://wa.me/',
      'ep.link_domain': 'wa.me',
    });
  });
});

describe('guardAnalytics', () => {
  afterEach(() => vi.unstubAllGlobals());

  function browser() {
    const sent: string[] = [];
    const record = (url: unknown, body?: unknown) => sent.push(`${String(url)} ${String(body ?? '')}`);
    const win = {
      location: { origin: SITE },
      fetch: vi.fn(async (url: unknown, init?: { body?: unknown }) => record(url, init?.body)),
      navigator: { sendBeacon: vi.fn((url: unknown, body?: unknown) => record(url, body) > 0) },
    };
    guardAnalytics(win as unknown as Window & typeof globalThis);
    return { win, sent };
  }

  it('cleans hits sent by fetch and by beacon, in the address and in every line of the body', async () => {
    const { win, sent } = browser();
    const query = new URLSearchParams({ v: '2', dl: `${SITE}/?q=p:${LOOKUP}` });
    const body = [`en=page_view&dl=${encodeURIComponent(`${SITE}/?q=${LOOKUP}`)}`, `en=view_search_results&ep.search_term=${LOOKUP}`].join('\r\n');
    await win.fetch(`${COLLECT}?${query}`, { body });
    win.navigator.sendBeacon(`${COLLECT}?${query}`, body);
    expect(sent).toHaveLength(2);
    for (const hit of sent) {
      expect(hit).not.toContain(LOOKUP);
      expect(hit).toContain('en=page_view');
      expect(hit).toContain('en=view_search_results');
    }
  });

  it('leaves every other request alone', async () => {
    const { win, sent } = browser();
    await win.fetch(`/api/playlist?src=p%3A${LOOKUP}`);
    win.navigator.sendBeacon('https://example.com/x', `a=${LOOKUP}`);
    expect(sent).toEqual([`/api/playlist?src=p%3A${LOOKUP} `, `https://example.com/x a=${LOOKUP}`]);
  });

  it('does not send a hit it cannot read', () => {
    const { win, sent } = browser();
    win.navigator.sendBeacon(COLLECT, new Blob([LOOKUP]));
    expect(sent.join()).not.toContain(LOOKUP);
    expect(sent).toHaveLength(0);
  });
});
