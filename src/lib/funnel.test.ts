import { describe, expect, it } from 'vitest';
import { buildFunnel, type EventRow } from './funnel';
import type { Lead, Order } from './store/types';

const lead = (id: string, phone: string, email: string): Lead =>
  ({ id, full_name: 'Test ' + id, dob: '1990-01-01', phone, email, created_at: '2026-12-21T10:00:00Z' });
const order = (id: string, over: Partial<Order>): Order => ({
  id, reference: 'JN-2026-' + id, product_slug: 'name-numerology', state: 'QUESTIONNAIRE_COMPLETED',
  amount: 99, full_name: 'X', created_at: '2026-12-21T10:05:00Z', ...over,
});
const ev = (name: string, orderId: string, props: Record<string, unknown> = {}, at = '2026-12-21T10:06:00Z'): EventRow =>
  ({ name, order_id: null, props: { orderId, ...props }, created_at: at });

describe('buildFunnel', () => {
  const leads = [
    lead('a', '9876500001', 'a@x.in'),     // free check only
    lead('b', '98765 00002', 'b@x.in'),    // answered questions (older order, matched by phone)
    lead('c', '9876500003', 'C@X.in'),     // saw checkout
    lead('d', '9876500004', 'd@x.in'),     // opened payment, closed it
    lead('e', '9876500005', 'e@x.in'),     // payment failed twice
    lead('f', '9876500006', 'f@x.in'),     // paid after a failure
  ];
  const orders = [
    order('ob', { phone: '+91 9876500002' }),
    order('oc', { email: 'c@x.in' }),
    order('od', { lead_id: 'd' }),
    order('oe', { lead_id: 'e' }),
    order('of', { lead_id: 'f', state: 'DELIVERED' }),
  ];
  const events = [
    ev('checkout_viewed', 'oc'),
    ev('checkout_viewed', 'od'), ev('pay_clicked', 'od'), ev('payment_modal_closed', 'od'),
    ev('pay_clicked', 'oe', {}, '2026-12-21T10:06:00Z'),
    ev('payment_failed', 'oe', { error_reason: 'payment_timed_out', upi_flow: 'intent' }, '2026-12-21T10:09:00Z'),
    ev('pay_clicked', 'oe', {}, '2026-12-21T10:10:00Z'),
    ev('payment_failed_client', 'oe', { reason: 'payment_cancelled', browser: 'instagram' }, '2026-12-21T10:11:00Z'),
    ev('payment_failed', 'of', { error_reason: 'payment_timed_out' }), ev('purchase', 'of'),
  ];
  const { rows, counts } = buildFunnel(leads, orders, events);
  const step = (id: string) => rows.find((r) => r.lead.id === id)!;

  it('places each lead at the furthest step it reached', () => {
    expect(rows.map((r) => r.step)).toEqual(['free_check', 'questionnaire', 'checkout', 'pay_clicked', 'payment_failed', 'paid']);
    expect(counts).toEqual({ free_check: 1, questionnaire: 1, checkout: 1, pay_clicked: 1, payment_failed: 1, paid: 1 });
  });

  it('matches older orders by phone or email, ignoring formatting and case', () => {
    expect(step('b').orders.map((o) => o.id)).toEqual(['ob']);
    expect(step('c').orders.map((o) => o.id)).toEqual(['oc']);
  });

  it('reports the latest failure reason and how many times they tried to pay', () => {
    expect(step('e').failure).toBe('payment_cancelled · in instagram app');
    expect(step('e').payAttempts).toBe(2);
  });

  it('counts a paid lead as paid even after earlier failures', () => {
    expect(step('f').step).toBe('paid');
    expect(step('f').failure).toBeUndefined();
  });
});
