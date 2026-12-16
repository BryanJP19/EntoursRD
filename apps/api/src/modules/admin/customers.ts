import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { CUSTOMER_SEGMENTS, consentChangeSchema, customerAdminSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { notFound } from '../../lib/errors';
import { referralCode } from '../../lib/codes';
import { listQuery } from './crud';
import { isoDay } from './metrics';

/**
 * Clientes (CRM). El historial de compras sale de las reservas reales:
 * - "vendido" = total de reservas no canceladas (ingreso bruto);
 * - "cobrado" = suma de pagos completados (amountPaid);
 * - "pendiente" = la diferencia. Una reserva pendiente no es dinero recibido.
 */
export const customersRouter = Router();
const read = requirePermission('customers.read');
const write = requirePermission('customers.write');

interface Stats { customerId: string; bookings: number; gross: number; collected: number; trips: number; lastTrip: Date | null; nextTrip: Date | null }

/** Totales por cliente en una sola consulta (evita N+1 en la tabla). */
export async function customerStats(ids: string[]): Promise<Map<string, Stats>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<{ customer_id: string; bookings: bigint; gross: Prisma.Decimal | null; collected: Prisma.Decimal | null; trips: bigint; last_trip: Date | null; next_trip: Date | null }[]>`
    SELECT b."customerId" AS customer_id,
           COUNT(*) FILTER (WHERE b.status <> 'CANCELLED') AS bookings,
           SUM(b.total) FILTER (WHERE b.status <> 'CANCELLED') AS gross,
           SUM(b."amountPaid") AS collected,
           COUNT(*) FILTER (WHERE b.status <> 'CANCELLED' AND d."startDate" < CURRENT_DATE) AS trips,
           MAX(d."startDate") FILTER (WHERE b.status <> 'CANCELLED' AND d."startDate" < CURRENT_DATE) AS last_trip,
           MIN(d."startDate") FILTER (WHERE b.status <> 'CANCELLED' AND d."startDate" >= CURRENT_DATE) AS next_trip
      FROM bookings b JOIN tour_dates d ON d.id = b."tourDateId"
     WHERE b."customerId" IN (${Prisma.join(ids)})
     GROUP BY b."customerId"`;
  return new Map(
    rows.map((r) => [
      r.customer_id,
      { customerId: r.customer_id, bookings: Number(r.bookings), gross: Number(r.gross ?? 0), collected: Number(r.collected ?? 0), trips: Number(r.trips), lastTrip: r.last_trip, nextTrip: r.next_trip },
    ]),
  );
}

/**
 * Segmento sugerido a partir del historial (el equipo decide si lo aplica):
 * 3 o más viajes → frecuente; más de 12 meses sin viajar y sin viaje próximo → inactivo.
 * VIP y Potencial son decisiones comerciales y no se sugieren solas.
 */
export function suggestSegment(s: Pick<Stats, 'trips' | 'lastTrip' | 'nextTrip'> | undefined, current: string): { segment: keyof typeof CUSTOMER_SEGMENTS; reason: string } | null {
  if (!s) return null;
  const yearAgo = Date.now() - 365 * 86_400_000;
  if (s.lastTrip && s.lastTrip.getTime() < yearAgo && !s.nextTrip && current !== 'INACTIVE') return { segment: 'INACTIVE', reason: 'Más de 12 meses sin viajar y sin reservas próximas.' };
  if (s.trips >= 3 && (current === 'NEW' || current === 'INACTIVE' || current === 'POTENTIAL')) return { segment: 'FREQUENT', reason: `${s.trips} viajes realizados.` };
  return null;
}

const listFilters = listQuery.extend({
  segment: z.enum(Object.keys(CUSTOMER_SEGMENTS) as [string, ...string[]]).optional(),
  consent: z.enum(['yes', 'no']).optional(),
  demo: z.enum(['true', 'false']).optional(),
});

