import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env';
import { verifyTotp } from './totp';

const COOKIE = 'astrorishi_admin';
/** A sign-in lasts a day. Changing ADMIN_PASSWORD ends every session at once. */
const SESSION_MS = 24 * 60 * 60 * 1000;

const sign = (v: string) => createHmac('sha256', env.ADMIN_PASSWORD ?? 'unset').update(v).digest('hex');

/**
 * Constant-time string comparison that also hides the length: both sides are
 * hashed to the same size first, so a wrong guess takes the same time whether
 * it is too short, too long or almost right.
 */
function sameSecret(given: string, actual: string): boolean {
  const key = 'astrorishi-compare';
  const a = createHmac('sha256', key).update(given).digest();
  const b = createHmac('sha256', key).update(actual).digest();
  return timingSafeEqual(a, b);
}

export const totpConfigured = (): boolean => !!env.ADMIN_TOTP_SECRET;

/** Short or simple passwords fall quickly even with rate limits; 16+ characters do not. */
export const passwordIsWeak = (): boolean => !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 16;

export async function isAdmin(): Promise<boolean> {
  if (!env.ADMIN_PASSWORD) return false;
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return false;
  const [issued, mac] = raw.split('.');
  if (!issued || !mac) return false;
  const expected = sign(issued);
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return Date.now() - Number(issued) < SESSION_MS;
}

/**
 * Checks the password and, when two-step sign-in is on, the authenticator code.
 * Both are always checked, so the time taken does not reveal which was wrong.
 */
export function credentialsValid(password: string, code: string): boolean {
  if (!env.ADMIN_PASSWORD) return false;
  const passwordOk = sameSecret(password, env.ADMIN_PASSWORD);
  const codeOk = env.ADMIN_TOTP_SECRET ? verifyTotp(env.ADMIN_TOTP_SECRET, code) : true;
  return passwordOk && codeOk;
}

export async function startSession(): Promise<void> {
  const issued = String(Date.now());
  (await cookies()).set(COOKIE, `${issued}.${sign(issued)}`, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    path: '/admin', maxAge: SESSION_MS / 1000,
  });
}

export async function signOut(): Promise<void> {
  (await cookies()).delete({ name: COOKIE, path: '/admin' });
}

export const adminConfigured = (): boolean => !!env.ADMIN_PASSWORD;
