import { db, orderReference } from '@/lib/db';
import type { Store, Order, Lead, ReportRow, Attribution } from './types';

const rows = <T>(d: T[] | null): T[] => d ?? [];
const one = <T>(d: T[] | null): T | null => (d && d.length ? d[0] : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ATTRIBUTION_COLUMNS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'fbclid', 'fbp', 'fbc', 'gclid', 'landing_path', 'referrer',
] as const;

/**
 * The ad that brought someone in. Never fails the caller: a lost UTM tag is
 * not worth losing a lead or an order over.
 */
async function saveAttribution(a?: Attribution): Promise<string | undefined> {
  if (!a) return undefined;
  const row: Record<string, string> = {};
  for (const k of ATTRIBUTION_COLUMNS) { const v = a[k]; if (typeof v === 'string' && v) row[k] = v.slice(0, 500); }
  if (!Object.keys(row).length) return undefined;
  const { data, error } = await db().from('attribution').insert(row).select('id').limit(1);
  if (error) { console.error('[store] attribution insert failed', error.message); return undefined; }
  return one(data as { id: string }[])?.id;
}

export const supabaseStore: Store = {
  async createLead(l) {
    const attribution_id = await saveAttribution(l.attribution);
    const { data, error } = await db().from('leads')
      .insert({ full_name: l.full_name, dob: l.dob, phone: l.phone, email: l.email, attribution_id }).select().limit(1);
    if (error) throw error;
    return one<Lead>(data as Lead[])!;
  },
  async getLead(id) {
    const { data } = await db().from('leads').select('*').eq('id', id).limit(1);
    return one<Lead>(data as Lead[]);
  },
  async createOrder(o) {
    const attribution_id = await saveAttribution(o.attribution);
    // References are JN-<year>-<4 random digits>, so two orders can draw the same
    // one and the unique index rejects the second. Draw again rather than fail.
    for (let attempt = 1; ; attempt++) {
      const { data, error } = await db().from('orders')
        .insert({
          product_slug: o.product_slug,
          state: o.state,
          amount: o.amount,
          currency: 'INR',
          full_name: o.full_name,
          dob: o.dob,
          phone: o.phone,
          email: o.email,
          reference: orderReference(),
          lead_id: o.lead_id && UUID.test(o.lead_id) ? o.lead_id : undefined,
          attribution_id,
        }).select().limit(1);
      if (error?.code === '23505' && /reference/.test(error.message) && attempt < 5) continue;
      if (error) throw error;
      return one<Order>(data as Order[])!;
    }
  },
  async getOrder(id) {
    const { data } = await db().from('orders').select('*').eq('id', id).limit(1);
    return one<Order>(data as Order[]);
  },
  async getOrderByReference(ref) {
    const { data } = await db().from('orders').select('*').eq('reference', ref).limit(1);
    return one<Order>(data as Order[]);
  },
  async getOrderByRazorpayId(r) {
    const { data } = await db().from('orders').select('*').eq('razorpay_order_id', r).limit(1);
    return one<Order>(data as Order[]);
  },
  async updateOrder(id, patch) {
    const { state, amount, razorpay_order_id, razorpay_payment_id, paid_at, delivered_at } = patch;
    const row: Record<string, unknown> = {};
    if (state !== undefined) row.state = state;
    if (amount !== undefined) row.amount = amount;
    if (razorpay_order_id !== undefined) row.razorpay_order_id = razorpay_order_id;
    if (razorpay_payment_id !== undefined) row.razorpay_payment_id = razorpay_payment_id;
    if (paid_at !== undefined) row.paid_at = paid_at;
    if (delivered_at !== undefined) row.delivered_at = delivered_at;
    const { data, error } = await db().from('orders').update(row).eq('id', id).select().limit(1);
    if (error) throw error;
    return one<Order>(data as Order[])!;
  },
  async listOrders(limit = 100) {
    const { data } = await db().from('orders').select('*').order('created_at', { ascending: false }).limit(limit);
    return rows<Order>(data as Order[]);
  },
  async saveAnswers(order_id, answers) {
    const { error } = await db().from('responses').upsert({ order_id, answers }, { onConflict: 'order_id' });
    if (error) throw error;
  },
  async getAnswers(order_id) {
    const { data } = await db().from('responses').select('answers').eq('order_id', order_id).limit(1);
    return (one(data as { answers: Record<string, string> }[])?.answers) ?? null;
  },
  async saveReport(r) {
    const { data, error } = await db().from('reports').upsert(r, { onConflict: 'order_id,version' }).select().limit(1);
    if (error) throw error;
    return one<ReportRow>(data as ReportRow[])!;
  },
  async getReport(order_id) {
    const { data } = await db().from('reports').select('*').eq('order_id', order_id)
      .order('version', { ascending: false }).limit(1);
    return one<ReportRow>(data as ReportRow[]);
  },
  async createToken(order_id, token) {
    const { error } = await db().from('access_tokens').insert({ token, order_id });
    if (error) throw error;
  },
  async orderForToken(token) {
    const { data } = await db().from('access_tokens').select('order_id').eq('token', token).limit(1);
    const t = one(data as { order_id: string }[]);
    return t ? this.getOrder(t.order_id) : null;
  },
  async tokenForOrder(order_id) {
    const { data } = await db().from('access_tokens').select('token').eq('order_id', order_id).limit(1);
    return one(data as { token: string }[])?.token ?? null;
  },
  async track(name, props) {
    // Fill the indexed columns too, so events can be joined to orders and leads.
    const orderId = typeof props?.orderId === 'string' && UUID.test(props.orderId) ? props.orderId : undefined;
    const leadId = typeof props?.leadId === 'string' && UUID.test(props.leadId) ? props.leadId : undefined;
    const { error } = await db().from('events').insert({ name, props, order_id: orderId, lead_id: leadId });
    if (error) console.error('[store] event insert failed', name, error.message);
  },
  async listLeads(sinceIso) {
    const { data, error } = await db().from('leads')
      .select('id, full_name, dob, phone, email, created_at, attribution:attribution_id(utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid)')
      .gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(2000);
    if (error) throw error;
    return rows<Lead>(data as unknown as Lead[]);
  },
  async countEvents(name, sinceIso, propsMatch) {
    let q = db().from('events').select('id', { count: 'exact', head: true })
      .eq('name', name).gte('created_at', sinceIso);
    for (const [k, v] of Object.entries(propsMatch ?? {})) q = q.eq(`props->>${k}`, v);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  },
  async listEvents(sinceIso, names) {
    let q = db().from('events').select('name, order_id, props, created_at').gte('created_at', sinceIso);
    if (names?.length) q = q.in('name', names);
    const { data, error } = await q.order('created_at', { ascending: true }).limit(10000);
    if (error) throw error;
    return rows(data as { name: string; order_id: string | null; props: Record<string, unknown> | null; created_at: string }[]);
  },
};
