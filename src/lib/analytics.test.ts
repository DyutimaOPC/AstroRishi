import { describe, expect, it } from 'vitest';
import { classifyLink, routeTemplate, type LinkClick } from './analytics';

const ORIGIN = 'https://www.astrorishi.org';
const click = (href: string, over: Partial<LinkClick> = {}): LinkClick =>
  ({ href, origin: ORIGIN, page: '/', label: 'Label', region: 'main', ...over });

describe('routeTemplate', () => {
  it('hides the name and birth date encoded in a free-check result URL', () => {
    const token = Buffer.from('Asha Verma|1990-04-17').toString('base64url');
    expect(routeTemplate(`/check/${token}`)).toBe('/check/:id');
  });
  it('hides report tokens and order ids', () => {
    expect(routeTemplate('/r/abc123secret')).toBe('/r/:token');
    expect(routeTemplate('/checkout/ord_1')).toBe('/checkout/:id');
    expect(routeTemplate('/thank-you/ord_1')).toBe('/thank-you/:id');
  });
  it('leaves public pages alone', () => {
    expect(routeTemplate('/check')).toBe('/check');
    expect(routeTemplate('/reports/name-numerology')).toBe('/reports/name-numerology');
  });
});

describe('classifyLink', () => {
  it('maps WhatsApp, email and phone links to the standard Contact event', () => {
    expect(classifyLink(click('https://wa.me/7976042047'))).toMatchObject({ kind: 'track', name: 'Contact', params: { method: 'whatsapp' } });
    expect(classifyLink(click('mailto:help@astrorishi.org'))).toMatchObject({ kind: 'track', name: 'Contact', params: { method: 'email' } });
    expect(classifyLink(click('tel:+917976042047'))).toMatchObject({ kind: 'track', name: 'Contact', params: { method: 'phone' } });
  });

  it('names funnel CTAs by where they lead', () => {
    expect(classifyLink(click(`${ORIGIN}/check`))?.name).toBe('ClickFreeCheck');
    expect(classifyLink(click(`${ORIGIN}/start/name-numerology`))).toMatchObject({
      name: 'ClickGetReport', params: { content_ids: ['name-numerology'], destination: '/start/name-numerology' },
    });
    expect(classifyLink(click(`${ORIGIN}/reports`))).toMatchObject({ name: 'ClickViewReport', params: { destination: '/reports' } });
    expect(classifyLink(click(`${ORIGIN}/reports/both`))).toMatchObject({ name: 'ClickViewReport', params: { content_ids: ['both'] } });
    expect(classifyLink(click(`${ORIGIN}/r/secret-token`))).toMatchObject({ name: 'ClickReadReport', params: { destination: '/r/:token' } });
  });

  it('treats every other internal link as navigation', () => {
    expect(classifyLink(click(`${ORIGIN}/faq`, { region: 'header', label: 'FAQ' }))).toEqual({
      kind: 'trackCustom', name: 'ClickNav',
      params: { cta: 'FAQ', position: 'header', page: '/', destination: '/faq' },
    });
    expect(classifyLink(click(`${ORIGIN}/`))?.params.destination).toBe('/');
  });

  it('marks links to other sites as outbound, by host only', () => {
    expect(classifyLink(click('https://example.com/some/path?q=1'))).toMatchObject({
      name: 'ClickOutbound', params: { destination: 'example.com' },
    });
  });

  it('never sends the personal part of the page the click happened on', () => {
    const token = Buffer.from('Test User|1988-01-01').toString('base64url');
    const ev = classifyLink(click(`${ORIGIN}/start/name-numerology`, { page: `/check/${token}` }));
    expect(ev?.params.page).toBe('/check/:id');
    expect(JSON.stringify(ev)).not.toContain(token);
  });

  it('tidies the label and caps its length', () => {
    const ev = classifyLink(click(`${ORIGIN}/check`, { label: '  Check my\n name   free  ' + 'x'.repeat(100) }));
    const cta = ev?.params.cta as string;
    expect(cta.startsWith('Check my name free')).toBe(true);
    expect(cta.length).toBe(60);
  });

  it('ignores javascript: and other non-web links', () => {
    expect(classifyLink(click('javascript:void(0)'))).toBeNull();
  });
});
