'use client';

import Script from 'next/script';
import { useEffect } from 'react';
import { classifyLink, type Region } from '@/lib/analytics';

const PIXEL = process.env.NEXT_PUBLIC_META_PIXEL_ID;

/** Captured on first landing and carried through to the order row. */
const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'] as const;

type Fbq = (...args: unknown[]) => void;
type Call = [method: 'track' | 'trackCustom', event: string, params: Record<string, unknown>, options?: { eventID: string }];
type PixelWindow = Window & { fbq?: Fbq; __arq?: Call[] };

/**
 * Events fired on mount (ViewContent on a report page, say) can run before the
 * pixel snippet below has defined fbq — on a direct landing from an ad they
 * did, and were silently lost. Calls made too early wait here and the snippet
 * replays them straight after its own init and PageView.
 */
function send(call: Call): void {
  if (!PIXEL) return;
  const w = window as PixelWindow;
  if (typeof w.fbq === 'function') w.fbq(...call);
  else (w.__arq ??= []).push(call);
}

/** Fire a standard Meta event. No-ops when the pixel is not configured. */
export function track(event: string, params?: Record<string, unknown>, eventId?: string): void {
  send(eventId ? ['track', event, params ?? {}, { eventID: eventId }] : ['track', event, params ?? {}]);
}

/** Fire one of our own (non-standard) Meta events. No-ops when the pixel is not configured. */
export function trackCustom(event: string, params?: Record<string, unknown>): void {
  send(['trackCustom', event, params ?? {}]);
}

function regionOf(a: Element): Region {
  const marked = a.closest('[data-cta-region]')?.getAttribute('data-cta-region');
  if (marked === 'header' || marked === 'menu' || marked === 'footer' || marked === 'main') return marked;
  if (a.closest('footer')) return 'footer';
  if (a.closest('header')) return 'header';
  return 'main';
}

export function Analytics() {
  useEffect(() => {
    try {
      // First touch wins: a later organic visit must not overwrite the ad that
      // actually brought this person in.
      if (sessionStorage.getItem('astrorishi_attr')) return;
      const params = new URLSearchParams(window.location.search);
      const attr: Record<string, string> = {};
      for (const k of ATTRIBUTION_KEYS) { const v = params.get(k); if (v) attr[k] = v; }
      attr.landing_path = window.location.pathname;
      if (document.referrer) attr.referrer = document.referrer;
      sessionStorage.setItem('astrorishi_attr', JSON.stringify(attr));
    } catch {
      // Private browsing can throw on sessionStorage. Attribution is not worth
      // breaking a page over.
    }
  }, []);

  // One listener for every link on the site. Capture phase, so it runs before
  // next/link starts a navigation and location still names the page clicked on.
  useEffect(() => {
    if (!PIXEL) return;
    const onClick = (e: MouseEvent) => {
      if (window.location.pathname.startsWith('/admin')) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a) return;
      const ev = classifyLink({
        href: (a as HTMLAnchorElement).href,
        origin: window.location.origin,
        page: window.location.pathname,
        label: a.getAttribute('data-cta') || a.getAttribute('aria-label') || (a as HTMLElement).innerText || '',
        region: regionOf(a),
      });
      if (ev) send([ev.kind, ev.name, ev.params]);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  if (!PIXEL) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">{`
        !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
        n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
        n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
        t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
        document,'script','https://connect.facebook.net/en_US/fbevents.js');
        fbq('init','${PIXEL}');fbq('track','PageView');
        (window.__arq||[]).splice(0).forEach(function(c){fbq.apply(null,c)});
      `}</Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img height="1" width="1" alt="" style={{ display: 'none' }}
          src={`https://www.facebook.com/tr?id=${PIXEL}&ev=PageView&noscript=1`} />
      </noscript>
    </>
  );
}
