'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { store } from '@/lib/store';
import { check, client, recordFailure, slowDown } from '@/lib/bruteForce';
import { contactMatches } from '@/lib/contactMatch';

const lookup = z.object({
  reference: z.string().trim().min(4).max(40),
  contact: z.string().trim().min(3).max(120),
});

export interface AccessState { error: string | null }

export async function findMyReport(_prev: AccessState, form: FormData): Promise<AccessState> {
  const parsed = lookup.safeParse({ reference: form.get('reference'), contact: form.get('contact') });
  if (!parsed.success)
    return { error: 'Please give both your order number and the phone or email you used.' };
  const reference = parsed.data.reference.toUpperCase();
  const contact = parsed.data.contact;

  const c = await client();
  const gate = await check('report_access', c);
  if (!gate.allowed)
    return { error: `Too many attempts. Please wait ${gate.retryInMin} minutes, or message us on WhatsApp and we will send your link.` };

  const order = await store.getOrderByReference(reference);
  // One message for "no such order" and "wrong contact" alike, so this cannot
  // be used to test whether a given order number exists.
  const fail = { error: 'We could not find an order matching those details. Check them and try again, or message us on WhatsApp.' };
  if (!order || !contactMatches(contact, order.phone, order.email)) {
    await recordFailure('report_access', c);
    await slowDown();
    return fail;
  }

  const token = await store.tokenForOrder(order.id);
  if (!token) return { error: 'That order does not have a report yet. If you have paid, message us and we will sort it out.' };

  redirect(`/r/${token}`);
}
