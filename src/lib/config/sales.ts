/**
 * The sale calendar. The banner, the homepage and checkout name whichever sale
 * covers today's date in India, so the name changes on its own as the dates
 * pass, with no deploy. Add the next entries before the last one runs out:
 * /api/health starts warning 14 days ahead.
 *
 * Dates are inclusive, in IST, as YYYY-MM-DD. Festival dates are from the 2027
 * panchang (Sankranti 14-15 Jan, Vasant Panchami 11 Feb, Maha Shivratri 6 Mar,
 * Holi 22 Mar, Ugadi and Chaitra Navratri 7 Apr, Akshaya Tritiya 9 May).
 */
export interface Sale {
  name: string;
  from: string;
  until: string;
}

export const SALES: readonly Sale[] = [
  { name: 'New Year 2027 Sale', from: '2026-12-20', until: '2027-01-07' },
  { name: 'Makar Sankranti Sale', from: '2027-01-08', until: '2027-01-16' },
  { name: 'Republic Day Sale', from: '2027-01-17', until: '2027-01-27' },
  { name: 'Vasant Panchami Sale', from: '2027-01-28', until: '2027-02-12' },
  { name: 'Maha Shivratri Sale', from: '2027-02-13', until: '2027-03-07' },
  { name: 'Holi Sale', from: '2027-03-08', until: '2027-03-23' },
  { name: 'Navratri & Ugadi Sale', from: '2027-03-24', until: '2027-04-16' },
  { name: 'Akshaya Tritiya Sale', from: '2027-04-17', until: '2027-05-10' },
];

/**
 * Off by default. The sales run back to back at the same prices, so "ends on
 * 7 January" would imply a price rise that never comes. Turn it on only for a
 * sale whose prices really do go up when it ends.
 */
export const SHOW_SALE_END_DATE = false;

/** Today's date in India as YYYY-MM-DD, whatever timezone the server runs in. */
export const istDate = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export function currentSale(now: Date = new Date(), sales: readonly Sale[] = SALES): Sale | null {
  const today = istDate(now);
  return sales.find((s) => s.from <= today && today <= s.until) ?? null;
}

/** "7 January 2027" */
export const longDate = (ymd: string): string =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Days from today (IST) until the calendar's last sale ends; negative once it has run out. */
export function calendarDaysLeft(now: Date = new Date(), sales: readonly Sale[] = SALES): number {
  const last = sales.reduce((m, s) => (s.until > m ? s.until : m), '0000-00-00');
  return Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${istDate(now)}T00:00:00Z`)) / 86_400_000);
}
