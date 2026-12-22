import { env, configured } from '@/lib/env';
import { SITE } from '@/lib/config/site';
import { store } from '@/lib/store';
import { plan, type DueReminder, type PlanEvent } from './plan';
import { render } from './templates';
import { emailKey, oneClickUrl, unsubscribeUrl } from './links';

/** Events the planner reads. Kept narrow so the query stays small. */
export const PLAN_EVENTS = [
  'reminder_sent', 'reminder_failed', 'checkout_viewed', 'pay_clicked', 'checkout_started',
  'payment_failed', 'payment_failed_client', 'payment_modal_closed',
];

const DAY = 86_400_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const maskEmail = (e: string): string => {
  const [user, domain] = e.split('@');
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, Math.min(6, user.length - 2)))}@${domain}`;
};

export interface DueSummary { kind: DueReminder['kind']; to: string; name: string; reference?: string; reason?: string }
export interface RunResult {
  mode: 'off' | 'payments' | 'all';
  dryRun: boolean;
  due: DueSummary[];
  /** Due, but held back by the daily cap or by the mode. */
  held: number;
  sent: number;
  failed: number;
  sentLast24h: number;
  cap: number;
}

export async function loadPlan(now = new Date()): Promise<{ due: DueReminder[]; sentLast24h: number }> {
  const since = new Date(now.getTime() - 21 * DAY).toISOString();
  const [leads, orders, events, unsubs] = await Promise.all([
    store.listLeads(since),
    store.listOrders(1000),
    store.listEvents(since, PLAN_EVENTS) as Promise<PlanEvent[]>,
    store.listEvents('2000-01-01T00:00:00Z', ['email_unsubscribed']),
  ]);
  const unsubscribed = new Set(unsubs.map((e) => String(e.props?.to ?? '')).filter(Boolean));
  const due = plan({ now, leads, orders, events, unsubscribed, emailKey });
  const sentLast24h = events.filter((e) => e.name === 'reminder_sent' && now.getTime() - Date.parse(e.created_at) < DAY).length;
  return { due, sentLast24h };
}

async function send(r: DueReminder, now: Date): Promise<{ ok: boolean; id?: string; error?: string }> {
  const email = render(r, { unsubscribeUrl: unsubscribeUrl(r.email), now });
  const body = JSON.stringify({
    from: `AstroRishi <${SITE.supportEmail}>`,
    to: [r.email],
    reply_to: SITE.supportEmail,
    subject: email.subject,
    html: email.html,
    text: email.text,
    headers: {
      'List-Unsubscribe': `<${oneClickUrl(r.email)}>, <mailto:${SITE.supportEmail}?subject=unsubscribe>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    tags: [{ name: 'type', value: 'reminder' }, { name: 'kind', value: r.kind }],
  });
  const url = env.RESEND_API_URL ?? 'https://api.resend.com/emails';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body,
      });
      if (res.status === 429 && attempt === 0) { await sleep(1500); continue; }
      const out = await res.text();
      if (!res.ok) return { ok: false, error: `${res.status} ${out.slice(0, 200)}` };
      try { return { ok: true, id: (JSON.parse(out) as { id?: string }).id }; } catch { return { ok: true }; }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { ok: false, error: '429 rate limited' };
}

/**
 * Plans and, unless this is a dry run, sends. Never throws for a single bad
 * email; each send or failure is recorded as an event.
 */
export async function runReminders({ dryRun, now = new Date() }: { dryRun: boolean; now?: Date }): Promise<RunResult> {
  const mode = env.REMINDERS;
  const cap = env.REMINDER_DAILY_CAP;
  const { due, sentLast24h } = await loadPlan(now);
  const allowed = due.filter((r) => mode === 'all' || (mode !== 'off' && r.order) || dryRun);
  const room = Math.max(0, cap - sentLast24h);
  const batch = allowed.slice(0, room);
  const summary = (r: DueReminder): DueSummary => ({
    kind: r.kind, to: maskEmail(r.email), name: r.name, reference: r.order?.reference, reason: r.failureReason,
  });
  const result: RunResult = {
    mode, dryRun, due: due.map(summary), held: due.length - batch.length, sent: 0, failed: 0, sentLast24h, cap,
  };
  if (dryRun || mode === 'off' || !configured.email()) return { ...result, dryRun: true };

  for (const [i, r] of batch.entries()) {
    if (i) await sleep(600); // Resend's default rate limit is a few requests a second.
    const out = await send(r, now);
    const props = {
      kind: r.kind, to: emailKey(r.email),
      ...(r.order ? { orderId: r.order.id, reference: r.order.reference } : {}),
      ...(r.leadId ? { leadId: r.leadId } : {}),
    };
    if (out.ok) {
      result.sent++;
      await store.track('reminder_sent', { ...props, resendId: out.id });
    } else if (out.error?.startsWith('429')) {
      // Daily quota or rate limit: stop here and let the next run pick up the rest.
      console.error('[reminders] Resend refused with 429, stopping this run:', out.error);
      result.held += batch.length - i;
      break;
    } else {
      result.failed++;
      console.error('[reminders] send failed', r.kind, out.error);
      await store.track('reminder_failed', { ...props, error: out.error?.slice(0, 200) });
    }
  }
  console.log('[reminders] run', JSON.stringify({ mode, due: due.length, sent: result.sent, failed: result.failed, held: result.held }));
  return result;
}
