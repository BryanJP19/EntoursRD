import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { serialize } from '../../lib/serialize';

/** Búsqueda global del panel. Solo devuelve los módulos que el usuario puede ver. */
export const searchRouter = Router();

searchRouter.get('/', async (req, res) => {
  const { q } = z.object({ q: z.string().trim().min(2).max(80) }).parse(req.query);
  const can = (p: string) => req.user!.permissions.has(p);
  const ci = { contains: q, mode: 'insensitive' as const };
  const [tours, bookings, customers, suppliers] = await Promise.all([
    can('tours.read') ? prisma.tour.findMany({ where: { OR: [{ name: ci }, { slug: ci }] }, select: { id: true, name: true, status: true }, take: 5 }) : [],
    can('bookings.read')
      ? prisma.booking.findMany({
          where: { OR: [{ code: { contains: q.toUpperCase() } }, { customer: { OR: [{ firstName: ci }, { lastName: ci }, { email: ci }, { phone: ci }] } }] },
          select: { id: true, code: true, status: true, customer: { select: { firstName: true, lastName: true } }, tourDate: { select: { startDate: true, tour: { select: { name: true } } } } },
          orderBy: { createdAt: 'desc' },
          take: 6,
        })
      : [],
    can('customers.read') ? prisma.customer.findMany({ where: { OR: [{ firstName: ci }, { lastName: ci }, { email: ci }, { phone: ci }] }, select: { id: true, firstName: true, lastName: true, email: true }, take: 5 }) : [],
    can('suppliers.read') ? prisma.supplier.findMany({ where: { OR: [{ name: ci }, { contactName: ci }] }, select: { id: true, name: true, type: true }, take: 5 }) : [],
  ]);
  res.json(serialize({ tours, bookings, customers, suppliers }));
});
