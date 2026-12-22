import { compute } from '@/lib/numerology';
import { TONE, gridInsight, freeCheckToken } from '@/lib/numerology/freeCheck';
import { PRODUCTS, rupees } from '@/lib/config/products';
import { currentSale } from '@/lib/config/sales';
import { SITE } from '@/lib/config/site';
import type { DueReminder, ReminderKind } from './plan';
import { tracked } from './links';

/**
 * The six reminder emails. Plain, factual, and honest: no countdowns, no
 * invented scarcity, no promised outcomes. Each one says why it was sent and
 * how to stop them.
 */

export interface RenderedEmail { subject: string; preheader: string; html: string; text: string }

interface Block { kind: 'p' | 'small' | 'facts' | 'list' | 'button' | 'link'; text?: string; items?: string[]; rows?: [string, string][]; href?: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const firstName = (full: string): string => {
  const w = full.trim().split(/\s+/)[0] ?? '';
  return w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : 'there';
};

const whatsapp = () => `+91 ${SITE.whatsapp.slice(0, 5)} ${SITE.whatsapp.slice(5)}`;

/** One practical tip matched to why the last payment failed. */
export function paymentTip(reason?: string, inApp?: boolean): string | null {
  const r = (reason ?? '').toLowerCase();
  if (inApp)
    return 'Last time the page was open inside Instagram or Facebook, where UPI apps often fail to open or hand back. The button below opens in your normal browser, which is more reliable.';
  if (r.includes('timed_out') || r.includes('timeout'))
    return 'UPI requests expire if they are not approved in your UPI app within a few minutes. Keep the app open when you pay, or choose card or netbanking instead.';
  if (r.includes('cancel') || r.includes('closed') || r.includes('dismiss'))
    return 'If you closed the payment window by mistake, the button below opens it again.';
  if (r.includes('insufficient') || r.includes('limit') || r.includes('declined') || r.includes('bank'))
    return 'Your bank or UPI app declined the last attempt. Another UPI app, a card or netbanking usually goes through.';
  if (r) return 'If the same method fails again, try a different UPI app, a card or netbanking.';
  return null;
}

function saleLine(price: number, compare: number, now: Date): string {
  const sale = currentSale(now);
  const off = compare > price ? ` (standard price ${rupees(compare)})` : '';
  return `${sale ? `${sale.name} price` : 'Price'}: ${rupees(price)}${off}.`;
}

function build(r: DueReminder, now: Date): { subject: string; preheader: string; blocks: Block[]; why: string } {
  const first = firstName(r.name);

  if (r.order) {
    const o = r.order;
    const p = PRODUCTS[o.product_slug];
    const failed = Boolean(r.failureReason);
    const tip = paymentTip(r.failureReason, r.inApp);
    const link = tracked(`/checkout/${o.id}`, r.kind);
    const why = 'You are getting this because you started an order on astrorishi.org with this email address.';
    const facts: Block = { kind: 'facts', rows: [['Report', `${p.name} Report`], ['For', o.full_name], ['Order', o.reference], ['Amount', rupees(o.amount)]] };
    const help: Block = { kind: 'small', text: `Questions, or if money left your account for a failed attempt: reply to this email or WhatsApp ${whatsapp()} with order ${o.reference}.` };

    if (r.kind === 'payment_1') return {
      why,
      subject: failed ? `Your payment didn't go through — your ${p.name} report is saved` : `Your ${p.name} report is one step away`,
      preheader: 'Your answers are saved. Pick up where you left off.',
      blocks: [
        { kind: 'p', text: `Namaste ${first},` },
        { kind: 'p', text: failed
          ? `Your payment for the ${p.name} Report did not complete. Your answers are saved, so you can go straight back to payment.`
          : `You answered the questions for your ${p.name} Report but did not finish paying. Your answers are saved, so you will not need to fill them in again.` },
        facts,
        ...(tip ? [{ kind: 'p', text: tip } as Block] : []),
        { kind: 'button', text: `Complete payment — ${rupees(o.amount)}`, href: link },
        { kind: 'small', text: 'The report is generated as soon as payment goes through and the link is emailed to you.' },
        help,
      ],
    };
    if (r.kind === 'payment_2') return {
      why,
      subject: `Still want your ${p.name} report, ${first}?`,
      preheader: `Order ${o.reference} is still open.`,
      blocks: [
        { kind: 'p', text: `Namaste ${first},` },
        { kind: 'p', text: `Your order ${o.reference} is still open and your answers are saved. This is what the ${p.name} Report covers:` },
        { kind: 'list', items: p.inclusions.slice(0, 6) },
        ...(tip ? [{ kind: 'p', text: tip } as Block] : []),
        { kind: 'button', text: `Complete payment — ${rupees(o.amount)}`, href: link },
        help,
      ],
    };
    return {
      why,
      subject: `Last reminder about your ${p.name} report`,
      preheader: `We won't email about order ${o.reference} again.`,
      blocks: [
        { kind: 'p', text: `Namaste ${first},` },
        { kind: 'p', text: `This is the last email we will send about order ${o.reference}. If you would still like the ${p.name} Report, the button below takes you straight to payment. If not, there is nothing you need to do.` },
        { kind: 'button', text: `Complete payment — ${rupees(o.amount)}`, href: link },
        help,
      ],
    };
  }

  // Free-check leads.
  const lead = r.lead!;
  const p = PRODUCTS['name-numerology'];
  const c = compute({ fullName: lead.full_name, dob: lead.dob });
  const band = c.nameAnalysis.current.verdict;
  const resultLink = tracked(`/check/${freeCheckToken(lead.full_name, lead.dob)}`, r.kind);
  const reportLink = tracked('/start/name-numerology', r.kind);
  const why = 'You are getting this because you used the free name check on astrorishi.org with this email address.';
  const options = c.nameAnalysis.options.length;
  const price: Block = { kind: 'p', text: saleLine(p.price, p.comparePrice, now) };
  const buy: Block = { kind: 'button', text: `Get the full report — ${rupees(p.price)}`, href: reportLink };
  const again: Block = { kind: 'link', text: 'See your free result again', href: resultLink };
  const help: Block = { kind: 'small', text: `Questions? Reply to this email or WhatsApp ${whatsapp()}.` };

  if (r.kind === 'lead_1') return {
    why,
    subject: `${first}, your free name check result`,
    preheader: `Name number ${c.core.name.digit}, life path ${c.core.lifePath}, fit score ${c.score}/100.`,
    blocks: [
      { kind: 'p', text: `Namaste ${first},` },
      { kind: 'p', text: `You checked “${lead.full_name}” against your birth date on AstroRishi. Here is what it showed:` },
      { kind: 'facts', rows: [
        ['Name number', `${c.core.name.digit} — ${TONE[c.core.name.digit]}`],
        ['Life path', `${c.core.lifePath} — ${TONE[c.core.lifePathDigit]}`],
        ['Fit score', `${c.score} / 100 (${band} fit)`],
      ] },
      { kind: 'p', text: gridInsight(c) },
      { kind: 'p', text: options
        ? `The free check is the short version. The full ${p.name} Report scores ${options} alternative spelling${options > 1 ? 's' : ''} of your name against your birth date, and adds your full grid, core numbers and a year-ahead reading.`
        : `The free check is the short version. The full ${p.name} Report adds your full grid, core numbers, a year-ahead reading and a plan.` },
      price, buy, again, help,
    ],
  };
  if (r.kind === 'lead_2') return {
    why,
    subject: options ? `${options} scored spellings of your name are waiting` : `What the full name report adds, ${first}`,
    preheader: 'What the full report covers, and what it costs.',
    blocks: [
      { kind: 'p', text: `Namaste ${first},` },
      { kind: 'p', text: band === 'strong'
        ? `Your free check showed your name and birth date sit well together (${c.score}/100). The full report shows why, and which numbers to lean on this year.`
        : `Your free check gave your name a ${band} fit with your birth date (${c.score}/100). The full report shows which spellings would fit better and how to make a change stick.` },
      { kind: 'list', items: p.inclusions.slice(0, 6) },
      price, buy, again, help,
    ],
  };
  return {
    why,
    subject: 'One last note about your name check',
    preheader: "We won't email about it again.",
    blocks: [
      { kind: 'p', text: `Namaste ${first},` },
      { kind: 'p', text: `This is the last email we will send about your free name check. Your result stays available at the link below, and the full ${p.name} Report is there whenever you want it.` },
      price, buy, again, help,
    ],
  };
}

const DISCLAIMER = 'AstroRishi reports are interpretive guidance for personal reflection. They are not predictions, and not medical, psychological, legal or financial advice. No outcome is guaranteed.';

export function render(r: DueReminder, opts: { unsubscribeUrl: string; now?: Date }): RenderedEmail {
  const { subject, preheader, blocks, why } = build(r, opts.now ?? new Date());

  const text = [
    ...blocks.flatMap((b) => {
      switch (b.kind) {
        case 'facts': return [b.rows!.map(([k, v]) => `${k}: ${v}`).join('\n'), ''];
        case 'list': return [b.items!.map((i) => `• ${i}`).join('\n'), ''];
        case 'button': return [`${b.text}:`, b.href!, ''];
        case 'link': return [`${b.text}:`, b.href!, ''];
        default: return [b.text!, ''];
      }
    }),
    'AstroRishi',
    '',
    '—',
    why,
    `Stop these reminders: ${opts.unsubscribeUrl}`,
    '',
    DISCLAIMER,
  ].join('\n');

  const F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  const body = blocks.map((b) => {
    switch (b.kind) {
      case 'p': return `<p style="${F}margin:0 0 16px;font-size:16px;line-height:1.55;color:#1A1714">${esc(b.text!)}</p>`;
      case 'small': return `<p style="${F}margin:0 0 16px;font-size:13.5px;line-height:1.5;color:#57514A">${esc(b.text!)}</p>`;
      case 'facts': return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid #E3DFD5;background:#FFFDF8">${b.rows!.map(([k, v], i) =>
        `<tr><td style="${F}padding:10px 14px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#8A8279;white-space:nowrap;vertical-align:top;${i ? 'border-top:1px solid #EDEAE2;' : ''}">${esc(k)}</td><td style="${F}padding:10px 14px;font-size:15px;color:#1A1714;${i ? 'border-top:1px solid #EDEAE2;' : ''}">${esc(v)}</td></tr>`).join('')}</table>`;
      case 'list': return `<ul style="${F}margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6;color:#1A1714">${b.items!.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
      case 'button': return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background:#BE3A2B"><a href="${esc(b.href!)}" style="${F}display:inline-block;padding:14px 26px;font-size:16px;font-weight:600;color:#F9F1EF;text-decoration:none">${esc(b.text!)}</a></td></tr></table>`;
      case 'link': return `<p style="${F}margin:0 0 18px;font-size:15px"><a href="${esc(b.href!)}" style="color:#BE3A2B">${esc(b.text!)}</a></p>`;
    }
  }).join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F2F1EC">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F1EC"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #E3DFD5">
<tr><td style="padding:22px 28px 6px;border-bottom:3px solid #BE3A2B"><span style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#1A1714">AstroRishi</span></td></tr>
<tr><td style="padding:24px 28px 8px">
${body}
<p style="${F}margin:0 0 6px;font-size:16px;color:#1A1714">AstroRishi</p>
</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #EDEAE2">
<p style="${F}margin:0 0 8px;font-size:12px;line-height:1.5;color:#8A8279">${esc(why)} <a href="${esc(opts.unsubscribeUrl)}" style="color:#8A8279">Stop these reminders</a>.</p>
<p style="${F}margin:0;font-size:11.5px;line-height:1.5;color:#8A8279">${esc(DISCLAIMER)}</p>
</td></tr>
</table></td></tr></table></body></html>`;

  return { subject, preheader, html, text };
}

export const KIND_LABEL: Record<ReminderKind, string> = {
  payment_1: 'Payment 1 — an hour after they leave checkout',
  payment_2: 'Payment 2 — a day after the first',
  payment_3: 'Payment 3 (last) — 3 days after the second',
  lead_1: 'Free check 1 — 2 hours after the check',
  lead_2: 'Free check 2 — 2 days after the first',
  lead_3: 'Free check 3 (last) — 4 days after the second',
};
