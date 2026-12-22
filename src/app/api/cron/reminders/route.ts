import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { runReminders } from '@/lib/reminders/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Constant-time check of Vercel's `Authorization: Bearer <CRON_SECRET>`. */
function authorised(header: string | null): boolean {
  if (!env.CRON_SECRET || !header) return false;
  const h = (s: string) => createHmac('sha256', 'cron').update(s).digest();
  return timingSafeEqual(h(header), h(`Bearer ${env.CRON_SECRET}`));
}

/**
 * Sends the reminder emails that are due. Vercel calls it three times a day
 * (vercel.json). Without CRON_SECRET nobody can trigger it; with REMINDERS=off
 * (the default) it only works out who is due and sends nothing.
 */
export async function GET(req: Request) {
  if (!env.CRON_SECRET)
    return NextResponse.json({ ok: false, error: 'CRON_SECRET is not set, so reminders are disabled.' }, { status: 503 });
  if (!authorised(req.headers.get('authorization')))
    return NextResponse.json({ ok: false, error: 'unauthorised' }, { status: 401 });
  try {
    const r = await runReminders({ dryRun: env.REMINDERS === 'off' });
    // Counts only: the response never carries an address.
    return NextResponse.json({
      ok: true, mode: r.mode, dryRun: r.dryRun, due: r.due.length, sent: r.sent, failed: r.failed,
      held: r.held, sentLast24h: r.sentLast24h, cap: r.cap,
      schedule: req.headers.get('x-vercel-cron-schedule') ?? undefined,
    });
  } catch (e) {
    console.error('[reminders] run failed', e);
    return NextResponse.json({ ok: false, error: 'run failed' }, { status: 500 });
  }
}
