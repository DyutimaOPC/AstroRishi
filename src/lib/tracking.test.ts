import { describe, expect, it } from 'vitest';
import { clientContext, isInAppBrowser } from './clientContext';
import { failureDetails, orderKeys } from './razorpayWebhook';

const UA = {
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-A146B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 450dpi; 1080x2208; samsung; SM-A146B; a14x; s5e8535; en_IN; 674675155)',
  facebookIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/493.0.0.42.105;FBBV/668912345;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  safariIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  androidWebview: 'Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('clientContext', () => {
  it('recognises the in-app browsers that Meta ads open in', () => {
    expect(clientContext(UA.instagramAndroid)).toEqual({ browser: 'instagram', os: 'android' });
    expect(clientContext(UA.facebookIos)).toEqual({ browser: 'facebook', os: 'ios' });
    expect(clientContext(UA.androidWebview)).toEqual({ browser: 'other_in_app', os: 'android' });
  });
  it('treats ordinary browsers as browsers', () => {
    expect(clientContext(UA.chromeAndroid)).toEqual({ browser: 'browser', os: 'android' });
    expect(clientContext(UA.safariIos)).toEqual({ browser: 'browser', os: 'ios' });
    expect(clientContext(UA.macChrome)).toEqual({ browser: 'browser', os: 'desktop' });
    expect(isInAppBrowser(clientContext(UA.safariIos))).toBe(false);
    expect(isInAppBrowser(clientContext(UA.instagramAndroid))).toBe(true);
  });
  it('copes with no user agent', () => {
    expect(clientContext(undefined)).toEqual({ browser: 'browser', os: 'desktop' });
  });
});

describe('orderKeys', () => {
  it('reads the Razorpay order id, our order id and the reference', () => {
    expect(orderKeys({
      event: 'payment.captured',
      payload: { payment: { entity: { order_id: 'order_A', notes: { order_id: '0d2b1cd2-969b-485e-8c22-c5863b36c8e4', reference: 'JN-2026-1234' } } } },
    })).toEqual({ razorpayOrderId: 'order_A', orderId: '0d2b1cd2-969b-485e-8c22-c5863b36c8e4', reference: 'JN-2026-1234' });
  });
  it('falls back to the order receipt when a payment has no notes (Razorpay sends [])', () => {
    expect(orderKeys({
      event: 'order.paid',
      payload: { payment: { entity: { order_id: 'order_B', notes: [] } }, order: { entity: { id: 'order_B', receipt: 'JN-2026-9999' } } },
    })).toEqual({ razorpayOrderId: 'order_B', orderId: undefined, reference: 'JN-2026-9999' });
  });
  it('ignores an order id in notes that is not a uuid', () => {
    expect(orderKeys({ payload: { payment: { entity: { notes: { order_id: "x' or 1=1" } } } } }).orderId).toBeUndefined();
  });
});

describe('failureDetails', () => {
  it('keeps the reason for the failure and drops personal details', () => {
    const d = failureDetails({
      id: 'pay_1', method: 'upi', amount: 9900, upi: { flow: 'intent' },
      error_code: 'BAD_REQUEST_ERROR', error_reason: 'payment_timed_out', error_source: 'customer',
      error_step: 'payment_authentication', error_description: 'Payment was unsuccessful as you could not complete it in time.',
      // fields that must never be logged
      ...({ vpa: 'someone@okaxis', email: 'a@b.c', contact: '+919999999999' } as object),
    });
    expect(d).toEqual({
      razorpayPaymentId: 'pay_1', method: 'upi', upi_flow: 'intent', amount_paise: 9900,
      error_code: 'BAD_REQUEST_ERROR', error_reason: 'payment_timed_out', error_source: 'customer',
      error_step: 'payment_authentication', error_description: 'Payment was unsuccessful as you could not complete it in time.',
    });
    expect(JSON.stringify(d)).not.toMatch(/okaxis|a@b\.c|9999999999/);
  });
});
