import { randomBytes, createHash } from 'node:crypto';

// Sin caracteres ambiguos (0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i]! % ALPHABET.length];
  return out;
}

/** Código único y legible de reserva, p. ej. ENT-7KQ2MX. */
export const bookingCode = () => `ENT-${randomCode(6)}`;
export const referralCode = () => `REF-${randomCode(6)}`;

export const randomToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
