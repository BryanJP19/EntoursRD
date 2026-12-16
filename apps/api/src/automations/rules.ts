import { AUTOMATIONS, formatMoney, type AutomationKey } from '@entours/shared';
import { prisma } from '../db';
import { config } from '../config';
import { send } from '../integrations/messaging';
import { notifyRole } from '../lib/notify';
import { customerStats, suggestSegment } from '../modules/admin/customers';

/**
 * Reglas de automatización. Cada una es idempotente: se puede ejecutar muchas veces y
 * solo actúa una vez por caso (dedupeKey en mensajes, AutomationMark en el resto).
 * Las fechas de salida son fechas sin hora; "hoy" se calcula en hora de República Dominicana (UTC−4).
 */
export interface RuleResult { processed: number; actions: number; notes?: string }
type Params = Record<string, number>;
export type Rule = (params: Params, now: Date) => Promise<RuleResult>;

const DAY = 86_400_000;
/** Fecha de hoy en RD como Date UTC a medianoche (igual que se guardan las salidas). */
export function rdToday(now: Date) {
  const rd = new Date(now.getTime() - 4 * 3_600_000);
  return new Date(Date.UTC(rd.getUTCFullYear(), rd.getUTCMonth(), rd.getUTCDate()));
}
const dmy = (d: Date) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d);
const ACTIVE = ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'] as const;

/** Marca una acción no-mensaje como hecha; devuelve false si ya estaba hecha. */
async function mark(key: string, ruleKey: string) {
  try {
    await prisma.automationMark.create({ data: { key, ruleKey } });
    return true;
  } catch {
    return false;
  }
}

const trip_reminder: Rule = async (_p, now) => {
  const tomorrow = new Date(rdToday(now).getTime() + DAY);
  const bookings = await prisma.booking.findMany({
    where: { status: { in: [...ACTIVE] }, tourDate: { startDate: tomorrow, status: { not: 'CANCELLED' } } },
    select: { id: true, code: true, customerId: true, customer: { select: { firstName: true, phone: true } }, tourDate: { select: { departureTime: true, tour: { select: { name: true, meetingPoint: true, departureTime: true } } } } },
  });
  let actions = 0;
  for (const b of bookings) {
    const r = await send({
      channel: 'WHATSAPP', to: b.customer.phone, templateKey: 'trip_reminder', ruleKey: 'trip_reminder',
      customerId: b.customerId, bookingId: b.id, dedupeKey: `trip_reminder:${b.id}`,
      variables: { name: b.customer.firstName, code: b.code, tour: b.tourDate.tour.name, meetingPoint: b.tourDate.tour.meetingPoint, time: b.tourDate.departureTime ?? b.tourDate.tour.departureTime ?? 'la hora indicada' },
    });
    if (r.status !== 'duplicate') actions++;
  }
  return { processed: bookings.length, actions };
};

const payment_reminder: Rule = async (p, now) => {
  const today = rdToday(now);
  const until = new Date(today.getTime() + p.daysBefore * DAY);
  const bucket = Math.floor(today.getTime() / DAY / p.everyDays);
  const rows = await prisma.booking.findMany({
    where: { status: { in: ['PENDING', 'CONFIRMED', 'PARTIALLY_PAID'] }, tourDate: { startDate: { gte: today, lte: until }, status: { not: 'CANCELLED' } } },
    select: { id: true, code: true, total: true, amountPaid: true, customerId: true, customer: { select: { firstName: true, phone: true } } },
  });
  let actions = 0;
  const due = rows.filter((b) => Number(b.total) > Number(b.amountPaid));
  for (const b of due) {
    const r = await send({
      channel: 'WHATSAPP', to: b.customer.phone, templateKey: 'payment_reminder', ruleKey: 'payment_reminder',
      customerId: b.customerId, bookingId: b.id, dedupeKey: `payment_reminder:${b.id}:${bucket}`,
      variables: { name: b.customer.firstName, code: b.code, balance: formatMoney(Number(b.total) - Number(b.amountPaid)) },
    });
    if (r.status !== 'duplicate') actions++;
  }
  return { processed: due.length, actions };
};

