import { describe, it, expect } from 'vitest';
import { normalizeIban, isValidIban, parseIban, isValidSiren } from '../../src/lib/iban.js';

describe('IBAN', () => {
  it('normalizes: removes spaces, uppercases', () => {
    expect(normalizeIban(' gb82 west 1234 5698 7654 32 ')).toBe('GB82WEST12345698765432');
  });

  it('validates known-good IBANs', () => {
    expect(isValidIban('GB82WEST12345698765432')).toBe(true);
    expect(isValidIban('DE89370400440532013000')).toBe(true);
    expect(isValidIban('FR1420041010050500013M02606')).toBe(true);
  });

  it('rejects bad checksum or format', () => {
    expect(isValidIban('GB82WEST12345698765433')).toBe(false);
    expect(isValidIban('gb82west12345698765432')).toBe(false); // must be normalized
    expect(isValidIban('GB82WEST1234')).toBe(false); // too short
    expect(isValidIban('G182WEST12345698765432')).toBe(false);
    expect(isValidIban('GB82WEST1234569876543!')).toBe(false);
    expect(isValidIban(123 as unknown as string)).toBe(false);
  });

  it('parseIban normalizes then validates', () => {
    expect(parseIban('gb82 west 1234 5698 7654 32')).toBe('GB82WEST12345698765432');
    expect(parseIban('gb82 west 1234 5698 7654 33')).toBeNull();
    expect(parseIban(42)).toBeNull();
  });
});

describe('SIREN', () => {
  it('accepts Luhn-valid 9-digit numbers', () => {
    expect(isValidSiren('732829320')).toBe(true);
    expect(isValidSiren('552100554')).toBe(true);
    expect(isValidSiren('000000000')).toBe(true);
  });
  it('rejects invalid', () => {
    expect(isValidSiren('732829321')).toBe(false);
    expect(isValidSiren('73282932')).toBe(false);
    expect(isValidSiren('7328293200')).toBe(false);
    expect(isValidSiren('73282932a')).toBe(false);
    expect(isValidSiren(null)).toBe(false);
  });
});
