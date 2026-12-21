import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import { store } from '@/lib/store';
import { env } from '@/lib/env';

/**
 * Limits on repeated failures, stored as events so every server instance sees
 * the same counts. Two limits per form:
 *  - per address: a single attacker is stopped after a few tries;
 *  - overall: many addresses together (a botnet) are capped too.
 * Addresses are stored as keyed hashes, never as the address itself.
 */

export type Scope = 'admin_login' | 'report_access';

export interface Policy { perIp: number; ipWindowMin: number; global: number; globalWindowMin: number }

export const POLICY: Record<Scope, Policy> = {
  // Five wrong passwords from one address locks it for fifteen minutes; fifty
  // from everywhere in an hour locks sign-in for everyone until it calms down.
  admin_login: { perIp: 5, ipWindowMin: 15, global: 50, globalWindowMin: 60 },
  report_access: { perIp: 10, ipWindowMin: 15, global: 300, globalWindowMin: 60 },
};

export type Decision = { allowed: true } | { allowed: false; reason: 'ip' | 'global'; retryInMin: number };

export function decide(failures: { ip: number; global: number }, p: Policy): Decision {
  if (failures.ip >= p.perIp) return { allowed: false, reason: 'ip', retryInMin: p.ipWindowMin };
  if (failures.global >= p.global) return { allowed: false, reason: 'global', retryInMin: p.globalWindowMin };
  return { allowed: true };
}

export interface Client { ip: string; userAgent: string }

/** The caller's address, hashed. On Vercel, x-real-ip and x-forwarded-for are set by Vercel itself. */
export async function client(): Promise<Client> {
  const h = await headers();
  const raw = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const ip = createHmac('sha256', env.ADMIN_PASSWORD ?? 'astrorishi-ip-key').update(raw).digest('hex').slice(0, 24);
  return { ip, userAgent: (h.get('user-agent') ?? '').slice(0, 200) };
}

const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const failedEvent = (scope: Scope) => `${scope}_failed`;

/**
 * Whether this caller may try again. When the counts cannot be read, admin
 * sign-in fails closed (the admin pages need the database anyway) and the
 * customer report lookup fails open (customers should not be locked out by an
 * outage).
 */
export async function check(scope: Scope, c: Client): Promise<Decision> {
  const p = POLICY[scope];
  try {
    const [ip, global] = await Promise.all([
      store.countEvents(failedEvent(scope), since(p.ipWindowMin), { ip: c.ip }),
      store.countEvents(failedEvent(scope), since(p.globalWindowMin)),
    ]);
    return decide({ ip, global }, p);
  } catch (e) {
    console.error('[brute-force] could not read attempt counts', scope, e);
    return scope === 'admin_login' ? { allowed: false, reason: 'global', retryInMin: 5 } : { allowed: true };
  }
}

export async function recordFailure(scope: Scope, c: Client): Promise<void> {
  try { await store.track(failedEvent(scope), { ip: c.ip, ua: c.userAgent }); }
  catch (e) { console.error('[brute-force] could not record a failure', scope, e); }
}

/** A short pause on every failure, so even allowed attempts come slowly. */
export const slowDown = () => new Promise((r) => setTimeout(r, 800));
