import type { Attribution } from '@/lib/store/types';

/** The cookie that ties a free check to the order the same browser places later. */
export const LEAD_COOKIE = 'ar_lead';

const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'fbclid', 'gclid', 'landing_path', 'referrer'] as const;

/**
 * The first-touch attribution the browser captured on landing (a JSON string in
 * a hidden form field), plus Meta's own _fbp/_fbc cookies, which let purchases
 * be matched back to ad clicks. Unknown keys are dropped; nothing here may
 * ever fail a lead or an order.
 */
export function readAttribution(json: unknown, cookies: { fbp?: string; fbc?: string }): Attribution | undefined {
  const out: Attribution = {};
  try {
    const parsed = typeof json === 'string' && json ? (JSON.parse(json) as Record<string, unknown>) : {};
    for (const k of KEYS) { const v = parsed[k]; if (typeof v === 'string' && v) out[k] = v.slice(0, 500); }
  } catch { /* malformed: keep the cookies at least */ }
  if (cookies.fbp) out.fbp = cookies.fbp.slice(0, 200);
  if (cookies.fbc) out.fbc = cookies.fbc.slice(0, 200);
  return Object.keys(out).length ? out : undefined;
}
