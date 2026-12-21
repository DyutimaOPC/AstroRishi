const digits = (s: string) => s.replace(/\D/g, '');
const email = (s: string) => s.trim().toLowerCase();

/**
 * The whole email, or the whole 10-digit mobile number (with or without +91).
 * A fragment is never enough: "com" or the last three digits must not open
 * someone else's report.
 */
export function contactMatches(given: string, phone?: string | null, mail?: string | null): boolean {
  if (given.includes('@')) return !!mail && email(given) === email(mail);
  const g = digits(given).slice(-10);
  return g.length === 10 && !!phone && digits(phone).slice(-10) === g;
}
