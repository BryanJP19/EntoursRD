import { calculateProfitability } from '@entours/shared';
import { prisma } from '../../db';

/**
 * Cifras por salida. Ingreso esperado = total de reservas activas (no canceladas).
 * Ingreso real = pagos COMPLETED. Gastos reales = gastos ACTIVE ligados a la salida.
 */
export async function departureMetrics(tourDateIds: string[]) {
  if (!tourDateIds.length) return new Map<string, ReturnType<typeof calculateProfitability> & { participants: number; capacity: number; seatsBooked: number }>();
  const [dates, bookings, paid, expenses] = await Promise.all([
    prisma.tourDate.findMany({
      where: { id: { in: tourDateIds } },
      select: { id: true, capacity: true, seatsBooked: true, priceOverride: true, tour: { select: { priceAdult: true, costItems: { select: { amount: true, basis: true } } } } },
    }),
    prisma.booking.groupBy({ by: ['tourDateId'], where: { tourDateId: { in: tourDateIds }, status: { not: 'CANCELLED' } }, _sum: { total: true, adults: true, children: true } }),
    prisma.payment.findMany({ where: { status: 'COMPLETED', booking: { tourDateId: { in: tourDateIds } } }, select: { amount: true, booking: { select: { tourDateId: true } } } }),
    prisma.expense.groupBy({ by: ['tourDateId'], where: { tourDateId: { in: tourDateIds }, status: 'ACTIVE' }, _sum: { amount: true } }),
  ]);
  const paidBy = new Map<string, number>();
  for (const p of paid) paidBy.set(p.booking.tourDateId, (paidBy.get(p.booking.tourDateId) ?? 0) + Number(p.amount));
  const bookBy = new Map(bookings.map((b) => [b.tourDateId, b]));
  const expBy = new Map(expenses.map((e) => [e.tourDateId!, Number(e._sum.amount ?? 0)]));
  const out = new Map();
  for (const d of dates) {
    const b = bookBy.get(d.id);
    const participants = (b?._sum.adults ?? 0) + (b?._sum.children ?? 0);
    out.set(d.id, {
      participants,
      capacity: d.capacity,
      seatsBooked: d.seatsBooked,
      ...calculateProfitability({
        costItems: d.tour.costItems.map((c) => ({ amount: Number(c.amount), basis: c.basis })),
        pricePerPerson: Number(d.priceOverride ?? d.tour.priceAdult),
        participants,
        capacity: d.capacity,
        bookedRevenue: Number(b?._sum.total ?? 0),
        collectedRevenue: paidBy.get(d.id) ?? 0,
        actualExpenses: expBy.get(d.id) ?? 0,
      }),
    });
  }
  return out;
}

export const isoDay = (s: string) => new Date(`${s}T00:00:00Z`);
