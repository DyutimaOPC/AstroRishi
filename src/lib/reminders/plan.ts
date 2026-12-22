import type { Lead, Order } from '@/lib/store/types';
import { isPaid } from '@/lib/orders/state';

/**
 * Who should get a reminder email right now, and which one. Pure: the caller
 * loads leads, orders and events, and sends whatever this returns.
 *
 * Two sequences, three emails each at most:
 *  - payment_1..3: an order was created but never paid (payment failed, timed
 *    out, or the customer left checkout). Links back to that order's checkout.
 *  - lead_1..3: someone did the free name check but never started an order.
 * Each stops the moment the person pays, starts an order (leads), or
 * unsubscribes. Nobody gets more than one reminder a day.
 */

export type ReminderKind = 'payment_1' | 'payment_2' | 'payment_3' | 'lead_1' | 'lead_2' | 'lead_3';

export interface PlanEvent {
  name: string;
  order_id?: string | null;
  props?: Record<string, unknown> | null;
  created_at: string;
}

export interface DueReminder {
  kind: ReminderKind;
  email: string;
  name: string;
  leadId?: string;
  order?: Order;
  lead?: Lead;
  /** Why the last payment failed, when one did, so the email can help. */
  failureReason?: string;
  /** The checkout was opened inside Instagram's or Facebook's own browser. */
  inApp?: boolean;
}

const H = 3_600_000;
const D = 24 * H;

/** How long after the previous step each email goes out. */
export const TIMING = {
  payment: [1 * H, 1 * D, 3 * D],
  lead: [2 * H, 2 * D, 4 * D],
  /** Do not start a sequence for anything older than this (avoids blasting an old backlog). */
  maxStartAge: 7 * D,
} as const;

const PAYMENT_KINDS: ReminderKind[] = ['payment_1', 'payment_2', 'payment_3'];
const LEAD_KINDS: ReminderKind[] = ['lead_1', 'lead_2', 'lead_3'];
const PAYMENT_ACTIVITY = ['checkout_viewed', 'pay_clicked', 'checkout_started', 'payment_failed', 'payment_failed_client', 'payment_modal_closed'];

export const normEmail = (e?: string | null): string => (e ?? '').trim().toLowerCase();
const digits = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-10);
const ms = (iso: string) => Date.parse(iso);

/** Addresses we will never send reminders to. */
export function sendable(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && !/@(example\.(com|org|net)|test\.com)$/.test(email);
}

export interface PlanInput {
  now: Date;
  leads: Lead[];
  orders: Order[];
  /** Funnel and reminder events from at least the last couple of weeks. */
  events: PlanEvent[];
  /** emailKey() of every address that unsubscribed. */
  unsubscribed: Set<string>;
  emailKey: (email: string) => string;
}

