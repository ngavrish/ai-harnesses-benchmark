/** IBAN (ISO 13616 mod 97) and SIREN (Luhn) validation. */

const IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/** Remove all whitespace and uppercase. */
export function normalizeIban(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase();
}

/** True iff `s` is an already-normalized IBAN matching the format with mod 97 = 1. */
export function isValidIban(s: string): boolean {
  if (typeof s !== 'string' || !IBAN_RE.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const digits = code >= 65 ? String(code - 55) : ch;
    for (const d of digits) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

/** Normalize input then validate; returns the normalized IBAN or null if invalid / not a string. */
export function parseIban(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const n = normalizeIban(input);
  return isValidIban(n) ? n : null;
}

/** SIREN: exactly 9 digits with a valid Luhn checksum. */
export function isValidSiren(s: unknown): boolean {
  if (typeof s !== 'string' || !/^\d{9}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = s.charCodeAt(8 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}
