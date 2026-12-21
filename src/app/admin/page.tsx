import Link from 'next/link';
import type { Metadata } from 'next';
import { store } from '@/lib/store';
import { storeKind } from '@/lib/store';
import { isAdmin, adminConfigured, totpConfigured, passwordIsWeak } from '@/lib/admin';
import { newTotpSecret, otpauthUri } from '@/lib/totp';
import { hoursAgoIso } from '@/lib/time';
import { AdminLogin } from '@/components/AdminLogin';
import { logout, regenerate, approve, deliver } from './actions';
import { STATE_LABEL, isPaid, canTransition } from '@/lib/orders/state';
import { PRODUCTS, rupees } from '@/lib/config/products';
import { configured } from '@/lib/env';
import { buildFunnel, STEPS, STEP_LABEL, type FunnelRow } from '@/lib/funnel';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  if (!adminConfigured())
    return <Shell><Notice title="Admin is not configured">
      Set <code className="font-mono">ADMIN_PASSWORD</code> in <code className="font-mono">.env.local</code> (at least 8
      characters) and restart the server.
    </Notice></Shell>;

  if (!(await isAdmin())) return <Shell><AdminLogin needsCode={totpConfigured()} /></Shell>;

  const orders = await store.listOrders(200);
  const paid = orders.filter((o) => isPaid(o.state));
  const revenue = paid.reduce((t, o) => t + o.amount, 0);
  const awaiting = orders.filter((o) => o.state === 'REPORT_READY').length;
  const days = Math.min(90, Math.max(1, Number((await searchParams).days) || 7));

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
        <div className="flex flex-col gap-1">
          <span className="lbl text-sindoor">Admin</span>
          <h1 className="disp text-[34px] leading-tight">Orders</h1>
        </div>
        <div className="flex items-center gap-5">
          <span className="font-mono text-[10px] uppercase tracking-[.14em] text-ink-3">
            store: {storeKind()} · payments: {configured.razorpay() ? 'live' : 'dev'} · email: {configured.email() ? 'on' : 'off'}
          </span>
          <form action={logout}><button className="btn-o min-h-[40px] px-4 text-sm">Sign out</button></form>
        </div>
      </div>

      <div className="grid gap-px border border-rule bg-rule sm:grid-cols-4">
        <Stat label="Orders" value={String(orders.length)} />
        <Stat label="Paid" value={String(paid.length)} />
        <Stat label="Revenue" value={rupees(revenue)} />
        <Stat label="Awaiting review" value={String(awaiting)} accent={awaiting > 0} />
      </div>

      {orders.length === 0 ? (
        <Notice title="No orders yet">Once someone completes the questionnaire, they will appear here.</Notice>
      ) : (
        <div className="overflow-x-auto border border-rule">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-ink text-[#B8B0A6]">
                {['Order', 'Customer', 'Report', 'State', 'Amount', 'Actions'].map((h) => (
                  <th key={h} className="lbl px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-b border-rule bg-paper-card align-top">
                  <td className="px-4 py-3 font-mono text-xs">
                    {o.reference}
                    <span className="block text-ink-3">{new Date(o.created_at).toLocaleString('en-IN')}</span>
                  </td>
                  <td className="px-4 py-3">
                    {o.full_name}
                    <span className="block text-xs text-ink-3">{o.phone ?? '—'}</span>
                    <span className="block text-xs text-ink-3">{o.email ?? '—'}</span>
                  </td>
                  <td className="px-4 py-3">{PRODUCTS[o.product_slug]?.name ?? o.product_slug}</td>
                  <td className="px-4 py-3">
                    <span className={`whitespace-nowrap px-2 py-1 font-mono text-[10px] uppercase tracking-[.1em] ${
                      o.state === 'DELIVERED' ? 'bg-[#E3EFE6] text-leaf'
                      : o.state === 'REPORT_READY' ? 'bg-sindoor-wash text-sindoor'
                      : 'bg-paper-2 text-ink-2'}`}>
                      {STATE_LABEL[o.state]}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{rupees(o.amount)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <ActionButton action={regenerate} orderId={o.id} label="Regenerate"
                        enabled={canTransition(o.state, 'REPORT_GENERATING')} />
                      <ActionButton action={approve} orderId={o.id} label="Approve"
                        enabled={canTransition(o.state, 'REVIEWED')} />
                      <ActionButton action={deliver} orderId={o.id} label="Mark delivered"
                        enabled={canTransition(o.state, 'DELIVERED')} />
                      <ViewReport orderId={o.id} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LeadsFunnel days={days} />

      <SecurityPanel />
    </Shell>
  );
}

/** Sign-in protection status, and the steps to turn on two-step sign-in. */
async function SecurityPanel() {
  const day = hoursAgoIso(24);
  let failed: number | null = null;
  try { failed = await store.countEvents('admin_login_failed', day); } catch { /* shown as unknown */ }
  const twoStep = totpConfigured();
  const secret = twoStep ? null : newTotpSecret();

  return (
    <section className="flex flex-col gap-4 pt-6">
      <div className="flex flex-col gap-1 border-b border-rule pb-4">
        <span className="lbl text-sindoor">Security</span>
        <h2 className="disp text-[28px] leading-tight">Admin sign-in</h2>
      </div>
      <div className="grid gap-px border border-rule bg-rule sm:grid-cols-3">
        <Stat label="Two-step sign-in" value={twoStep ? 'On' : 'Off'} accent={!twoStep} />
        <Stat label="Password" value={passwordIsWeak() ? 'Too short' : 'OK'} accent={passwordIsWeak()} />
        <Stat label="Failed sign-ins, 24h" value={failed === null ? '?' : String(failed)} accent={(failed ?? 0) > 0} />
      </div>
      <p className="text-sm leading-relaxed text-ink-2">
        Five wrong attempts from one address pause sign-in there for 15 minutes; fifty from anywhere in an hour pause it
        for everyone. Each lock, and each sign-in from a new address, is emailed to the admin address.
      </p>
      {passwordIsWeak() && (
        <Notice title="Use a longer password">
          ADMIN_PASSWORD is under 16 characters. Generate a long random one in a password manager, put it in Vercel →
          astro-rishi → Settings → Environment Variables, and redeploy. Changing it signs out every session.
        </Notice>
      )}
      {secret && (
        <div className="flex flex-col gap-3 border border-rule bg-paper-card p-6 text-[15px] leading-relaxed">
          <h3 className="disp text-2xl">Turn on two-step sign-in</h3>
          <ol className="list-decimal space-y-2 pl-5 text-ink-2">
            <li>In Google Authenticator, 1Password, Authy or similar, add an account by entering this setup key:
              <code className="mt-1 block select-all break-all border border-rule bg-paper px-3 py-2 font-mono text-sm text-ink">{secret}</code>
              (or open <a className="underline" href={otpauthUri(secret, 'admin')}>this setup link</a> on your phone).</li>
            <li>In Vercel → astro-rishi → Settings → Environment Variables, add <code className="font-mono">ADMIN_TOTP_SECRET</code> with
              the same key, then redeploy.</li>
            <li>From then on, sign-in asks for the six-digit code as well as the password.</li>
          </ol>
          <p className="text-xs text-ink-3">A new key is shown each time this page loads. Use the one you entered in your app for both steps.</p>
        </div>
      )}
    </section>
  );
}

/**
 * Every free-check lead in the window and the furthest step it reached, so
 * drop-off is visible per person rather than only as Meta's totals.
 */
async function LeadsFunnel({ days }: { days: number }) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  let rows: FunnelRow[] = [];
  let counts: Record<string, number> = {};
  try {
    const [leads, orders, events] = await Promise.all([
      store.listLeads(since), store.listOrders(2000), store.listEvents(since),
    ]);
    ({ rows, counts } = buildFunnel(leads, orders, events));
  } catch (e) {
    return <Notice title="Leads funnel unavailable">{e instanceof Error ? e.message : 'Could not load leads.'}</Notice>;
  }
  const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <section className="flex flex-col gap-4 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
        <div className="flex flex-col gap-1">
          <span className="lbl text-sindoor">Leads funnel</span>
          <h2 className="disp text-[28px] leading-tight">{rows.length} free checks in the last {days} days</h2>
        </div>
        <div className="flex gap-2 font-mono text-[10px] uppercase tracking-[.12em]">
          {[1, 7, 30].map((d) => (
            <Link key={d} href={`/admin?days=${d}`} className={`border px-2.5 py-1.5 ${d === days ? 'border-sindoor text-sindoor' : 'border-rule text-ink-2'}`}>{d}d</Link>
          ))}
        </div>
      </div>
      <div className="grid gap-px border border-rule bg-rule sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((s) => <Stat key={s} label={STEP_LABEL[s]} value={String(counts[s] ?? 0)} accent={s === 'payment_failed' && (counts[s] ?? 0) > 0} />)}
      </div>
      {rows.length > 0 && (
        <div className="overflow-x-auto border border-rule">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-ink text-[#B8B0A6]">
                {['When', 'Lead', 'Came from', 'Furthest step', 'Detail'].map((h) => <th key={h} className="lbl px-4 py-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ lead, step, orders, failure, payAttempts }) => (
                <tr key={lead.id} className="border-t border-rule align-top">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{fmt(lead.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{lead.full_name}</div>
                    <div className="text-xs text-ink-3">{lead.phone} · {lead.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {lead.attribution?.utm_source
                      ? <>{lead.attribution.utm_source}{lead.attribution.utm_campaign ? ` / ${lead.attribution.utm_campaign}` : ''}</>
                      : <span className="text-ink-3">not recorded</span>}
                  </td>
                  <td className={`px-4 py-3 font-semibold ${step === 'paid' ? 'text-leaf' : step === 'payment_failed' ? 'text-sindoor' : ''}`}>{STEP_LABEL[step]}</td>
                  <td className="px-4 py-3 text-xs text-ink-2">
                    {orders.map((o) => `${o.reference} (${PRODUCTS[o.product_slug]?.name ?? o.product_slug})`).join(', ')}
                    {payAttempts > 0 && ` · ${payAttempts} payment attempt${payAttempts > 1 ? 's' : ''}`}
                    {failure && <div className="text-sindoor">{failure}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function ViewReport({ orderId }: { orderId: string }) {
  const token = await store.tokenForOrder(orderId);
  if (!token) return null;
  return (
    <Link href={`/r/${token}`} className="border border-rule px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[.1em] text-ink-2 hover:border-sindoor hover:text-sindoor">
      View
    </Link>
  );
}

function ActionButton({ action, orderId, label, enabled }: {
  action: (fd: FormData) => Promise<void>; orderId: string; label: string; enabled: boolean;
}) {
  if (!enabled) return null;
  return (
    <form action={action}>
      <input type="hidden" name="orderId" value={orderId} />
      <button className="border border-rule px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[.1em] text-ink-2 hover:border-sindoor hover:text-sindoor">
        {label}
      </button>
    </form>
  );
}

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="wrap flex max-w-[1200px] flex-col gap-6 py-10">{children}</main>
);
const Stat = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={`flex flex-col gap-1 p-5 ${accent ? 'bg-sindoor-wash' : 'bg-paper-card'}`}>
    <span className={`lbl ${accent ? 'text-sindoor' : ''}`}>{label}</span>
    <span className={`disp text-[32px] leading-none ${accent ? 'text-sindoor' : ''}`}>{value}</span>
  </div>
);
const Notice = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="border border-rule bg-paper-card p-6">
    <h2 className="disp mb-2 text-2xl">{title}</h2>
    <p className="text-[15px] leading-relaxed text-ink-2">{children}</p>
  </div>
);
