import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, generateTotpSecret, hotp, otpauthUrl, totpStep, verifyTotp } from './totp';

// RFC 6238 appendix B (SHA1): secret "12345678901234567890"; 8-digit values, last 6 digits here.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const RFC_SECRET_B32 = base32Encode(RFC_SECRET);
const VECTORS: [number, string][] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('totp', () => {
  it('matches the RFC 6238 SHA1 vectors (8 digits)', () => {
    for (const [t, expected] of VECTORS) expect(hotp(RFC_SECRET, totpStep(t * 1000), 8)).toBe(expected);
  });

  it('base32 round-trips and matches the RFC 4648 example', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb-oi==').toString()).toBe('foobar');
    expect(() => base32Decode('MZ1')).toThrow();
    const s = generateTotpSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(s)).toHaveLength(20);
  });

  it('accepts the current step and one step of drift, and returns the matched step', () => {
    const now = 1111111111 * 1000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET_B32, '050471', now)).toBe(step);
    expect(verifyTotp(RFC_SECRET_B32, hotp(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET_B32, hotp(RFC_SECRET, step + 1), now)).toBe(step + 1);
  });

  it('rejects old steps, wrong codes and malformed input', () => {
    const now = 1111111111 * 1000;
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET_B32, hotp(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, '000000', now)).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, '12345', now)).toBeNull();
    expect(verifyTotp(RFC_SECRET_B32, 'abcdef', now)).toBeNull();
  });

  it('builds an otpauth URL authenticator apps read', () => {
    const url = otpauthUrl('Precisari', 'admin@precisari.dev', 'JBSWY3DPEHPK3PXP');
    expect(url).toBe(
      'otpauth://totp/Precisari%3Aadmin%40precisari.dev?secret=JBSWY3DPEHPK3PXP&issuer=Precisari&algorithm=SHA1&digits=6&period=30',
    );
  });
});
