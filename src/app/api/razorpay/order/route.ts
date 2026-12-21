import { NextResponse } from 'next/server';
import { readJson, orderIdBody } from '@/lib/http';
import { store } from '@/lib/store';
import { configured, env } from '@/lib/env';
import { createRazorpayOrder } from '@/lib/payments';

export async function POST(req: Request) {
  const body = await readJson(req, orderIdBody);
  if (!body.ok) return body.response;
  const { orderId } = body.data;

  const order = await store.getOrder(orderId);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (order.state !== 'QUESTIONNAIRE_COMPLETED')
    return NextResponse.json({ error: 'This order has already been paid for.' }, { status: 409 });

  if (!configured.razorpay())
    return NextResponse.json({ error: 'Payments are not configured on this environment.' }, { status: 503 });

  // One Razorpay order per AstroRishi order, reused for every retry. Razorpay
  // accepts repeated payment attempts on an order until one succeeds, and a
  // single id means a late-approved earlier attempt still finds this order.
  const reused = !!order.razorpay_order_id;
  let razorpayOrderId = order.razorpay_order_id;
  if (!razorpayOrderId) {
    try {
      const rzp = await createRazorpayOrder(order.amount, order.reference, { order_id: order.id, reference: order.reference });
      razorpayOrderId = rzp.id;
      await store.updateOrder(orderId, { razorpay_order_id: rzp.id });
    } catch (e) {
      console.error('[razorpay] order creation failed', order.reference, e);
      await store.track('checkout_error', { orderId, message: e instanceof Error ? e.message.slice(0, 300) : 'unknown' });
      return NextResponse.json({ error: 'Could not start the payment. Please try again.' }, { status: 502 });
    }
  }
  await store.track('checkout_started', { orderId, amount: order.amount, reused });

  return NextResponse.json({
    razorpayOrderId,
    orderId: order.id,
    amount: order.amount * 100,
    currency: 'INR',
    keyId: env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? env.RAZORPAY_KEY_ID,
    reference: order.reference,
    name: order.full_name,
    email: order.email,
    phone: order.phone,
  });
}
