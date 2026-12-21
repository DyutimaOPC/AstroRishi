import { NextResponse } from 'next/server';
import { store } from '@/lib/store';
import { verifyWebhookSignature } from '@/lib/payments';
import { markPaid } from '@/lib/orders/pay';
import { failureDetails, orderKeys, type RzpWebhook } from '@/lib/razorpayWebhook';
import type { Order } from '@/lib/store/types';

/**
 * Razorpay retries on non-2xx, so this must be idempotent and must verify the
 * signature against the RAW body — parsing first and re-serialising would
 * change bytes and break the HMAC.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';

  if (!verifyWebhookSignature(raw, signature)) {
    console.warn('[razorpay] webhook rejected: bad signature');
    return NextResponse.json({ error: 'Bad signature' }, { status: 400 });
  }

  let event: RzpWebhook;
  try { event = JSON.parse(raw); }
  catch { return NextResponse.json({ error: 'Bad JSON' }, { status: 400 }); }

  const entity = event.payload?.payment?.entity;
  const keys = orderKeys(event);
  const order = await findOrder(keys);

  if (event.event === 'payment.failed') {
    const details = failureDetails(entity);
    console.warn('[razorpay] payment failed', order?.reference ?? keys.razorpayOrderId, JSON.stringify(details));
    if (order) await store.track('payment_failed', { orderId: order.id, ...details });
    else await store.track('payment_failed_unmatched', { razorpayOrderId: keys.razorpayOrderId, ...details });
    return NextResponse.json({ ok: true });
  }

  if (event.event !== 'payment.captured' && event.event !== 'order.paid')
    return NextResponse.json({ ok: true, ignored: event.event });

  if (!order) {
    // Money arrived and no order matched: someone has paid and will get nothing
    // unless a person steps in. Make it loud.
    console.error('[razorpay] PAID BUT NO MATCHING ORDER', JSON.stringify({ ...keys, payment: entity?.id, amount: entity?.amount }));
    await store.track('payment_unmatched', { ...keys, razorpayPaymentId: entity?.id, amount_paise: entity?.amount });
    return NextResponse.json({ ok: true, ignored: 'unknown order' });
  }

  await markPaid(order.id, entity?.id);
  return NextResponse.json({ ok: true });
}

/**
 * The stored Razorpay order id only names the latest checkout attempt. An
 * earlier attempt can still complete (a UPI request approved late), so fall
 * back to the order id and reference carried in the payment notes and the
 * Razorpay order receipt.
 */
async function findOrder(keys: ReturnType<typeof orderKeys>): Promise<Order | null> {
  if (keys.razorpayOrderId) {
    const o = await store.getOrderByRazorpayId(keys.razorpayOrderId);
    if (o) return o;
  }
  if (keys.orderId) {
    const o = await store.getOrder(keys.orderId);
    if (o) return o;
  }
  if (keys.reference) return store.getOrderByReference(keys.reference);
  return null;
}