const pending_booking_followup: Rule = async (p, now) => {
  const rows = await prisma.booking.findMany({
    where: { status: 'PENDING', amountPaid: 0, createdAt: { lt: new Date(now.getTime() - p.hours * 3_600_000) }, tourDate: { startDate: { gte: rdToday(now) } } },
    select: { id: true, code: true, customerId: true, customer: { select: { firstName: true, lastName: true, phone: true } }, tourDate: { select: { startDate: true, tour: { select: { name: true } } } } },
  });
  let actions = 0;
  for (const b of rows) {
    if (!(await mark(`pending_booking_followup:${b.id}`, 'pending_booking_followup'))) continue;
    await prisma.task.create({
      data: {
        title: `Contactar a ${b.customer.firstName} ${b.customer.lastName}: reserva ${b.code} sin pago`,
        description: `${b.tourDate.tour.name}, ${dmy(b.tourDate.startDate)}. Tel. ${b.customer.phone}. Creado automáticamente.`,
        dueAt: now,
        customerId: b.customerId,
      },
    });
    await notifyRole('SALES', { type: 'automation.pending_booking', title: 'Reserva sin pago', body: `${b.code} lleva más de ${p.hours} h sin pago. Se creó un seguimiento.`, link: `/admin/reservas?id=${b.id}` });
    actions++;
  }
  return { processed: rows.length, actions };
};

const lead_followup: Rule = async (p, now) => {
  const leads = await prisma.lead.findMany({ where: { status: 'NEW', createdAt: { lt: new Date(now.getTime() - p.hours * 3_600_000) } }, select: { id: true, name: true, createdAt: true } });
  let actions = 0;
  for (const l of leads) {
    if (!(await mark(`lead_followup:${l.id}`, 'lead_followup'))) continue;
    await notifyRole('SALES', { type: 'automation.lead_waiting', title: 'Prospecto sin contactar', body: `${l.name} escribió hace más de ${p.hours} h y nadie le ha respondido.`, link: '/admin/crm?tab=leads' });
    actions++;
  }
  return { processed: leads.length, actions };
};

const waitlist_seats: Rule = async (_p, now) => {
  const dates = await prisma.tourDate.findMany({
    where: { status: 'OPEN', startDate: { gt: rdToday(now) }, waitlist: { some: { status: 'WAITING' } } },
    select: { id: true, capacity: true, seatsBooked: true, startDate: true, tour: { select: { name: true, slug: true } }, waitlist: { where: { status: 'WAITING' }, orderBy: { createdAt: 'asc' } } },
  });
  let processed = 0;
  let actions = 0;
  for (const d of dates) {
    let free = d.capacity - d.seatsBooked;
    for (const w of d.waitlist) {
      processed++;
      if (free <= 0) break;
      if (w.participants > free) continue; // un grupo que no cabe no bloquea a los que sí
      // Se reserva el aviso, no el cupo: el primero que reserve se lo queda.
      free -= w.participants;
      await send({
        channel: 'WHATSAPP', to: w.phone, templateKey: 'waitlist_available', ruleKey: 'waitlist_seats', dedupeKey: `waitlist_seats:${w.id}`,
        variables: { name: w.fullName.split(' ')[0], tour: d.tour.name, date: dmy(d.startDate), link: `${config.PUBLIC_SITE_URL.replace(/\/$/, '')}/tours/${d.tour.slug}` },
      });
      await prisma.waitlistEntry.update({ where: { id: w.id }, data: { status: 'NOTIFIED' } });
      await notifyRole('SALES', { type: 'automation.waitlist', title: 'Cupo para lista de espera', body: `${w.fullName} (${w.participants}) puede reservar ${d.tour.name} del ${dmy(d.startDate)}. Tel. ${w.phone}.`, link: '/admin/operacion' });
      actions++;
    }
  }
  return { processed, actions };
};

const segment_refresh: Rule = async () => {
  let processed = 0;
  let actions = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await prisma.customer.findMany({ where: { isDemo: false }, select: { id: true, segment: true }, orderBy: { id: 'asc' }, take: 500, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
    if (!page.length) break;
    const stats = await customerStats(page.map((c) => c.id));
    for (const c of page) {
      processed++;
      const s = suggestSegment(stats.get(c.id), c.segment);
      if (s) {
        await prisma.customer.update({ where: { id: c.id }, data: { segment: s.segment } });
        await prisma.auditLog.create({ data: { action: 'segment.auto', entity: 'Customer', entityId: c.id, before: { segment: c.segment }, after: { segment: s.segment, reason: s.reason } } });
        actions++;
      }
    }
    cursor = page[page.length - 1]!.id;
  }
  return { processed, actions };
};

export const RULES: Record<AutomationKey, Rule> = { trip_reminder, payment_reminder, pending_booking_followup, lead_followup, waitlist_seats, segment_refresh };

/** Parámetros efectivos: los guardados, acotados a los límites, o los de fábrica. */
export function effectiveParams(key: AutomationKey, stored: unknown): Params {
  const defs = AUTOMATIONS[key].params as Record<string, { default: number; min: number; max: number }>;
  const saved = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(defs).map(([k, d]) => {
      const v = Number(saved[k]);
      return [k, Number.isFinite(v) ? Math.min(d.max, Math.max(d.min, Math.round(v))) : d.default];
    }),
  );
}
