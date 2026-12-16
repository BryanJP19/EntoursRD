/**
 * Canales de mensajería externa (correo y WhatsApp Business).
 *
 * Estado actual: NO CONECTADOS. `send` no envía nada; deja constancia en el log
 * para que el equipo vea qué se habría enviado. No se simula un envío exitoso.
 * Reglas: solo mensajes transaccionales (confirmación de reserva, recuperación de
 * contraseña) o a clientes con consentimiento (`marketingConsent`) y sin baja.
 */
import { logger } from '../lib/logger';

export interface OutboundMessage {
  channel: 'EMAIL' | 'WHATSAPP';
  to: string;
  templateKey: string;
  variables: Record<string, string | number>;
  /** true para mensajes de marketing: exige consentimiento previo. */
  marketing?: boolean;
}

export type SendResult = { status: 'sent' } | { status: 'not_configured' } | { status: 'skipped'; reason: string };

/** Siempre false hasta implementar el proveedor real (SMTP_URL / WHATSAPP_TOKEN en .env). */
export function channelConfigured(_channel: OutboundMessage['channel']): boolean {
  return false;
}

export async function send(msg: OutboundMessage, consent?: { marketingConsent: boolean; unsubscribedAt: Date | null }): Promise<SendResult> {
  if (msg.marketing && (!consent?.marketingConsent || consent.unsubscribedAt)) {
    return { status: 'skipped', reason: 'Sin consentimiento de marketing' };
  }
  if (!channelConfigured(msg.channel)) {
    logger.info({ channel: msg.channel, template: msg.templateKey }, 'Mensaje no enviado: canal no conectado');
  }
  return { status: 'not_configured' };
}
