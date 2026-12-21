import { describe, expect, it } from 'vitest';
import { SALES, calendarDaysLeft, currentSale, istDate, longDate } from './sales';

// 18:30 UTC is midnight in India, so these pin the IST day boundary.
const at = (iso: string) => new Date(iso);

describe('sale calendar', () => {
  it('uses the date in India, not the server clock', () => {
    expect(istDate(at('2027-01-07T18:29:00Z'))).toBe('2027-01-07');
    expect(istDate(at('2027-01-07T18:30:00Z'))).toBe('2027-01-08');
  });

  it('switches sale at midnight IST', () => {
    expect(currentSale(at('2027-01-07T18:29:00Z'))?.name).toBe('New Year 2027 Sale');
    expect(currentSale(at('2027-01-07T18:30:00Z'))?.name).toBe('Makar Sankranti Sale');
    expect(currentSale(at('2026-12-21T16:00:00Z'))?.name).toBe('New Year 2027 Sale');
    expect(currentSale(at('2027-03-22T06:00:00Z'))?.name).toBe('Holi Sale');
  });

  it('has no gaps or overlaps from the first sale to the last', () => {
    for (let i = 1; i < SALES.length; i++) {
      const prevEnd = Date.parse(`${SALES[i - 1].until}T00:00:00Z`);
      const start = Date.parse(`${SALES[i].from}T00:00:00Z`);
      expect(start - prevEnd).toBe(86_400_000);
    }
    for (const s of SALES) expect(s.from <= s.until).toBe(true);
  });

  it('returns no sale once the calendar runs out, and counts down to that day', () => {
    expect(currentSale(at('2027-05-11T06:00:00Z'))).toBeNull();
    expect(calendarDaysLeft(at('2027-04-26T06:00:00Z'))).toBe(14);
    expect(calendarDaysLeft(at('2027-05-12T06:00:00Z'))).toBe(-2);
  });

  it('formats dates for display', () => {
    expect(longDate('2027-01-07')).toBe('7 January 2027');
  });
});
