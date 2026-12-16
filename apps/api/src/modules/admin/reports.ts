import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { BOOKING_SOURCES, BOOKING_TYPES, CUSTOMER_SEGMENTS, PAYMENT_METHODS, periodSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { sendCsv } from '../../lib/csv';
import { audit } from '../../lib/audit';
import { periodRange } from './finance';
import { departureMetrics } from './metrics';

/**
 * Reportes con las mismas reglas del panel:
 * - Ventas brutas = reservas no canceladas creadas en el periodo. No es dinero recibido.
 * - Cobros = pagos COMPLETED con fecha de recepción en el periodo (los reembolsos se muestran aparte).
 * - Rentabilidad por salida: beneficio estimado (esperado − costos planificados) y resultado real
 *   (cobrado − gastos ligados a la salida). Solo con permiso de finanzas.
 * Todos aceptan ?format=csv. Cada exportación queda en la bitácora.
 */
export const reportsRouter = Router();
const view = requirePermission('reports.view');
const finance = requirePermission('finance.read');
const n = (d: Prisma.Decimal | bigint | number | null | undefined) => Number(d ?? 0);
const csvWanted = (req: Request) => req.query.format === 'csv';

interface Table { columns: { key: string; label: string; money?: boolean; percent?: boolean }[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> }

/** Responde JSON o CSV con la misma tabla. */
async function respond(req: Request, res: Response, name: string, range: { from: Date; to: Date }, t: Table & Record<string, unknown>) {
  if (!csvWanted(req)) {
    res.json(serialize({ period: { from: range.from.toISOString().slice(0, 10), to: range.to.toISOString().slice(0, 10) }, ...t }));
    return;
  }
  await audit(req, { action: 'report.export', entity: 'Report', entityId: name, after: { from: range.from, to: range.to, rows: t.rows.length } });
  const rows = t.rows.map((r) => t.columns.map((c) => (c.percent && typeof r[c.key] === 'number' ? Math.round((r[c.key] as number) * 1000) / 10 : r[c.key])));
  if (t.totals) rows.push(t.columns.map((c, i) => (i === 0 ? 'TOTAL' : t.totals![c.key] ?? '')));
  sendCsv(res, `${name}_${range.from.toISOString().slice(0, 10)}_${range.to.toISOString().slice(0, 10)}.csv`, t.columns.map((c) => (c.percent ? `${c.label} (%)` : c.label)), rows);
}

const sum = (rows: Record<string, unknown>[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((a, r) => a + Number(r[k] ?? 0), 0)]));

// ───────────── Ventas ─────────────
reportsRouter.get('/sales', view, async (req, res) => {
  const q = periodSchema.extend({ by: z.enum(['day', 'month', 'tour', 'source', 'type']).default('day') }).parse(req.query);
  const r = periodRange(q);
  const group = {
    day: Prisma.sql`to_char(b."createdAt", 'YYYY-MM-DD')`,
    month: Prisma.sql`to_char(b."createdAt", 'YYYY-MM')`,
    tour: Prisma.sql`t.name`,
    source: Prisma.sql`b.source::text`,
    type: Prisma.sql`b.type::text`,
  }[q.by];
  const raw = await prisma.$queryRaw<{ key: string; bookings: bigint; pax: bigint; gross: Prisma.Decimal; discount: Prisma.Decimal; paid: Prisma.Decimal }[]>`
    SELECT ${group} AS key, COUNT(*) AS bookings, SUM(b.adults + b.children) AS pax, SUM(b.total) AS gross, SUM(b.discount) AS discount, SUM(b."amountPaid") AS paid
      FROM bookings b JOIN tour_dates d ON d.id = b."tourDateId" JOIN tours t ON t.id = d."tourId"
     WHERE b.status <> 'CANCELLED' AND b."createdAt" >= ${r.from} AND b."createdAt" < ${r.toExclusive}
     GROUP BY 1 ORDER BY ${q.by === 'day' || q.by === 'month' ? Prisma.sql`1` : Prisma.sql`4 DESC`}`;
  const cancelled = await prisma.booking.aggregate({ where: { status: 'CANCELLED', createdAt: { gte: r.from, lt: r.toExclusive } }, _count: true, _sum: { total: true } });
  const label = (k: string) => (q.by === 'source' ? BOOKING_SOURCES[k as keyof typeof BOOKING_SOURCES] ?? k : q.by === 'type' ? BOOKING_TYPES[k as keyof typeof BOOKING_TYPES] ?? k : k);
  const rows = raw.map((x) => {
    const gross = n(x.gross);
    return { key: label(x.key), bookings: n(x.bookings), pax: n(x.pax), gross, discount: n(x.discount), paid: n(x.paid), pending: gross - n(x.paid), avgTicket: n(x.bookings) ? gross / n(x.bookings) : 0 };
  });
  const totals = sum(rows, ['bookings', 'pax', 'gross', 'discount', 'paid', 'pending']);
  totals.avgTicket = totals.bookings ? totals.gross! / totals.bookings : 0;
  const byLabel = { day: 'Día', month: 'Mes', tour: 'Tour', source: 'Canal', type: 'Tipo de reserva' }[q.by];
  await respond(req, res, 'ventas', r, {
    columns: [
      { key: 'key', label: byLabel },
      { key: 'bookings', label: 'Reservas' },
      { key: 'pax', label: 'Personas' },
      { key: 'gross', label: 'Ventas brutas', money: true },
      { key: 'discount', label: 'Descuentos', money: true },
      { key: 'paid', label: 'Cobrado de estas reservas', money: true },
      { key: 'pending', label: 'Por cobrar', money: true },
      { key: 'avgTicket', label: 'Ticket promedio', money: true },
    ],
    rows,
    totals,
    cancelled: { count: cancelled._count, value: n(cancelled._sum.total) },
  });
});

// ───────────── Cobros ─────────────
reportsRouter.get('/collections', view, async (req, res) => {
  const q = periodSchema.extend({ by: z.enum(['method', 'day', 'month']).default('method') }).parse(req.query);
  const r = periodRange(q);
  const group = { method: Prisma.sql`p.method::text`, day: Prisma.sql`to_char(p."receivedAt", 'YYYY-MM-DD')`, month: Prisma.sql`to_char(p."receivedAt", 'YYYY-MM')` }[q.by];
  const raw = await prisma.$queryRaw<{ key: string; status: string; count: bigint; amount: Prisma.Decimal }[]>`
    SELECT ${group} AS key, p.status::text AS status, COUNT(*) AS count, SUM(p.amount) AS amount
      FROM payments p
     WHERE p.status IN ('COMPLETED', 'REFUNDED') AND p."receivedAt" >= ${r.from} AND p."receivedAt" < ${r.toExclusive}
     GROUP BY 1, 2 ORDER BY 1`;
  const map = new Map<string, { key: string; payments: number; collected: number; refunded: number }>();
  for (const x of raw) {
    const label = q.by === 'method' ? PAYMENT_METHODS[x.key as keyof typeof PAYMENT_METHODS]?.label ?? x.key : x.key;
    const row = map.get(label) ?? { key: label, payments: 0, collected: 0, refunded: 0 };
    if (x.status === 'COMPLETED') { row.payments += n(x.count); row.collected += n(x.amount); } else row.refunded += n(x.amount);
    map.set(label, row);
  }
  const rows = [...map.values()].map((x) => ({ ...x, net: x.collected - x.refunded }));
  await respond(req, res, 'cobros', r, {
    columns: [
      { key: 'key', label: { method: 'Método', day: 'Día', month: 'Mes' }[q.by] },
      { key: 'payments', label: 'Pagos' },
      { key: 'collected', label: 'Cobrado', money: true },
      { key: 'refunded', label: 'Reembolsado', money: true },
      { key: 'net', label: 'Neto', money: true },
    ],
    rows,
    totals: sum(rows, ['payments', 'collected', 'refunded', 'net']),
  });
});

// ───────────── Rentabilidad por salida / tour ─────────────
async function departuresIn(r: { from: Date; to: Date }) {
  const dates = await prisma.tourDate.findMany({
    where: { startDate: { gte: r.from, lte: r.to }, status: { not: 'CANCELLED' } },
    select: { id: true, startDate: true, status: true, tour: { select: { id: true, name: true, isDemo: true } } },
    orderBy: { startDate: 'asc' },
  });
  const m = await departureMetrics(dates.map((d) => d.id));
  return dates.map((d) => ({ d, m: m.get(d.id)! }));
}

reportsRouter.get('/departures', view, finance, async (req, res) => {
  const r = periodRange(periodSchema.parse(req.query));
  const rows = (await departuresIn(r)).map(({ d, m }) => ({
    key: d.startDate.toISOString().slice(0, 10),
    tour: d.tour.name + (d.tour.isDemo ? ' (datos iniciales)' : ''),
    capacity: m.capacity,
    participants: m.participants,
    occupancy: m.capacity ? m.participants / m.capacity : 0,
    expected: m.expectedRevenue,
    collected: m.realRevenue,
    estimatedCost: m.estimatedTotalCost,
    estimatedProfit: m.estimatedProfit,
    expenses: m.realRevenue - m.realProfit,
    realProfit: m.realProfit,
    breakEven: m.breakEvenParticipants ?? '—',
  }));
  const totals = sum(rows, ['capacity', 'participants', 'expected', 'collected', 'estimatedCost', 'estimatedProfit', 'expenses', 'realProfit']);
  totals.occupancy = totals.capacity ? totals.participants! / totals.capacity : 0;
  await respond(req, res, 'rentabilidad-salidas', r, {
    columns: [
      { key: 'key', label: 'Salida' },
      { key: 'tour', label: 'Tour' },
      { key: 'capacity', label: 'Capacidad' },
      { key: 'participants', label: 'Personas' },
      { key: 'occupancy', label: 'Ocupación', percent: true },
      { key: 'expected', label: 'Ingreso esperado', money: true },
      { key: 'collected', label: 'Cobrado', money: true },
      { key: 'estimatedCost', label: 'Costo estimado', money: true },
      { key: 'estimatedProfit', label: 'Beneficio estimado', money: true },
      { key: 'expenses', label: 'Gastos reales', money: true },
      { key: 'realProfit', label: 'Resultado real (cobrado − gastos)', money: true },
      { key: 'breakEven', label: 'Punto de equilibrio (personas)' },
    ],
    rows,
    totals,
  });
});

reportsRouter.get('/tours', view, finance, async (req, res) => {
  const r = periodRange(periodSchema.parse(req.query));
  const by = new Map<string, Record<string, number | string>>();
  for (const { d, m } of await departuresIn(r)) {
    const row = by.get(d.tour.id) ?? { key: d.tour.name + (d.tour.isDemo ? ' (datos iniciales)' : ''), departures: 0, capacity: 0, participants: 0, expected: 0, collected: 0, estimatedProfit: 0, expenses: 0, realProfit: 0 };
    row.departures = (row.departures as number) + 1;
    for (const [k, v] of [['capacity', m.capacity], ['participants', m.participants], ['expected', m.expectedRevenue], ['collected', m.realRevenue], ['estimatedProfit', m.estimatedProfit], ['expenses', m.realRevenue - m.realProfit], ['realProfit', m.realProfit]] as const) {
      row[k] = (row[k] as number) + v;
    }
    by.set(d.tour.id, row);
  }
  const rows = [...by.values()].map((x): Record<string, number | string> => ({ ...x, occupancy: x.capacity ? (x.participants as number) / (x.capacity as number) : 0 })).sort((a, b) => (b.expected as number) - (a.expected as number));
  const totals = sum(rows, ['departures', 'capacity', 'participants', 'expected', 'collected', 'estimatedProfit', 'expenses', 'realProfit']);
  totals.occupancy = totals.capacity ? totals.participants! / totals.capacity : 0;
  await respond(req, res, 'rentabilidad-tours', r, {
    columns: [
      { key: 'key', label: 'Tour' },
      { key: 'departures', label: 'Salidas' },
      { key: 'participants', label: 'Personas' },
      { key: 'occupancy', label: 'Ocupación', percent: true },
      { key: 'expected', label: 'Ingreso esperado', money: true },
      { key: 'collected', label: 'Cobrado', money: true },
      { key: 'estimatedProfit', label: 'Beneficio estimado', money: true },
      { key: 'expenses', label: 'Gastos reales', money: true },
      { key: 'realProfit', label: 'Resultado real', money: true },
    ],
    rows,
    totals,
  });
});

// ───────────── Clientes ─────────────
reportsRouter.get('/customers', view, async (req, res) => {
  const r = periodRange(periodSchema.parse(req.query));
  const raw = await prisma.$queryRaw<{ id: string; first_name: string; last_name: string; email: string; segment: string; bookings: bigint; gross: Prisma.Decimal; paid: Prisma.Decimal; lifetime: bigint }[]>`
    SELECT c.id, c."firstName" AS first_name, c."lastName" AS last_name, c.email, c.segment::text AS segment,
           COUNT(b.id) AS bookings, SUM(b.total) AS gross, SUM(b."amountPaid") AS paid,
           (SELECT COUNT(*) FROM bookings x WHERE x."customerId" = c.id AND x.status <> 'CANCELLED') AS lifetime
      FROM customers c JOIN bookings b ON b."customerId" = c.id
     WHERE b.status <> 'CANCELLED' AND b."createdAt" >= ${r.from} AND b."createdAt" < ${r.toExclusive} AND c."isDemo" = false
     GROUP BY c.id ORDER BY gross DESC LIMIT 500`;
  const [newCustomers, segments] = await Promise.all([
    prisma.customer.count({ where: { isDemo: false, createdAt: { gte: r.from, lt: r.toExclusive } } }),
    prisma.customer.groupBy({ by: ['segment'], where: { isDemo: false }, _count: true }),
  ]);
  const rows = raw.map((x) => ({
    key: `${x.first_name} ${x.last_name}`,
    email: x.email,
    segment: CUSTOMER_SEGMENTS[x.segment as keyof typeof CUSTOMER_SEGMENTS] ?? x.segment,
    bookings: n(x.bookings),
    gross: n(x.gross),
    paid: n(x.paid),
    repeat: n(x.lifetime) > 1 ? 'Sí' : 'No',
    id: x.id,
  }));
  await respond(req, res, 'clientes', r, {
    columns: [
      { key: 'key', label: 'Cliente' },
      { key: 'email', label: 'Correo' },
      { key: 'segment', label: 'Segmento' },
      { key: 'bookings', label: 'Reservas en el periodo' },
      { key: 'gross', label: 'Ventas brutas', money: true },
      { key: 'paid', label: 'Cobrado', money: true },
      { key: 'repeat', label: 'Cliente que repite' },
    ],
    rows,
    totals: sum(rows, ['bookings', 'gross', 'paid']),
    summary: {
      buyers: rows.length,
      repeaters: rows.filter((x) => x.repeat === 'Sí').length,
      newCustomers,
      segments: Object.fromEntries(segments.map((s) => [s.segment, s._count])),
    },
  });
});

// ───────────── Gastos e ingresos ─────────────
reportsRouter.get('/expenses', view, finance, async (req, res) => {
  const q = periodSchema.extend({ by: z.enum(['category', 'supplier', 'month']).default('category') }).parse(req.query);
  const r = periodRange(q);
  const group = {
    category: Prisma.sql`COALESCE(c.name, 'Sin categoría')`,
    supplier: Prisma.sql`COALESCE(s.name, 'Sin proveedor')`,
    month: Prisma.sql`to_char(e.date, 'YYYY-MM')`,
  }[q.by];
  const raw = await prisma.$queryRaw<{ key: string; count: bigint; amount: Prisma.Decimal }[]>`
    SELECT ${group} AS key, COUNT(*) AS count, SUM(e.amount) AS amount
      FROM expenses e LEFT JOIN expense_categories c ON c.id = e."categoryId" LEFT JOIN suppliers s ON s.id = e."supplierId"
     WHERE e.status = 'ACTIVE' AND e.date >= ${r.from} AND e.date <= ${r.to}
     GROUP BY 1 ORDER BY ${q.by === 'month' ? Prisma.sql`1` : Prisma.sql`3 DESC`}`;
  const [other, collected] = await Promise.all([
    prisma.otherIncome.aggregate({ where: { status: 'ACTIVE', date: { gte: r.from, lte: r.to } }, _sum: { amount: true } }),
    prisma.payment.aggregate({ where: { status: 'COMPLETED', receivedAt: { gte: r.from, lt: r.toExclusive } }, _sum: { amount: true } }),
  ]);
  const rows = raw.map((x) => ({ key: x.key, count: n(x.count), amount: n(x.amount) }));
  const totals = sum(rows, ['count', 'amount']);
  const cashIn = n(collected._sum.amount) + n(other._sum.amount);
  await respond(req, res, 'gastos', r, {
    columns: [
      { key: 'key', label: { category: 'Categoría', supplier: 'Proveedor', month: 'Mes' }[q.by] },
      { key: 'count', label: 'Movimientos' },
      { key: 'amount', label: 'Gastos', money: true },
    ],
    rows,
    totals,
    summary: { collected: n(collected._sum.amount), otherIncome: n(other._sum.amount), cashIn, expenses: totals.amount, cashResult: cashIn - totals.amount! },
  });
});
