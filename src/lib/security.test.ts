import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, newTotpSecret, otpauthUri, totpAt, verifyTotp } from './totp';
import { POLICY, decide } from './bruteForce';

// RFC 6238 Appendix B: SHA-1 secret is the ASCII "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('matches the RFC 6238 test vectors (8 digits)', () => {
    expect(totpAt(RFC_SECRET, 59, 8)).toBe('94287082');
    expect(totpAt(RFC_SECRET, 1111111109, 8)).toBe('07081804');
    expect(totpAt(RFC_SECRET, 1111111111, 8)).toBe('14050471');
    expect(totpAt(RFC_SECRET, 1234567890, 8)).toBe('89005924');
    expect(totpAt(RFC_SECRET, 2000000000, 8)).toBe('69279037');
  });

  it('accepts the current code and one step either side, and nothing older', () => {
    const now = new Date(1_800_000_000_000);
    const t = now.getTime() / 1000;
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, t), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, t - 30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, t + 30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, t - 90), now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, '12345', now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, 'abcdef', now)).toBe(false);
  });

  it('round-trips base32 and makes 160-bit secrets', () => {
    const s = newTotpSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(s)).toHaveLength(20);
    expect(base32Encode(base32Decode(s))).toBe(s);
    expect(otpauthUri(s, 'admin')).toContain(`secret=${s}`);
  });
});

describe('brute-force limits', () => {
  const admin = POLICY.admin_login;
  it('lets the first attempts through', () => {
    expect(decide({ ip: 0, global: 0 }, admin)).toEqual({ allowed: true });
    expect(decide({ ip: 4, global: 49 }, admin)).toEqual({ allowed: true });
  });
  it('locks one address after five failures in fifteen minutes', () => {
    expect(decide({ ip: 5, global: 5 }, admin)).toEqual({ allowed: false, reason: 'ip', retryInMin: 15 });
  });
  it('locks everyone when failures pile up from many addresses', () => {
    expect(decide({ ip: 0, global: 50 }, admin)).toEqual({ allowed: false, reason: 'global', retryInMin: 60 });
  });
});

import { contactMatches } from './contactMatch';

describe('report access contact check', () => {
  const phone = '+91 98765 43210', mail = 'Asha.Verma@Gmail.com';
  it('accepts the whole phone number in any format, or the whole email', () => {
    expect(contactMatches('9876543210', phone, mail)).toBe(true);
    expect(contactMatches('+91-98765-43210', phone, mail)).toBe(true);
    expect(contactMatches('09876543210', phone, mail)).toBe(true);
    expect(contactMatches(' asha.verma@gmail.com ', phone, mail)).toBe(true);
  });
  it('rejects fragments that used to be enough', () => {
    expect(contactMatches('com', phone, mail)).toBe(false);
    expect(contactMatches('gmail.com', phone, mail)).toBe(false);
    expect(contactMatches('@gmail.com', phone, mail)).toBe(false);
    expect(contactMatches('210', phone, mail)).toBe(false);
    expect(contactMatches('43210', phone, mail)).toBe(false);
    expect(contactMatches('9876543211', phone, mail)).toBe(false);
  });
  it('does not match against a missing phone or email', () => {
    expect(contactMatches('9876543210', null, mail)).toBe(false);
    expect(contactMatches('a@b.in', phone, null)).toBe(false);
  });
});
