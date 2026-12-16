import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { periodSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { periodRange } from './finance';
import { departureMetrics, isoDay } from './metrics';

/**
 * KPIs del panel. Separa siempre:
 * - Ventas brutas: valor de reservas no canceladas creadas en el periodo (aún no es dinero).
 * - Cobros efectivos: pagos COMPLETED recibidos en el periodo (+ otros ingresos).
 * - Beneficio: real = cobros − gastos; estimado = ingreso esperado − costos planificados de las salidas del periodo.
 * Las cifras de costos y beneficio solo se envían a quien tiene finance.read.
 */
export const dashboardRouter = Router();

const sumDec = (d: Prisma.Decimal | null | undefined) => Number(d ?? 0);

dashboardRouter.get('/', requirePermission('dashboard.view'), async (req, res) => {
  const { from, to, toExclusive } = periodRange(periodSchema.parse(req.query));
  const canFinance = req.user!.permissions.has('finance.read');
  const todayIso = new Date().toISOString().slice(0, 10);
  const today = isoDay(todayIso);
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const active = { status: { not: 'CANCELLED' as const } };

  const [salesPeriod, salesToday, paidPeriod, paidToday, byStatus, newCustomers, upcoming, topRaw, receivable] = await Promise.all([
    prisma.booking.aggregate({ where: { ...active, createdAt: { gte: from, lt: toExclusive } }, _sum: { total: true }, _count: true }),
    prisma.booking.aggregate({ where: { ...active, createdAt: { gte: today, lt: tomorrow } }, _sum: { total: true }, _count: true }),
    prisma.payment.aggregate({ where: { status: 'COMPLETED', receivedAt: { gte: from, lt: toExclusive } }, _sum: { amount: true } }),
    prisma.payment.aggregate({ where: { status: 'COMPLETED', receivedAt: { gte: today, lt: tomorrow } }, _sum: { amount: true } }),
    prisma.booking.groupBy({ by: ['status'], where: { tourDate: { startDate: { gte: today } } }, _count: true }),
    prisma.customer.count({ where: { createdAt: { gte: from, lt: toExclusive }, isDemo: false } }),
    prisma.tourDate.findMany({
      where: { startDate: { gte: today }, status: { in: ['OPEN', 'CLOSED'] } },
      orderBy: { startDate: 'asc' },
      take: 8,
      select: { id: true, startDate: true, capacity: true, seatsBooked: true, status: true, tour: { select: { id: true, name: true } } },
    }),
    prisma.$queryRaw<{ tourId: string; name: string; bookings: bigint; participants: bigint; gross: Prisma.Decimal }[]>`
      SELECT t.id AS "tourId", t.name, COUNT(b.id) AS bookings, SUM(b.adults + b.children) AS participants, SUM(b.total) AS gross
      FROM bookings b JOIN tour_dates d ON d.id = b."tourDateId" JOIN tours t ON t.id = d."tourId"
      WHERE b.status <> 'CANCELLED' AND b."createdAt" >= ${from} AND b."createdAt" < ${toExclusive}
      GROUP BY t.id, t.name ORDER BY gross DESC LIMIT 5`,
    prisma.$queryRaw<{ balance: Prisma.Decimal | null }[]>`SELECT SUM(total - "amountPaid") AS balance FROM bookings WHERE status <> 'CANCELLED' AND total > "amountPaid"`,
  ]);

  // Serie diaria (o mensual si el rango supera ~3 meses) de ventas brutas vs. cobros.
  const monthly = to.getTime() - from.getTime() > 93 * 86_400_000;
  const unit = Prisma.raw(monthly ? `'month'` : `'day'`);
  const [salesSeries, paidSeries] = await Promise.all([
    prisma.$queryRaw<{ bucket: Date; amount: Prisma.Decimal }[]>`
      SELECT date_trunc(${unit}, "createdAt") AS bucket, SUM(total) AS amount FROM bookings
      WHERE status <> 'CANCELLED' AND "createdAt" >= ${from} AND "createdAt" < ${toExclusive} GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ bucket: Date; amount: Prisma.Decimal }[]>`
      SELECT date_trunc(${unit}, "receivedAt") AS bucket, SUM(amount) AS amount FROM payments
      WHERE status = 'COMPLETED' AND "receivedAt" >= ${from} AND "receivedAt" < ${toExclusive} GROUP BY 1 ORDER BY 1`,
  ]);
  const series = new Map<string, { bucket: string; sales: number; collected: number }>();
  for (let d = new Date(from); d <= to; monthly ? d.setUTCMonth(d.getUTCMonth() + 1, 1) : d.setUTCDate(d.getUTCDate() + 1)) {
    const k = d.toISOString().slice(0, monthly ? 7 : 10);
    series.set(k, { bucket: k, sales: 0, collected: 0 });
  }
  const key = (d: Date) => d.toISOString().slice(0, monthly ? 7 : 10);
  for (const r of salesSeries) { const s = series.get(key(r.bucket)); if (s) s.sales = Number(r.amount); }
  for (const r of paidSeries) { const s = series.get(key(r.bucket)); if (s) s.collected = Number(r.amount); }

  const upcomingMetrics = canFinance ? await departureMetrics(upcoming.map((u) => u.id)) : null;
  const statusCount = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));

  const body: Record<string, unknown> = {
    period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), granularity: monthly ? 'month' : 'day' },
    sales: {
      today: sumDec(salesToday._sum.total),
      todayCount: salesToday._count,
      period: sumDec(salesPeriod._sum.total),
      periodCount: salesPeriod._count,
    },
    collected: { today: sumDec(paidToday._sum.amount), period: sumDec(paidPeriod._sum.amount) },
    receivables: sumDec(receivable[0]?.balance),
    upcomingBookings: { pending: (statusCount.PENDING ?? 0) + (statusCount.PARTIALLY_PAID ?? 0), confirmed: (statusCount.CONFIRMED ?? 0) + (statusCount.PAID ?? 0) },
    newCustomers,
    upcomingDepartures: upcoming.map((u) => ({ ...serialize(u), ...(upcomingMetrics ? { breakEvenParticipants: upcomingMetrics.get(u.id)?.breakEvenParticipants ?? null, participants: upcomingMetrics.get(u.id)?.participants ?? 0 } : {}) })),
    topTours: topRaw.map((t) => ({ tourId: t.tourId, name: t.name, bookings: Number(t.bookings), participants: Number(t.participants), gross: Number(t.gross) })),
    series: [...series.values()],
  };

  if (canFinance) {
    const [expenses, otherIncome, byCategory, payable, periodDates] = await Promise.all([
      prisma.expense.aggregate({ where: { status: 'ACTIVE', date: { gte: from, lte: to } }, _sum: { amount: true } }),
      prisma.otherIncome.aggregate({ where: { status: 'ACTIVE', date: { gte: from, lte: to } }, _sum: { amount: true } }),
      prisma.expense.groupBy({ by: ['categoryId'], where: { status: 'ACTIVE', date: { gte: from, lte: to } }, _sum: { amount: true } }),
      prisma.supplierInvoice.aggregate({ where: { status: { in: ['PENDING', 'PARTIAL'] } }, _sum: { amount: true, amountPaid: true } }),
      prisma.tourDate.findMany({ where: { startDate: { gte: from, lte: to }, status: { not: 'CANCELLED' } }, select: { id: true } }),
    ]);
    const categories = await prisma.expenseCategory.findMany();
    const dm = await departureMetrics(periodDates.map((d) => d.id));
    const est = [...dm.values()].reduce((a, m) => ({ revenue: a.revenue + m.expectedRevenue, cost: a.cost + m.estimatedTotalCost, profit: a.profit + m.estimatedProfit }), { revenue: 0, cost: 0, profit: 0 });
    const exp = sumDec(expenses._sum.amount);
    const other = sumDec(otherIncome._sum.amount);
    const collected = sumDec(paidPeriod._sum.amount);
    body.finance = {
      expenses: exp,
      otherIncome: other,
      cashIn: collected + other,
      realProfit: collected + other - exp,
      estimated: { departures: periodDates.length, expectedRevenue: est.revenue, plannedCost: est.cost, profit: est.profit, margin: est.revenue > 0 ? Math.round((est.profit / est.revenue) * 1000) / 1000 : null },
      payables: sumDec(payable._sum.amount) - sumDec(payable._sum.amountPaid),
      expensesByCategory: byCategory
        .map((c) => ({ category: categories.find((x) => x.id === c.categoryId)?.name ?? '—', amount: sumDec(c._sum.amount) }))
        .sort((a, b) => b.amount - a.amount),
    };
  }
  res.json(body);
});
