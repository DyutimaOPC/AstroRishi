import type { compute } from './index';

/** One-line character of each digit, as the free check and its emails describe it. */
export const TONE: Record<number, string> = {
  1: 'independent and self-starting', 2: 'attuned to other people and slow to force things',
  3: 'expressive and quick to connect', 4: 'methodical and happier with a system',
  5: 'restless, sociable and quick to start', 6: 'responsible, and pulled towards home',
  7: 'reflective, private and needing depth', 8: 'structural, patient and built for the long haul',
  9: 'driven, direct and impatient with delay',
};

/** The single most useful thing the Lo Shu grid says, in one or two sentences. */
export function gridInsight(c: ReturnType<typeof compute>): string {
  const rep = c.grid.repeated[0];
  const miss = c.grid.missing[0];
  const complete = c.grid.completePlanes[0];
  if (rep) {
    const meaning = c.grid.cells.find((x) => x.number === rep)?.meaning.toLowerCase();
    return `Your birth date puts a ${rep} in your grid more than once. That doubles ${meaning} in you — usually a strength, and occasionally the thing you overdo when you are under pressure.`;
  }
  if (complete) return `Your ${complete.label.toLowerCase()} is complete — all of ${complete.numbers.join(', ')} present. That is the steadying line in your grid.`;
  if (miss) {
    const meaning = c.grid.cells.find((x) => x.number === miss)?.meaning.toLowerCase();
    return `The ${miss} is absent from your grid, which points at ${meaning}. It is the most useful gap to work on first.`;
  }
  return 'Your grid is unusually even, with no number dominating. That tends to read as steadiness rather than intensity.';
}

/** The id in /check/:id — the visitor's name and birth date, base64url. */
export const freeCheckToken = (fullName: string, dob: string): string =>
  Buffer.from(`${fullName}|${dob}`).toString('base64url');
