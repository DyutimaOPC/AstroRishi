'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Lock } from './icons';
import { track, trackCustom } from './Analytics';

interface RzpFailure {
  error?: {
    code?: string; description?: string; source?: string; step?: string; reason?: string;
    metadata?: { payment_id?: string; order_id?: string };
  };
}
interface RzpInstance { open: () => void; on: (event: 'payment.failed', cb: (r: RzpFailure) => void) => void }

declare global {
  interface Window { Razorpay?: new (options: Record<string, unknown>) => RzpInstance }
}

/**
 * Records a checkout step against the order in our own database (see
 * /api/events). sendBeacon survives the page being backgrounded while the
 * customer is in their UPI app, which a plain fetch does not.
 */
function logFunnel(name: string, orderId: string, props: Record<string, string | number | boolean | null> = {}) {
  try {
    const body = JSON.stringify({ name, orderId, props });
    const sent = navigator.sendBeacon?.('/api/events', new Blob([body], { type: 'application/json' }));
    if (!sent) void fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
  } catch { /* logging must never get in the way of paying */ }
}

export function PayButton({ orderId, productSlug, amount, amountLabel, devMode }: {
  orderId: string; productSlug: string; amount: number; amountLabel: string; devMode: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempts = useRef(0);
  const failed = useRef(false);

  const product = { content_ids: [productSlug], value: amount, currency: 'INR' };

  useEffect(() => { logFunnel('checkout_viewed', orderId); }, [orderId]);

  async function pay() {
    setBusy(true); setError(null);
    attempts.current += 1;
    failed.current = false;
    track('AddPaymentInfo', product);
    logFunnel('pay_clicked', orderId, { attempt: attempts.current });
    try {
      if (devMode) {
        const res = await fetch('/api/dev/pay', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? 'Could not complete the test payment.');
        router.push(`/thank-you/${orderId}`);
        return;
      }

      const res = await fetch('/api/razorpay/order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Could not start the payment.');
      const o = await res.json();

      await loadRazorpay();
      if (!window.Razorpay) throw new Error('The payment window could not load. Check your connection and try again.');

      const rzp = new window.Razorpay({
        key: o.keyId, amount: o.amount, currency: o.currency, order_id: o.razorpayOrderId,
        name: 'AstroRishi', description: `Report ${o.reference}`,
        prefill: { name: o.name, email: o.email, contact: o.phone },
        // Carried on the payment itself, so the webhook can always find the order.
        notes: { order_id: orderId, reference: o.reference },
        theme: { color: '#BE3A2B' },
        handler: (r: { razorpay_payment_id?: string }) => {
          logFunnel('payment_success_client', orderId, { payment_id: r.razorpay_payment_id ?? null, attempt: attempts.current });
          router.push(`/thank-you/${orderId}`);
        },
        modal: { ondismiss: () => {
          logFunnel('payment_modal_closed', orderId, { after_failure: failed.current, attempt: attempts.current });
          trackCustom('PaymentCancelled', { ...product, after_failure: failed.current });
          setBusy(false);
          setError(failed.current
            ? 'That payment did not go through and nothing has been charged. Try again, or choose another UPI app or a card.'
            : 'Payment was cancelled. Nothing has been charged.');
        } },
      });
      // Razorpay keeps its window open after a failure so the customer can retry;
      // this is the only place the browser learns why it failed.
      rzp.on('payment.failed', (r) => {
        failed.current = true;
        const e = r.error ?? {};
        logFunnel('payment_failed_client', orderId, {
          code: e.code ?? null, reason: e.reason ?? null, source: e.source ?? null, step: e.step ?? null,
          description: e.description?.slice(0, 200) ?? null, payment_id: e.metadata?.payment_id ?? null,
          attempt: attempts.current,
        });
        trackCustom('PaymentFailed', { ...product, reason: e.reason ?? 'unknown', source: e.source ?? 'unknown' });
      });
      rzp.open();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong.';
      logFunnel('payment_failed_client', orderId, { code: 'CHECKOUT_DID_NOT_OPEN', description: message.slice(0, 200), attempt: attempts.current });
      trackCustom('PaymentFailed', { ...product, reason: message.slice(0, 80) });
      setError(message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={pay} disabled={busy} className="btn w-full text-[17px] disabled:opacity-60">
        {busy ? 'Opening payment…' : `Pay ${amountLabel} securely`} <ArrowRight size={17} />
      </button>
      {error && <p role="alert" className="border-l-2 border-sindoor bg-sindoor-wash px-3 py-2 text-sm">{error}</p>}
      {devMode && (
        <p className="border border-dashed border-sindoor px-3 py-2 text-center text-xs text-ink-2">
          Razorpay keys are not configured, so this button completes a test payment without charging anything.
        </p>
      )}
      <p className="flex items-center justify-center gap-2 text-center text-[12.5px] text-ink-3">
        <Lock size={13} /> Payment handled by Razorpay. We never see your card.
      </p>
    </div>
  );
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not reach Razorpay.'));
    document.body.appendChild(s);
  });
}
