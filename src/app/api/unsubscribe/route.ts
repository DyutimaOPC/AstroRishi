import { NextResponse } from 'next/server';
import { store } from '@/lib/store';
import { readUnsubscribeToken } from '@/lib/reminders/links';

export const dynamic = 'force-dynamic';

/**
 * Unsubscribe from reminder emails. Mail apps POST here directly when someone
 * presses their built-in Unsubscribe button (RFC 8058 one-click); the page at
 * /unsubscribe posts here from its button. A GET never unsubscribes, because
 * link scanners open every link in an email.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('t');
  const key = readUnsubscribeToken(token);
  const body = await req.text().catch(() => '');
  const oneClick = body.includes('List-Unsubscribe=One-Click');

  if (!key) return oneClick
    ? new NextResponse(null, { status: 400 })
    : NextResponse.redirect(new URL('/unsubscribe?invalid=1', url), 303);

  try {
    const already = await store.countEvents('email_unsubscribed', '2000-01-01T00:00:00Z', { to: key });
    if (!already) await store.track('email_unsubscribed', { to: key, via: oneClick ? 'one_click' : 'page' });
  } catch (e) {
    console.error('[unsubscribe] could not record', e);
    return oneClick ? new NextResponse(null, { status: 500 }) : NextResponse.redirect(new URL(`/unsubscribe?t=${token}&error=1`, url), 303);
  }
  return oneClick ? new NextResponse(null, { status: 200 }) : NextResponse.redirect(new URL(`/unsubscribe?t=${token}&done=1`, url), 303);
}
