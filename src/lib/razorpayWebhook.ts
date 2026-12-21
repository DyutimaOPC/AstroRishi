/**
 * Pure helpers for the Razorpay webhook, kept apart from the route so they can
 * be unit-tested without a request or a database.
 */

export interface RzpPaymentEntity {
  id?: string;
  order_id?: string;
  amount?: number;
  status?: string;
  method?: string;
  bank?: string | null;
  wallet?: string | null;
  card?: { network?: string; type?: string } | null;
  upi?: { flow?: string; payer_account_type?: string } | null;
  notes?: Record<string, string> | unknown[] | null;
  error_code?: string | null;
  error_description?: string | null;
  error_source?: string | null;
  error_step?: string | null;
  error_reason?: string | null;
}

export interface RzpWebhook {
  event?: string;
  payload?: {
    payment?: { entity?: RzpPaymentEntity };
    order?: { entity?: { id?: string; receipt?: string } };
  };
}

/** Every way the webhook can point back at our order, best first. */
export interface OrderKeys {
  razorpayOrderId?: string;
  orderId?: string;
  reference?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function orderKeys(w: RzpWebhook): OrderKeys {
  const p = w.payload?.payment?.entity;
  // Razorpay sends notes as [] when there are none.
  const notes = p?.notes && !Array.isArray(p.notes) ? (p.notes as Record<string, string>) : {};
  return {
    razorpayOrderId: p?.order_id ?? w.payload?.order?.entity?.id ?? undefined,
    orderId: notes.order_id && UUID.test(notes.order_id) ? notes.order_id : undefined,
    reference: notes.reference ?? w.payload?.order?.entity?.receipt ?? undefined,
  };
}

/**
 * What a failed payment tells us, minus anything personal: the UPI ID (vpa),
 * card numbers, email and phone are deliberately left out.
 */
export function failureDetails(p: RzpPaymentEntity | undefined): Record<string, string | number> {
  if (!p) return {};
  const out: Record<string, string | number | null | undefined> = {
    razorpayPaymentId: p.id,
    method: p.method,
    upi_flow: p.upi?.flow,
    bank: p.bank,
    wallet: p.wallet,
    card_network: p.card?.network,
    card_type: p.card?.type,
    error_code: p.error_code,
    error_reason: p.error_reason,
    error_source: p.error_source,
    error_step: p.error_step,
    error_description: p.error_description,
    amount_paise: p.amount,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== null && v !== '')) as
    Record<string, string | number>;
}
