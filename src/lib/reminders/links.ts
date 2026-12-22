import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { normEmail } from './plan';

/**
 * Keys and signed links for reminder emails. No email address ever appears in
 * an event or a URL: events hold a keyed hash of it, and the unsubscribe link
 * carries that hash plus a signature, so it cannot be forged or guessed.
 */

const secret = (): string =>
  env.EMAIL_LINK_SECRET ?? env.SUPABASE_SERVICE_ROLE_KEY ?? env.ADMIN_PASSWORD ?? 'astrorishi-local-dev-only';

const mac = (s: string) => createHmac('sha256', secret()).update(s).digest('hex');

/** Stable keyed hash of an address, used in events instead of the address. */
export const emailKey = (email: string): string => mac(`email:${normEmail(email)}`).slice(0, 32);

const sign = (key: string) => mac(`unsubscribe:${key}`).slice(0, 20);

export const unsubscribeToken = (email: string): string => {
  const key = emailKey(email);
  return `${key}.${sign(key)}`;
};

/** The email key inside a genuine unsubscribe token, or null. */
export function readUnsubscribeToken(token: string | null | undefined): string | null {
  const m = /^([0-9a-f]{32})\.([0-9a-f]{20})$/.exec(token ?? '');
  if (!m) return null;
  const want = Buffer.from(sign(m[1]));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? m[1] : null;
}

const site = () => env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');

export const unsubscribeUrl = (email: string): string =>
  `${site()}/unsubscribe?t=${unsubscribeToken(email)}`;
export const oneClickUrl = (email: string): string =>
  `${site()}/api/unsubscribe?t=${unsubscribeToken(email)}`;

/** A site link tagged so the visit shows up as coming from this email. */
export function tracked(path: string, campaign: string): string {
  const u = new URL(path, site() + '/');
  u.searchParams.set('utm_source', 'email');
  u.searchParams.set('utm_medium', 'reminder');
  u.searchParams.set('utm_campaign', campaign);
  return u.toString();
}
