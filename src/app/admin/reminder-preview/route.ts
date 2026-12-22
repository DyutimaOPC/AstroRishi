import { NextResponse } from 'next/server';
import { isAdmin } from '@/lib/admin';
import { PRODUCTS } from '@/lib/config/products';
import { render } from '@/lib/reminders/templates';
import type { DueReminder, ReminderKind } from '@/lib/reminders/plan';
import { unsubscribeUrl } from '@/lib/reminders/links';

export const dynamic = 'force-dynamic';

const KINDS: ReminderKind[] = ['payment_1', 'payment_2', 'payment_3', 'lead_1', 'lead_2', 'lead_3'];

/** Admin-only: shows a reminder email as it would arrive, filled with sample details. */
export async function GET(req: Request) {
  if (!(await isAdmin())) return new NextResponse('Sign in at /admin first.', { status: 401 });
  const q = new URL(req.url).searchParams;
  const kind = KINDS.find((k) => k === q.get('kind')) ?? 'payment_1';
  const email = 'asha.verma@example.com';
  const now = new Date();
  const created = new Date(now.getTime() - 3 * 3_600_000).toISOString();
  const p = PRODUCTS['name-numerology'];
  const r: DueReminder = kind.startsWith('payment')
    ? {
        kind, email, name: 'Asha Verma',
        order: { id: '00000000-0000-4000-8000-000000000000', reference: 'JN-2026-0000', product_slug: p.slug,
          state: 'QUESTIONNAIRE_COMPLETED', amount: p.price, full_name: 'Asha Verma', dob: '1992-08-14', email, created_at: created },
        failureReason: q.get('ok') ? undefined : 'payment_timed_out',
      }
    : { kind, email, name: 'Asha Verma', lead: { id: 'sample', full_name: 'Asha Verma', dob: '1992-08-14', email, created_at: created } };
  const out = render(r, { unsubscribeUrl: unsubscribeUrl(email), now });
  const banner = `<div style="font:13px/1.5 monospace;background:#1A1714;color:#F2F1EC;padding:10px 16px">Preview · ${kind} · Subject: ${out.subject.replace(/</g, '&lt;')}</div>`;
  return new NextResponse(out.html.replace('<body style="margin:0;padding:0;background:#F2F1EC">', `<body style="margin:0;padding:0;background:#F2F1EC">${banner}`), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
