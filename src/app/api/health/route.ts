import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { configured } from '@/lib/env';
import { calendarDaysLeft, currentSale } from '@/lib/config/sales';

export const dynamic = 'force-dynamic';

/**
 * Health check. Vercel calls it once a day (vercel.json), and the query below
 * counts as database activity, so the Supabase Free project never goes the
 * seven quiet days that get it paused. Uptime monitors can call it too:
 * 200 means the site and the database both answered, 503 means one did not.
 */
export async function GET() {
  const started = Date.now();
  let database: 'ok' | 'error' | 'not_configured' = 'not_configured';
  let databaseError: string | undefined;

  if (configured.db()) {
    try {
      const { error } = await db().from('events').select('id').limit(1);
      if (error) { database = 'error'; databaseError = error.message; }
      else database = 'ok';
    } catch (e) {
      database = 'error';
      databaseError = e instanceof Error ? e.message : 'unknown';
    }
  }

  const sale = currentSale();
  const daysLeft = calendarDaysLeft();
  const warnings: string[] = [];
  if (databaseError) warnings.push(`database: ${databaseError}`);
  if (daysLeft < 0) warnings.push('the sale calendar has run out; add new sales in src/lib/config/sales.ts');
  else if (daysLeft <= 14) warnings.push(`the sale calendar runs out in ${daysLeft} days; add new sales in src/lib/config/sales.ts`);

  if (database === 'error') console.error('[health] database check failed:', databaseError);

  return NextResponse.json(
    {
      ok: database !== 'error',
      time: new Date().toISOString(),
      database,
      databaseMs: Date.now() - started,
      sale: sale?.name ?? null,
      saleCalendarDaysLeft: daysLeft,
      warnings,
    },
    { status: database === 'error' ? 503 : 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
