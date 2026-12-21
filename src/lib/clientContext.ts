/**
 * What kind of browser a visitor is in, read from the user agent. Meta ads open
 * in Instagram's and Facebook's own in-app browsers, where Razorpay's checkout
 * behaves differently from Chrome or Safari, so every payment event records it.
 */

export type BrowserKind = 'instagram' | 'facebook' | 'other_in_app' | 'browser';
export type OsKind = 'android' | 'ios' | 'desktop';

export interface ClientContext {
  browser: BrowserKind;
  os: OsKind;
}

export function clientContext(userAgent: string | null | undefined): ClientContext {
  const ua = userAgent ?? '';
  const os: OsKind = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : 'desktop';
  const browser: BrowserKind =
    /Instagram/i.test(ua) ? 'instagram'
      : /FBAN|FBAV|FB_IAB|FBIOS|FB4A/.test(ua) ? 'facebook'
        // Android WebViews mark themselves "; wv)"; iOS ones lack "Safari/".
        : /; wv\)/.test(ua) || (os === 'ios' && !/Safari\//.test(ua)) ? 'other_in_app'
          : 'browser';
  return { browser, os };
}

export const isInAppBrowser = (c: ClientContext): boolean => c.browser !== 'browser';
