import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson } from '@/lib/http';
import { store } from '@/lib/store';
import { clientContext } from '@/lib/clientContext';

/**
 * First-party funnel events from the browser: what happens between opening the
 * checkout and a payment succeeding or failing. Meta sees these too, but only
 * in aggregate; here every event is tied to an order so you can see exactly
 * where each customer stopped and why.
 *
 * Only the names below are accepted, and props are small flat values.
 */
const NAMES = [
  'checkout_viewed',
  'pay_clicked',
  'payment_failed_client',
  'payment_modal_closed',
  'payment_success_client',
] as const;

const body = z.object({
  name: z.enum(NAMES),
  orderId: z.string().uuid(),
  props: z.record(z.string().max(40), z.union([z.string().max(300), z.number(), z.boolean(), z.null()]))
    .refine((p) => Object.keys(p).length <= 15, 'Too many properties')
    .optional(),
});

export async function POST(req: Request) {
  const parsed = await readJson(req, body);
  if (!parsed.ok) return parsed.response;
  const { name, orderId, props } = parsed.data;

  const context = clientContext(req.headers.get('user-agent'));
  console.info('[funnel]', name, orderId, JSON.stringify({ ...props, ...context }));
  try { await store.track(name, { orderId, ...props, ...context }); }
  catch (e) { console.error('[funnel] could not record', name, e); }
  return new NextResponse(null, { status: 204 });
}