customersRouter.get('/', read, async (req, res) => {
  const q = listFilters.parse(req.query);
  const ci = { contains: q.q ?? '', mode: 'insensitive' as const };
  const where: Prisma.CustomerWhereInput = {
    ...(q.segment ? { segment: q.segment as never } : {}),
    ...(q.consent === 'yes' ? { marketingConsent: true, unsubscribedAt: null } : q.consent === 'no' ? { OR: [{ marketingConsent: false }, { unsubscribedAt: { not: null } }] } : {}),
    ...(q.demo ? { isDemo: q.demo === 'true' } : {}),
    ...(q.q ? { AND: [{ OR: [{ firstName: ci }, { lastName: ci }, { email: ci }, { phone: ci }, { documentId: ci }] }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, segment: true, marketingConsent: true, unsubscribedAt: true, isDemo: true, createdAt: true, userId: true },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  const stats = await customerStats(items.map((c) => c.id));
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items.map((c) => ({ ...c, stats: stats.get(c.id) ?? null }))) });
});

customersRouter.get('/:id', read, async (req, res) => {
  const id = String(req.params.id);
  const canCrm = req.user!.permissions.has('crm.read');
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      referredBy: { select: { id: true, firstName: true, lastName: true } },
      _count: { select: { referrals: true } },
      bookings: {
        select: { id: true, code: true, status: true, total: true, amountPaid: true, adults: true, children: true, createdAt: true, coupon: { select: { code: true } }, tourDate: { select: { startDate: true, tour: { select: { id: true, name: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      },
      ...(canCrm
        ? {
            interactions: { include: { user: { select: { firstName: true, lastName: true } } }, orderBy: { occurredAt: 'desc' as const }, take: 100 },
            tasks: { include: { assignee: { select: { id: true, firstName: true, lastName: true } } }, orderBy: [{ status: 'asc' as const }, { dueAt: 'asc' as const }], take: 100 },
            opportunities: { select: { id: true, title: true, stage: true, value: true, updatedAt: true }, orderBy: { updatedAt: 'desc' as const } },
          }
        : {}),
    },
  });
  if (!customer) throw notFound('Cliente no encontrado.');
  const [stats, loyalty] = await Promise.all([customerStats([id]), prisma.loyaltyTransaction.aggregate({ where: { customerId: id }, _sum: { points: true } })]);
  const s = stats.get(id);
  res.json(
    serialize({
      customer,
      stats: s ?? { bookings: 0, gross: 0, collected: 0, trips: 0, lastTrip: null, nextTrip: null },
      loyaltyPoints: loyalty._sum.points ?? 0,
      suggestion: suggestSegment(s, customer.segment),
    }),
  );
});

/** `preferences` es JSON para crecer (categorías favoritas, dieta…); el panel edita por ahora el texto libre. */
const toData = (i: z.infer<typeof customerAdminSchema>) => ({
  ...i,
  birthDate: i.birthDate ? isoDay(i.birthDate) : null,
  preferences: i.preferences ? { text: i.preferences } : Prisma.DbNull,
});

/** Alta manual (cliente que llega por WhatsApp o en persona). Sin consentimiento de marketing por defecto. */
customersRouter.post('/', write, async (req, res) => {
  const input = customerAdminSchema.parse(req.body);
  const item = await prisma.customer.create({
    data: { ...toData(input), referralCode: referralCode() },
  });
  await audit(req, { action: 'create', entity: 'Customer', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

customersRouter.put('/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.customer.findUnique({ where: { id } });
  if (!before) throw notFound('Cliente no encontrado.');
  const input = customerAdminSchema.parse(req.body);
  const item = await prisma.customer.update({ where: { id }, data: toData(input) });
  await audit(req, { action: 'update', entity: 'Customer', entityId: id, before, after: input });
  res.json({ item: serialize(item) });
});

/** Consentimiento de marketing: alta con evidencia, baja inmediata. Todo queda en la bitácora. */
customersRouter.patch('/:id/consent', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.customer.findUnique({ where: { id }, select: { marketingConsent: true, consentAt: true, consentSource: true, unsubscribedAt: true } });
  if (!before) throw notFound('Cliente no encontrado.');
  const input = consentChangeSchema.parse(req.body);
  const data = input.marketingConsent
    ? { marketingConsent: true, consentAt: new Date(), consentSource: `Registrado por el equipo: ${input.source}`, unsubscribedAt: null }
    : { marketingConsent: false, unsubscribedAt: new Date() };
  const item = await prisma.customer.update({ where: { id }, data, select: { id: true, marketingConsent: true, consentAt: true, consentSource: true, unsubscribedAt: true } });
  await audit(req, { action: input.marketingConsent ? 'consent.grant' : 'consent.revoke', entity: 'Customer', entityId: id, before, after: item });
  res.json({ item: serialize(item) });
});
