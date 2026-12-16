import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config';

/**
 * Enlaces de baja de comunicaciones de marketing.
 * El token es un HMAC del id del cliente: no caduca, no se puede adivinar y no
 * necesita guardarse. Si se cambia JWT_ACCESS_SECRET, los enlaces viejos dejan de servir
 * (el cliente igual puede pedir la baja por WhatsApp o desde su cuenta).
 */
const sign = (customerId: string) => createHmac('sha256', config.JWT_ACCESS_SECRET).update(`unsubscribe:${customerId}`).digest('base64url').slice(0, 32);

export const unsubscribeToken = (customerId: string) => `${customerId}.${sign(customerId)}`;

export function verifyUnsubscribeToken(token: string): string | null {
  const [id, sig] = token.split('.');
  if (!id || !sig || id.length > 40) return null;
  const expected = Buffer.from(sign(id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

export const unsubscribeUrl = (customerId: string) => `${config.PUBLIC_SITE_URL.replace(/\/$/, '')}/baja?t=${encodeURIComponent(unsubscribeToken(customerId))}`;
