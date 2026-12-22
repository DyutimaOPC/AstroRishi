import { z } from 'zod';

const schema = z.object({
  NEXT_PUBLIC_SITE_URL: z.preprocess(
    (v) => (typeof v === 'string' && v.length > 0 ? v : undefined),
    z.string().url().default('https://astrorishi.org'),
  ),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  /** Base32 secret from /admin's two-step setup. When set, sign-in also needs the authenticator code. */
  ADMIN_TOTP_SECRET: z.string().regex(/^[A-Z2-7=\s]{16,}$/i, 'ADMIN_TOTP_SECRET must be a base32 secret').optional(),
  /** Vercel sends it as a Bearer token on cron calls; the reminder job refuses any call without it. */
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters').optional(),
  /** Reminder emails: off (default, preview only), payments (unpaid orders only) or all (also free-check leads). */
  REMINDERS: z.enum(['off', 'payments', 'all']).catch('off').default('off'),
  /** Most reminder emails in any 24 hours. Leaves Resend's free 100/day for report emails. */
  REMINDER_DAILY_CAP: z.coerce.number().int().min(0).max(1000).catch(40).default(40),
  /** Signs unsubscribe links. Falls back to the Supabase service key when unset. */
  EMAIL_LINK_SECRET: z.string().min(16).optional(),
  /** Only for local testing against a mock; leave unset in production. */
  RESEND_API_URL: z.string().url().optional(),
  NEXT_PUBLIC_META_PIXEL_ID: z.string().optional(),
  META_CAPI_TOKEN: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(),
  PRICE_NAME_NUMEROLOGY: z.coerce.number().int().positive().optional(),
  PRICE_CAREER_RELATIONSHIP: z.coerce.number().int().positive().optional(),
  PRICE_BOTH: z.coerce.number().int().positive().optional(),
  PRICE_KUNDLI: z.coerce.number().int().positive().optional(),
  COMPARE_NAME_NUMEROLOGY: z.coerce.number().int().positive().optional(),
  COMPARE_CAREER_RELATIONSHIP: z.coerce.number().int().positive().optional(),
  COMPARE_BOTH: z.coerce.number().int().positive().optional(),
  COMPARE_KUNDLI: z.coerce.number().int().positive().optional(),
});

export const env = schema.parse(process.env);

export class MissingConfig extends Error {
  constructor(keys: string[], what: string) {
    super(`${what} needs ${keys.join(', ')} in your environment. Add it to .env.local and restart.`);
    this.name = 'MissingConfig';
  }
}

export function require_(keys: (keyof typeof env)[], what: string) {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new MissingConfig(missing as string[], what);
}

export const configured = {
  db: () => !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
  razorpay: () => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
  email: () => !!env.RESEND_API_KEY,
};
