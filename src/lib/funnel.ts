import type { Lead, Order } from '@/lib/store/types';
import { isPaid } from '@/lib/orders/state';

/**
 * How far each free-check lead got before stopping. Pure, so the admin page
 * and the tests share one definition of every step.
 *
 * A lead is matched to orders by the link recorded since the ar_lead cookie
 * (orders.lead_id), and otherwise by phone or email, which covers older orders
 * and people who switched browsers between the free check and buying.
 */

export const STEPS = ['free_check', 'questionnaire', 'checkout', 'pay_clicked', 'payment_failed', 'paid'] as const;
export type Step = (typeof STEPS)[number];

export const STEP_LABEL: Record<Step, string> = {
  free_check: 'Free check only',
  questionnaire: 'Answered questions',
  checkout: 'Saw checkout',
  pay_clicked: 'Opened payment',
  payment_failed: 'Payment failed',
  paid: 'Paid',
};

export interface EventRow {
  name: string;
  order_id?: string | null;
  props?: Record<string, unknown> | null;
  created_at: string;
}

export interface FunnelRow {
  lead: Lead;
  step: Step;
  orders: Order[];
  /** Why the last failed payment failed, when one did. */
  failure?: string;
  payAttempts: number;
}

const digits = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-10);
const mail = (e?: string | null) => (e ?? '').trim().toLowerCase();

const orderIdOf = (e: EventRow): string | undefined =>
  e.order_id ?? (typeof e.props?.orderId === 'string' ? (e.props.orderId as string) : undefined);

export function failureReason(e: EventRow): string {
  const p = e.props ?? {};
  const pick = (...keys: string[]) => keys.map((k) => p[k]).find((v) => typeof v === 'string' && v) as string | undefined;
  const reason = pick('error_reason', 'reason') ?? 'unknown';
  const where = pick('browser');
  const flow = pick('upi_flow');
  return [reason, flow && `UPI ${flow}`, where && where !== 'browser' && `in ${where} app`].filter(Boolean).join(' · ');
}

export function buildFunnel(leads: Lead[], orders: Order[], events: EventRow[]): {
  rows: FunnelRow[]; counts: Record<Step, number>;
} {
  const eventsByOrder = new Map<string, EventRow[]>();
  for (const e of events) {
    const id = orderIdOf(e);
    if (!id) continue;
    (eventsByOrder.get(id) ?? eventsByOrder.set(id, []).get(id)!).push(e);
  }

  const rows = leads.map((lead): FunnelRow => {
    const phone = digits(lead.phone), email = mail(lead.email);
    const mine = orders.filter((o) =>
      o.lead_id === lead.id || (phone && digits(o.phone) === phone) || (email && mail(o.email) === email));
    const evs = mine.flatMap((o) => eventsByOrder.get(o.id) ?? [])
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const has = (...names: string[]) => evs.some((e) => names.includes(e.name));
    const failures = evs.filter((e) => e.name === 'payment_failed' || e.name === 'payment_failed_client');
    const payAttempts = evs.filter((e) => e.name === 'pay_clicked').length
      || evs.filter((e) => e.name === 'checkout_started').length;

    let step: Step = 'free_check';
    if (mine.some((o) => isPaid(o.state))) step = 'paid';
    else if (failures.length) step = 'payment_failed';
    else if (has('pay_clicked', 'checkout_started', 'payment_modal_closed')) step = 'pay_clicked';
    else if (has('checkout_viewed')) step = 'checkout';
    else if (mine.length) step = 'questionnaire';

    return {
      lead, step, orders: mine, payAttempts,
      failure: step === 'payment_failed' ? failureReason(failures[failures.length - 1]) : undefined,
    };
  });

  const counts = Object.fromEntries(STEPS.map((s) => [s, rows.filter((r) => r.step === s).length])) as Record<Step, number>;
  return { rows, counts };
}