export function plan(input: PlanInput): DueReminder[] {
  const { now, leads, orders, events, unsubscribed, emailKey } = input;
  const t = now.getTime();

  const orderIdOf = (e: PlanEvent) => e.order_id ?? (typeof e.props?.orderId === 'string' ? (e.props.orderId as string) : undefined);
  const sent = events.filter((e) => e.name === 'reminder_sent');
  const sentFor = (key: (e: PlanEvent) => boolean) =>
    sent.filter(key).sort((a, b) => ms(a.created_at) - ms(b.created_at));

  // Addresses that have paid for anything: never chase them.
  const paidEmails = new Set(orders.filter((o) => isPaid(o.state)).map((o) => normEmail(o.email)).filter(Boolean));
  const paidPhones = new Set(orders.filter((o) => isPaid(o.state)).map((o) => digits(o.phone)).filter(Boolean));
  // Addresses emailed in the last 24 hours, by any sequence.
  const emailedToday = new Set(sent.filter((e) => t - ms(e.created_at) < D).map((e) => String(e.props?.to ?? '')));

  // Addresses Resend has rejected three times: stop trying them.
  const failures = new Map<string, number>();
  for (const e of events) if (e.name === 'reminder_failed') {
    const k = String(e.props?.to ?? '');
    failures.set(k, (failures.get(k) ?? 0) + 1);
  }

  const due: DueReminder[] = [];
  const claim = (r: DueReminder) => {
    const key = emailKey(r.email);
    if (emailedToday.has(key) || unsubscribed.has(key) || (failures.get(key) ?? 0) >= 3) return;
    emailedToday.add(key);
    due.push(r);
  };

  // --- unpaid orders: the newest unpaid order per address
  const unpaid = orders
    .filter((o) => !isPaid(o.state) && sendable(normEmail(o.email)))
    .filter((o) => !paidEmails.has(normEmail(o.email)) && !paidPhones.has(digits(o.phone)))
    .sort((a, b) => ms(b.created_at) - ms(a.created_at));
  const seenOrderEmails = new Set<string>();
  for (const o of unpaid) {
    const email = normEmail(o.email);
    if (seenOrderEmails.has(email)) continue;
    seenOrderEmails.add(email);

    const mine = events.filter((e) => orderIdOf(e) === o.id);
    const activity = mine.filter((e) => PAYMENT_ACTIVITY.includes(e.name));
    const lastActivity = Math.max(ms(o.created_at), ...activity.map((e) => ms(e.created_at)));
    const done = sentFor((e) => orderIdOf(e) === o.id);
    const step = done.length;
    if (step >= PAYMENT_KINDS.length) continue;
    if (step === 0 && t - ms(o.created_at) > TIMING.maxStartAge) continue;
    const since = step === 0 ? lastActivity : Math.max(ms(done[step - 1].created_at), lastActivity);
    if (t - since < TIMING.payment[step]) continue;

    const failures = mine.filter((e) => e.name === 'payment_failed' || e.name === 'payment_failed_client');
    const last = failures[failures.length - 1];
    // The browser logs `reason`/`code`; Razorpay's webhook logs `error_reason`/`error_code`.
    const pr = last?.props ?? {};
    const reason = last ? String(pr.reason ?? pr.error_reason ?? pr.code ?? pr.error_code ?? 'failed') : undefined;
    const inApp = mine.some((e) => ['instagram', 'facebook', 'other_in_app'].includes(String(e.props?.browser ?? '')));
    claim({ kind: PAYMENT_KINDS[step], email, name: o.full_name, order: o, failureReason: reason, inApp });
  }

  // --- leads that never started an order
  const orderEmails = new Set(orders.map((o) => normEmail(o.email)).filter(Boolean));
  const orderPhones = new Set(orders.map((o) => digits(o.phone)).filter(Boolean));
  const orderLeadIds = new Set(orders.map((o) => o.lead_id).filter(Boolean) as string[]);
  const newestLead = new Map<string, Lead>();
  for (const l of leads) {
    const email = normEmail(l.email);
    if (!sendable(email)) continue;
    const prev = newestLead.get(email);
    if (!prev || ms(l.created_at) > ms(prev.created_at)) newestLead.set(email, l);
  }
  for (const [email, l] of newestLead) {
    if (orderLeadIds.has(l.id) || orderEmails.has(email) || (l.phone && orderPhones.has(digits(l.phone)))) continue;
    if (paidEmails.has(email)) continue;
    const done = sentFor((e) => e.props?.to === emailKey(email) && String(e.props?.kind ?? '').startsWith('lead_'));
    const step = done.length;
    if (step >= LEAD_KINDS.length) continue;
    if (step === 0 && t - ms(l.created_at) > TIMING.maxStartAge) continue;
    const since = step === 0 ? ms(l.created_at) : ms(done[step - 1].created_at);
    if (t - since < TIMING.lead[step]) continue;
    claim({ kind: LEAD_KINDS[step], email, name: l.full_name, leadId: l.id, lead: l });
  }

  return due;
}
