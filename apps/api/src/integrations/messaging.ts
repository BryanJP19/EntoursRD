/**
 * Canales de mensajería externa (correo y WhatsApp Business).
 *
 * Estado actual: NO CONECTADOS. `send` no envía nada: guarda el mensaje ya redactado en
 * `message_logs` con estado NOT_CONFIGURED para que el equipo pueda enviarlo a mano y marcarlo.
 * Nunca se registra un envío como exitoso si no ocurrió.
 *
 * Reglas:
 * - Los mensajes de marketing exigen consentimiento vigente (`marketingConsent` y sin baja).
 * - Los transaccionales (reserva, pagos, recordatorio del viaje, contraseña) no lo exigen.
 * - `dedupeKey` garantiza que una automatización no repite el mismo mensaje.
 */
import { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../db';
import { logger } from '../lib/logger';

export interface OutboundMessage {
  channel: 'EMAIL' | 'WHATSAPP';
  to: string;
  templateKey: string;
  variables: Record<string, string | number>;
  /** true para mensajes de marketing: exige consentimiento previo. */
  marketing?: boolean;
  /** No guardar el texto (contiene enlaces secretos). */
  sensitive?: boolean;
  dedupeKey?: string;
  customerId?: string | null;
  bookingId?: string | null;
  ruleKey?: string;
}

export type SendResult = { status: 'sent' } | { status: 'not_configured'; logId?: string } | { status: 'skipped'; reason: string } | { status: 'duplicate' };

/** Siempre false hasta implementar el proveedor real (SMTP_URL / WHATSAPP_TOKEN en .env). */
export function channelConfigured(_channel: OutboundMessage['channel']): boolean {
  return false;
}

/** Sustituye {{variable}} en la plantilla. Las variables que falten quedan visibles para detectarlas. */
export function render(text: string, vars: Record<string, string | number>) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (vars[k] !== undefined ? String(vars[k]) : m));
}

export async function send(msg: OutboundMessage, consent?: { marketingConsent: boolean; unsubscribedAt: Date | null }, db: Tx | typeof prisma = prisma): Promise<SendResult> {
  if (msg.dedupeKey && (await db.messageLog.findUnique({ where: { dedupeKey: msg.dedupeKey }, select: { id: true } }))) return { status: 'duplicate' };
  const template = await db.messageTemplate.findUnique({ where: { key: msg.templateKey } });
  const base = { channel: msg.channel, templateKey: msg.templateKey, to: msg.to, marketing: !!msg.marketing, dedupeKey: msg.dedupeKey ?? null, customerId: msg.customerId ?? null, bookingId: msg.bookingId ?? null, ruleKey: msg.ruleKey ?? null };

  let skip: string | null = null;
  if (msg.marketing && (!consent?.marketingConsent || consent.unsubscribedAt)) skip = 'Sin consentimiento de marketing';
  else if (!msg.to.trim()) skip = 'Sin dato de contacto';
  else if (!template || !template.isActive) skip = 'Plantilla inactiva o inexistente';

  const body = template && !msg.sensitive ? [template.subject ? render(template.subject, msg.variables) : null, render(template.body, msg.variables)].filter(Boolean).join('\n\n') : null;
  try {
    if (skip) {
      await db.messageLog.create({ data: { ...base, body, status: 'SKIPPED', reason: skip } });
      return { status: 'skipped', reason: skip };
    }
    if (!channelConfigured(msg.channel)) {
      logger.info({ channel: msg.channel, template: msg.templateKey }, 'Mensaje no enviado: canal no conectado');
      const log = await db.messageLog.create({ data: { ...base, body, status: 'NOT_CONFIGURED', reason: 'Canal no conectado' } });
      return { status: 'not_configured', logId: log.id };
    }
  } catch (e) {
    // Otra ejecución registró el mismo mensaje a la vez: no se duplica.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { status: 'duplicate' };
    throw e;
  }
  // Aquí irá el envío real cuando se conecte un proveedor.
  return { status: 'not_configured' };
}
