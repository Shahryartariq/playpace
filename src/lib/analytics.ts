/**
 * Google Analytics reads the page address by itself, and on Playpace the address holds what a person
 * looked up (?q=…). It also reports links people click, searches and form addresses. None of that is
 * needed to count visits, so every hit is cleaned in the browser before it leaves.
 */

/** Parts of an address that say where a visit came from, not what was looked up. */
const CAMPAIGN = /^(utm_\w+|gclid|gbraid|wbraid|dclid|fbclid)$/;

/** Our own addresses keep their path and campaign; other sites are cut to their domain. */
export function cleanUrl(value: string, origin: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return '';
  }
  if (!/^https?:$/.test(url.protocol)) return '';
  // Compared by name, because Analytics leaves the port out of addresses.
  if (url.hostname !== new URL(origin).hostname) return `${url.origin}/`;
  for (const key of [...url.searchParams.keys()]) if (!CAMPAIGN.test(key)) url.searchParams.delete(key);
  url.hash = '';
  return url.href;
}

/** Cleans one hit, written as a query string. */
export function cleanHit(hit: string, origin: string): string {
  const params = new URLSearchParams(hit);
  params.delete('ep.search_term');
  for (const [key, value] of [...params]) {
    if (/^[a-z][a-z\d+.-]*:/i.test(value) && (value.includes('//') || value.startsWith('mailto:'))) {
      params.set(key, cleanUrl(value, origin));
    }
  }
  return params.toString();
}

/** Google's address for hits, on whichever of its hosts. */
const isHit = (url: string) => /^https:\/\/[^/]+\/g\/collect(\?|$)/.test(url);

/** Wraps the two ways Analytics sends hits. Call it before Analytics loads. */
export function guardAnalytics(win: Window & typeof globalThis): void {
  const { origin } = win.location;
  const cleanAddress = (url: string) => {
    const [base, query] = url.split('?', 2);
    return query ? `${base}?${cleanHit(query, origin)}` : url;
  };
  /** A body has one hit per line. */
  const cleanBody = (body: string) =>
    body
      .split(/\r?\n/)
      .map((line) => cleanHit(line, origin))
      .join('\r\n');

  const send = win.fetch.bind(win);
  win.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isHit(url)) return send(input, init);
    if (input instanceof Request || (init?.body && typeof init.body !== 'string')) return Promise.resolve(new Response(null, { status: 204 }));
    return send(cleanAddress(url), init?.body ? { ...init, body: cleanBody(init.body as string) } : init);
  };

  const beacon = win.navigator.sendBeacon.bind(win.navigator);
  win.navigator.sendBeacon = (input, body) => {
    const url = String(input);
    if (!isHit(url)) return beacon(input, body);
    if (body && typeof body !== 'string') return true;
    return beacon(cleanAddress(url), body ? cleanBody(body as string) : body);
  };
}

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** Loads Google Analytics once, after the page is ready, with the guard in place. */
export function startAnalytics(id: string): void {
  if (window.dataLayer) return;
  guardAnalytics(window);
  const layer: unknown[] = (window.dataLayer = []);
  // gtag.js only understands real `arguments` objects, not arrays.
  const gtag: (...args: unknown[]) => void = function () {
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  };
  gtag('js', new Date());
  gtag('config', id, { anonymize_ip: true });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}
