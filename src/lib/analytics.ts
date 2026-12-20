/**
 * Which Meta event a link click becomes. Pure so it can be unit-tested; the
 * DOM listener that calls it lives in components/Analytics.tsx.
 *
 * Every link on the site is covered automatically, so a CTA added later is
 * tracked without anyone remembering to tag it. A link can still pin its own
 * name with data-cta="…" when its visible text is likely to change.
 */

export type MetaEvent = {
  /** 'track' for Meta's standard events, 'trackCustom' for our own. */
  kind: 'track' | 'trackCustom';
  name: string;
  params: Record<string, string | string[]>;
};

export type Region = 'header' | 'menu' | 'footer' | 'main';

export interface LinkClick {
  /** The anchor's resolved href. */
  href: string;
  /** window.location.origin, to tell internal links from outbound ones. */
  origin: string;
  /** The page the click happened on (window.location.pathname). */
  page: string;
  /** Visible label, or the data-cta override. */
  label: string;
  region: Region;
}

/**
 * Paths whose last segment is personal or secret: /check/<base64 of name|dob>,
 * /r/<report access token>, and order ids. Meta must only ever see the
 * template, never the value.
 */
const PRIVATE: readonly (readonly [RegExp, string])[] = [
  [/^\/check\/[^/]+/, '/check/:id'],
  [/^\/r\/[^/]+/, '/r/:token'],
  [/^\/checkout\/[^/]+/, '/checkout/:id'],
  [/^\/thank-you\/[^/]+/, '/thank-you/:id'],
];

export function routeTemplate(pathname: string): string {
  for (const [re, tpl] of PRIVATE) if (re.test(pathname)) return tpl;
  return pathname;
}

const WHATSAPP_HOSTS = new Set(['wa.me', 'api.whatsapp.com', 'web.whatsapp.com']);

export function classifyLink(c: LinkClick): MetaEvent | null {
  let url: URL;
  try { url = new URL(c.href, c.origin); } catch { return null; }

  const base = {
    cta: c.label.replace(/\s+/g, ' ').trim().slice(0, 60),
    position: c.region,
    page: routeTemplate(c.page),
  };

  if (url.protocol === 'mailto:') return { kind: 'track', name: 'Contact', params: { ...base, method: 'email' } };
  if (url.protocol === 'tel:') return { kind: 'track', name: 'Contact', params: { ...base, method: 'phone' } };
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (WHATSAPP_HOSTS.has(url.hostname)) return { kind: 'track', name: 'Contact', params: { ...base, method: 'whatsapp' } };
  if (url.origin !== c.origin) {
    return { kind: 'trackCustom', name: 'ClickOutbound', params: { ...base, destination: url.hostname } };
  }

  const path = url.pathname.replace(/\/+$/, '') || '/';
  const params = { ...base, destination: routeTemplate(path) };

  const start = path.match(/^\/start\/([^/]+)$/);
  if (start) return { kind: 'trackCustom', name: 'ClickGetReport', params: { ...params, content_ids: [start[1]] } };

  if (path === '/check') return { kind: 'trackCustom', name: 'ClickFreeCheck', params };

  const report = path.match(/^\/reports(?:\/([^/]+))?$/);
  if (report) {
    return {
      kind: 'trackCustom', name: 'ClickViewReport',
      params: report[1] ? { ...params, content_ids: [report[1]] } : params,
    };
  }

  if (/^\/r\/[^/]+$/.test(path)) return { kind: 'trackCustom', name: 'ClickReadReport', params };

  return { kind: 'trackCustom', name: 'ClickNav', params };
}
