'use server';

import { runReminders } from '@/lib/reminders/run';
import { revalidatePath } from 'next/cache';
import { credentialsValid, startSession, signOut, isAdmin } from '@/lib/admin';
import { POLICY, check, client, recordFailure, slowDown } from '@/lib/bruteForce';
import { notifySecurity } from '@/lib/delivery';
import { store } from '@/lib/store';
import { generateReport } from '@/lib/report/pipeline';
import { assertTransition } from '@/lib/orders/state';
import { sendReportEmail } from '@/lib/delivery';

export interface LoginState { error: string | null }

const LOCKED = (minutes: number) =>
  `Too many attempts. Sign-in is paused for up to ${minutes} minutes. If this was not you, change ADMIN_PASSWORD in Vercel.`;

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const c = await client();
  const gate = await check('admin_login', c);
  if (!gate.allowed) return { error: LOCKED(gate.retryInMin) };

  const password = String(form.get('password') ?? '').slice(0, 200);
  const code = String(form.get('code') ?? '').slice(0, 10);
  if (!credentialsValid(password, code)) {
    await recordFailure('admin_login', c);
    await slowDown();
    const after = await check('admin_login', c);
    if (!after.allowed) {
      await notifySecurity(
        after.reason === 'ip' ? 'Admin sign-in locked for one address' : 'Admin sign-in locked for everyone',
        `${POLICY.admin_login.perIp}+ wrong passwords or codes triggered the lock (address hash ${c.ip}, browser: ${c.userAgent || 'unknown'}).\n\n`
        + 'If this was not you, change ADMIN_PASSWORD in Vercel and redeploy; that also signs out every session.',
      );
      return { error: LOCKED(after.retryInMin) };
    }
    return { error: 'That password or code is not right.' };
  }

  await startSession();
  try {
    const seenBefore = await store.countEvents('admin_login_ok', new Date(Date.now() - 30 * 86_400_000).toISOString(), { ip: c.ip });
    await store.track('admin_login_ok', { ip: c.ip, ua: c.userAgent });
    if (seenBefore === 0)
      await notifySecurity('New admin sign-in', `Someone signed in to AstroRishi admin from an address not seen in the last 30 days.\nBrowser: ${c.userAgent || 'unknown'}\n\nIf this was not you, change ADMIN_PASSWORD in Vercel and redeploy.`);
  } catch (e) { console.error('[admin] could not record sign-in', e); }
  revalidatePath('/admin');
  return { error: null };
}

export async function logout(): Promise<void> {
  await signOut();
  revalidatePath('/admin');
}

export async function regenerate(formData: FormData): Promise<void> {
  if (!(await isAdmin())) throw new Error('Not signed in');
  const orderId = String(formData.get('orderId'));
  const order = await store.getOrder(orderId);
  if (!order) return;
  if (order.state === 'REPORT_READY' || order.state === 'REVIEWED')
    await store.updateOrder(orderId, { state: order.state });
  await generateReport(orderId);
  revalidatePath('/admin');
}

export async function approve(formData: FormData): Promise<void> {
  if (!(await isAdmin())) throw new Error('Not signed in');
  const orderId = String(formData.get('orderId'));
  const order = await store.getOrder(orderId);
  if (!order) return;
  assertTransition(order.state, 'REVIEWED');
  await store.updateOrder(orderId, { state: 'REVIEWED', });
  revalidatePath('/admin');
}

export async function deliver(formData: FormData): Promise<void> {
  if (!(await isAdmin())) throw new Error('Not signed in');
  const orderId = String(formData.get('orderId'));
  const order = await store.getOrder(orderId);
  if (!order) return;
  const token = await store.tokenForOrder(orderId);
  if (!token) throw new Error('That order has no report link yet.');

  const sent = await sendReportEmail(order, token);
  if (!sent) {
    console.warn('[deliver] Email delivery failed for', order.reference);
  }

  assertTransition(order.state, 'DELIVERED');
  await store.updateOrder(orderId, { state: 'DELIVERED', delivered_at: new Date().toISOString() });
  await store.track('report_delivered', { orderId, email: sent });
  revalidatePath('/admin');
}

/** Sends whatever reminders are due now, the same as the scheduled run. */
export async function sendRemindersNow(): Promise<void> {
  if (!(await isAdmin())) throw new Error('Not signed in');
  await runReminders({ dryRun: false });
  revalidatePath('/admin');
}
