import type { Metadata } from 'next';
import { Header, Footer } from '@/components/Chrome';
import { readUnsubscribeToken } from '@/lib/reminders/links';
import { SITE } from '@/lib/config/site';

export const metadata: Metadata = { title: 'Email reminders', robots: { index: false, follow: false } };

export default async function UnsubscribePage({ searchParams }: {
  searchParams: Promise<{ t?: string; done?: string; error?: string; invalid?: string }>;
}) {
  const q = await searchParams;
  const valid = Boolean(readUnsubscribeToken(q.t));

  return (
    <>
      <Header />
      <main className="wrap flex max-w-[560px] flex-col gap-5 py-14 lg:py-20">
        <span className="lbl text-sindoor">Email reminders</span>
        {!valid || q.invalid ? (
          <>
            <h1 className="disp text-[32px] leading-tight">This link is not valid.</h1>
            <p className="text-[16px] leading-relaxed text-ink-2">
              It may have been cut short when it was copied. Write to{' '}
              <a href={`mailto:${SITE.supportEmail}?subject=Unsubscribe`}>{SITE.supportEmail}</a> and we will stop the reminders by hand.
            </p>
          </>
        ) : q.done ? (
          <>
            <h1 className="disp text-[32px] leading-tight">You will not get any more reminders.</h1>
            <p className="text-[16px] leading-relaxed text-ink-2">
              We have stopped reminder emails to this address. If you ever buy a report, we will still email you the link to it.
            </p>
          </>
        ) : (
          <>
            <h1 className="disp text-[32px] leading-tight">Stop reminder emails?</h1>
            <p className="text-[16px] leading-relaxed text-ink-2">
              We send a few reminders after a free name check or an unfinished order. Press the button and we will not send this address any more.
            </p>
            {q.error && <p role="alert" className="text-[14.5px] text-sindoor">That did not go through. Please try once more.</p>}
            <form method="post" action={`/api/unsubscribe?t=${q.t}`}>
              <button type="submit" className="btn w-full sm:w-auto">Stop reminder emails</button>
            </form>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
