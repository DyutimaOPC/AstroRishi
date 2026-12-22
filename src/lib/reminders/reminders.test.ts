import { describe, expect, it } from 'vitest';
import { plan, sendable, type PlanEvent } from './plan';
import { render, paymentTip, firstName } from './templates';
import { emailKey, readUnsubscribeToken, unsubscribeToken, tracked } from './links';
import type { Lead, Order } from '@/lib/store/types';

const H = 3_600_000;
const NOW = new Date('2026-12-22T06:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * H).toISOString();

const lead = (id: string, email: string, hoursAgo: number, over: Partial<Lead> = {}): Lead =>
  ({ id, full_name: 'Asha Verma', dob: '1992-08-14', phone: '98765000' + id.padStart(2, '0').slice(-2), email, created_at: ago(hoursAgo), ...over });
const order = (id: string, email: string, hoursAgo: number, over: Partial<Order> = {}): Order => ({
  id, reference: `JN-2026-${id.padStart(4, '0')}`, product_slug: 'name-numerology', state: 'QUESTIONNAIRE_COMPLETED',
  amount: 99, full_name: 'Test User', email, phone: '91234000' + id.padStart(2, '0').slice(-2), created_at: ago(hoursAgo), ...over,
});
const sent = (kind: string, email: string, hoursAgo: number, orderId?: string): PlanEvent =>
  ({ name: 'reminder_sent', order_id: orderId ?? null, props: { kind, to: emailKey(email), ...(orderId ? { orderId } : {}) }, created_at: ago(hoursAgo) });

const run = (o: { leads?: Lead[]; orders?: Order[]; events?: PlanEvent[]; unsub?: string[] }) => plan({
  now: NOW, leads: o.leads ?? [], orders: o.orders ?? [], events: o.events ?? [],
  unsubscribed: new Set((o.unsub ?? []).map(emailKey)), emailKey,
});

describe('reminder plan — unpaid orders', () => {
  it('waits an hour after the last checkout activity, then sends the first', () => {
    const o = order('1', 'a@x.in', 3);
    expect(run({ orders: [o], events: [{ name: 'pay_clicked', props: { orderId: '1' }, created_at: ago(0.5) }] })).toEqual([]);
    const due = run({ orders: [o], events: [{ name: 'pay_clicked', props: { orderId: '1' }, created_at: ago(1.5) }] });
    expect(due.map((d) => d.kind)).toEqual(['payment_1']);
  });

  it('carries the last failure reason and in-app browser into the email', () => {
    const due = run({ orders: [order('1', 'a@x.in', 3)], events: [
      { name: 'payment_failed_client', props: { orderId: '1', reason: 'payment_timed_out', browser: 'instagram' }, created_at: ago(2) },
    ] });
    expect(due[0]).toMatchObject({ kind: 'payment_1', failureReason: 'payment_timed_out', inApp: true });
  });

  it('reads the reason from Razorpay webhook events too', () => {
    const due = run({ orders: [order('1', 'a@x.in', 3)], events: [
      { name: 'payment_failed', order_id: '1', props: { orderId: '1', error_code: 'BAD_REQUEST_ERROR', error_reason: 'payment_timed_out' }, created_at: ago(2) },
    ] });
    expect(due[0].failureReason).toBe('payment_timed_out');
  });

  it('steps through 2 and 3 on schedule, then stops', () => {
    const o = order('1', 'a@x.in', 200);
    expect(run({ orders: [o], events: [sent('payment_1', 'a@x.in', 23, '1')] })).toEqual([]);
    expect(run({ orders: [o], events: [sent('payment_1', 'a@x.in', 25, '1')] })[0].kind).toBe('payment_2');
    const two = [sent('payment_1', 'a@x.in', 100, '1'), sent('payment_2', 'a@x.in', 71, '1')];
    expect(run({ orders: [o], events: two })).toEqual([]);
    const two73 = [sent('payment_1', 'a@x.in', 100, '1'), sent('payment_2', 'a@x.in', 73, '1')];
    expect(run({ orders: [o], events: two73 })[0].kind).toBe('payment_3');
    const three = [...two73, sent('payment_3', 'a@x.in', 30, '1')];
    expect(run({ orders: [o], events: three })).toEqual([]);
  });

  it('never chases someone who has paid for anything, by email or phone', () => {
    const unpaid = order('1', 'a@x.in', 5);
    expect(run({ orders: [unpaid, order('2', 'A@X.in', 4, { state: 'DELIVERED' })] })).toEqual([]);
    expect(run({ orders: [unpaid, order('3', 'other@x.in', 4, { state: 'PAID', phone: unpaid.phone })] })).toEqual([]);
  });

  it('does not start on orders older than a week, or for unsubscribed or test addresses', () => {
    expect(run({ orders: [order('1', 'a@x.in', 24 * 8)] })).toEqual([]);
    expect(run({ orders: [order('1', 'a@x.in', 5)], unsub: ['A@x.in'] })).toEqual([]);
    expect(run({ orders: [order('1', 'test@example.com', 5)] })).toEqual([]);
  });

  it('emails about the newest unpaid order only, once per address', () => {
    const due = run({ orders: [order('1', 'a@x.in', 6), order('2', 'a@x.in', 5)] });
    expect(due).toHaveLength(1);
    expect(due[0].order?.id).toBe('2');
  });

  it('gives up on an address Resend has rejected three times', () => {
    const fail = (h: number): PlanEvent => ({ name: 'reminder_failed', props: { to: emailKey('a@x.in') }, created_at: ago(h) });
    expect(run({ orders: [order('1', 'a@x.in', 5)], events: [fail(3), fail(2)] })).toHaveLength(1);
    expect(run({ orders: [order('1', 'a@x.in', 5)], events: [fail(3), fail(2), fail(1)] })).toEqual([]);
  });
});

describe('reminder plan — free-check leads', () => {
  it('sends lead_1 two hours after the check, and not before', () => {
    expect(run({ leads: [lead('1', 'b@x.in', 1)] })).toEqual([]);
    expect(run({ leads: [lead('1', 'b@x.in', 3)] })[0].kind).toBe('lead_1');
  });

  it('hands over to the order sequence once they start an order', () => {
    const l = lead('1', 'b@x.in', 10);
    expect(run({ leads: [l], orders: [order('9', 'b@x.in', 9)] }).map((d) => d.kind)).toEqual(['payment_1']);
    expect(run({ leads: [l], orders: [order('9', 'other@x.in', 9, { lead_id: '1', state: 'PAID' })] })).toEqual([]);
  });

  it('spaces lead_2 and lead_3 and stops after three', () => {
    const l = lead('1', 'b@x.in', 300);
    expect(run({ leads: [l], events: [sent('lead_1', 'b@x.in', 47)] })).toEqual([]);
    expect(run({ leads: [l], events: [sent('lead_1', 'b@x.in', 49)] })[0].kind).toBe('lead_2');
    const both = [sent('lead_1', 'b@x.in', 200), sent('lead_2', 'b@x.in', 97)];
    expect(run({ leads: [l], events: both })[0].kind).toBe('lead_3');
    expect(run({ leads: [l], events: [...both, sent('lead_3', 'b@x.in', 30)] })).toEqual([]);
  });

  it('sends one email per address per day across both sequences', () => {
    const due = run({ leads: [lead('1', 'c@x.in', 5)], orders: [order('2', 'd@x.in', 5)], events: [sent('payment_1', 'c@x.in', 2, 'zz')] });
    expect(due.map((d) => d.email)).toEqual(['d@x.in']);
  });

  it('treats repeat checks from one address as one person', () => {
    expect(run({ leads: [lead('1', 'b@x.in', 30), lead('2', 'B@x.in', 4)] })).toHaveLength(1);
  });
});

describe('reminder links', () => {
  it('signs unsubscribe tokens and rejects tampered ones', () => {
    const t = unsubscribeToken('A@x.in');
    expect(readUnsubscribeToken(t)).toBe(emailKey('a@x.in'));
    expect(readUnsubscribeToken(t.slice(0, -1) + (t.endsWith('0') ? '1' : '0'))).toBeNull();
    expect(readUnsubscribeToken(`${emailKey('someone@else.in')}.${t.split('.')[1]}`)).toBeNull();
    expect(readUnsubscribeToken('nonsense')).toBeNull();
    expect(t).not.toContain('@');
  });

  it('tags links with utm parameters', () => {
    const u = new URL(tracked('/checkout/abc', 'payment_2'));
    expect(u.pathname).toBe('/checkout/abc');
    expect(Object.fromEntries(u.searchParams)).toEqual({ utm_source: 'email', utm_medium: 'reminder', utm_campaign: 'payment_2' });
  });

  it('only sends to plausible real addresses', () => {
    expect(sendable('a@x.in')).toBe(true);
    expect(sendable('test@example.com')).toBe(false);
    expect(sendable('nope')).toBe(false);
  });
});

describe('reminder emails', () => {
  const unsub = 'https://astrorishi.org/unsubscribe?t=abc';

  it('renders every kind with an unsubscribe link and no unescaped input', () => {
    const o = order('1', 'a@x.in', 5, { full_name: 'Asha <b>Verma</b>' });
    const l = lead('1', 'b@x.in', 5);
    for (const kind of ['payment_1', 'payment_2', 'payment_3'] as const) {
      const e = render({ kind, email: 'a@x.in', name: o.full_name, order: o, failureReason: 'payment_timed_out' }, { unsubscribeUrl: unsub, now: NOW });
      expect(e.html).toContain(unsub);
      expect(e.text).toContain(unsub);
      expect(e.html).not.toContain('<b>Verma</b>');
      expect(e.html).toContain(`/checkout/1?utm_source=email`);
      expect(e.text).toContain('JN-2026-0001');
    }
    for (const kind of ['lead_1', 'lead_2', 'lead_3'] as const) {
      const e = render({ kind, email: 'b@x.in', name: l.full_name, lead: l }, { unsubscribeUrl: unsub, now: NOW });
      expect(e.html).toContain(unsub);
      expect(e.html).toContain('/start/name-numerology?utm_source=email');
      expect(e.html).toContain('/check/');
    }
  });

  it('says the payment failed only when it did', () => {
    const o = order('1', 'a@x.in', 5);
    expect(render({ kind: 'payment_1', email: 'a@x.in', name: 'T', order: o, failureReason: 'x' }, { unsubscribeUrl: unsub }).subject).toMatch(/didn't go through/);
    expect(render({ kind: 'payment_1', email: 'a@x.in', name: 'T', order: o }, { unsubscribeUrl: unsub }).subject).toMatch(/one step away/);
  });

  it('matches a tip to the failure', () => {
    expect(paymentTip('payment_timed_out')).toMatch(/approved in your UPI app/);
    expect(paymentTip(undefined, true)).toMatch(/Instagram or Facebook/);
    expect(paymentTip(undefined)).toBeNull();
    expect(firstName('  asha verma')).toBe('Asha');
  });
});
