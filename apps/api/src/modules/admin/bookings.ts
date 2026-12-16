import { Router } from 'express';
import { z } from 'zod';
import { BOOKING_STATUS, paymentRecordSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import * as bookings from '../bookings/service';

/** Endpoints internos de reservas. El panel /admin los consumirá en la fase ERP. */
export const adminBookingsRouter = Router();

adminBookingsRouter.get('/', requirePermission('bookings.read'), async (req, res) => {
  const q = z
    .object({
      status: z.enum(Object.keys(BOOKING_STATUS) as [string, ...string[]]).optional(),
      tourDateId: z.string().optional(),
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
    })
    .parse(req.query);
  const ci = { contains: q.q ?? '', mode: 'insensitive' as const };
  const where = {
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.tourDateId ? { tourDateId: q.tourDateId } : {}),
    ...(q.q ? { OR: [{ code: { contains: q.q.toUpperCase() } }, { customer: { OR: [{ firstName: ci }, { lastName: ci }, { email: ci }, { phone: ci }] } }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      include: { customer: { select: { firstName: true, lastName: true, email: true, phone: true } }, tourDate: { select: { startDate: true, tour: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

adminBookingsRouter.get('/:id', requirePermission('bookings.read'), async (req, res) => {
  res.json({ booking: bookings.presentBooking(await bookings.getBooking(String(req.params.id)), { internal: true }) });
});

adminBookingsRouter.post('/:id/confirm', requirePermission('bookings.write'), async (req, res) => {
  res.json({ booking: bookings.presentBooking(await bookings.changeStatus(req, String(req.params.id), 'confirm'), { internal: true }) });
});

adminBookingsRouter.post('/:id/complete', requirePermission('bookings.write'), async (req, res) => {
  res.json({ booking: bookings.presentBooking(await bookings.changeStatus(req, String(req.params.id), 'complete'), { internal: true }) });
});

adminBookingsRouter.post('/:id/cancel', requirePermission('bookings.write'), async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  res.json({ booking: bookings.presentBooking(await bookings.cancelBooking(req, String(req.params.id), reason), { internal: true }) });
});

adminBookingsRouter.post('/:id/reschedule', requirePermission('bookings.write'), async (req, res) => {
  const { tourDateId } = z.object({ tourDateId: z.string().min(1) }).parse(req.body);
  res.json({ booking: bookings.presentBooking(await bookings.rescheduleBooking(req, String(req.params.id), tourDateId), { internal: true }) });
});

adminBookingsRouter.post('/:id/payments', requirePermission('payments.write'), async (req, res) => {
  const input = paymentRecordSchema.parse(req.body);
  res.status(201).json({ booking: bookings.presentBooking(await bookings.recordPayment(req, String(req.params.id), input), { internal: true }) });
});
