import { Router } from 'express';
import { z } from 'zod';
import { assignmentInputSchema, employeeInputSchema, supplierInputSchema, vehicleInputSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, notFound } from '../../lib/errors';
import { crudRouter } from './crud';

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export const suppliersRouter = crudRouter({
  entity: 'supplier',
  model: prisma.supplier as never,
  read: 'suppliers.read',
  write: 'suppliers.write',
  schema: supplierInputSchema,
  searchFields: ['name', 'contactName', 'services'],
  orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  include: { _count: { select: { invoices: true } } },
  filters: (q) => ({
    ...(str(q.type) ? { type: q.type } : {}),
    ...(q.active === 'true' ? { isActive: true } : q.active === 'false' ? { isActive: false } : {}),
  }),
});

export const vehiclesRouter = crudRouter({
  entity: 'vehicle',
  model: prisma.vehicle as never,
  read: 'logistics.read',
  write: 'logistics.write',
  schema: vehicleInputSchema,
  searchFields: ['plate', 'model', 'responsible'],
  orderBy: { plate: 'asc' },
  include: { driver: { select: { id: true, firstName: true, lastName: true } }, supplier: { select: { id: true, name: true } } },
  filters: (q) => (str(q.status) ? { status: q.status } : {}),
});

export const employeesRouter = crudRouter({
  entity: 'employee',
  model: prisma.employee as never,
  read: 'staff.read',
  write: 'staff.write',
  schema: employeeInputSchema,
  searchFields: ['firstName', 'lastName', 'position', 'email'],
  orderBy: [{ status: 'asc' }, { lastName: 'asc' }],
  filters: (q) => ({ ...(str(q.role) ? { role: q.role } : {}), ...(str(q.status) ? { status: q.status } : {}) }),
});

/** Historial de participación y honorarios de un empleado. */
employeesRouter.get('/:id/assignments', requirePermission('staff.read'), async (req, res) => {
  const items = await prisma.tourAssignment.findMany({
    where: { employeeId: String(req.params.id) },
    include: { tourDate: { select: { id: true, startDate: true, status: true, tour: { select: { name: true } } } } },
    orderBy: { tourDate: { startDate: 'desc' } },
    take: 200,
  });
  const fees = items.reduce((s, a) => s + Number(a.fee ?? 0), 0);
  const pending = items.filter((a) => !a.feePaid).reduce((s, a) => s + Number(a.fee ?? 0), 0);
  res.json({ items: serialize(items), totals: { fees, pending } });
});

/** Operación: salidas, cupos, asignaciones y lista de pasajeros. */
export const operationsRouter = Router();

const rangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

operationsRouter.get('/departures', requirePermission('logistics.read'), async (req, res) => {
  const q = rangeQuery.parse(req.query);
  const from = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(Date.now() - 7 * 86_400_000);
  const to = q.to ? new Date(`${q.to}T00:00:00Z`) : new Date(from.getTime() + 90 * 86_400_000);
  const items = await prisma.tourDate.findMany({
    where: { startDate: { gte: from, lte: to } },
    include: {
      tour: { select: { id: true, name: true, slug: true } },
      assignments: { include: { employee: { select: { id: true, firstName: true, lastName: true } }, vehicle: { select: { id: true, plate: true, capacity: true } } } },
    },
    orderBy: { startDate: 'asc' },
    take: 500,
  });
  res.json({ items: serialize(items) });
});

operationsRouter.get('/departures/:id/manifest', requirePermission('logistics.read'), async (req, res) => {
  const date = await prisma.tourDate.findUnique({
    where: { id: String(req.params.id) },
    include: {
      tour: { select: { name: true, meetingPoint: true } },
      bookings: {
        where: { status: { not: 'CANCELLED' } },
        select: { id: true, code: true, status: true, total: true, amountPaid: true, customer: { select: { firstName: true, lastName: true, phone: true } }, participants: { orderBy: { createdAt: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      },
      assignments: { include: { employee: true, vehicle: true } },
    },
  });
  if (!date) throw notFound();
  res.json({ departure: serialize(date) });
});

operationsRouter.post('/departures/:id/assignments', requirePermission('logistics.write'), async (req, res) => {
  const tourDateId = String(req.params.id);
  const input = assignmentInputSchema.parse(req.body);
  if (input.vehicleId) {
    const clash = await prisma.tourAssignment.findFirst({
      where: { vehicleId: input.vehicleId, tourDateId: { not: tourDateId }, tourDate: { startDate: (await prisma.tourDate.findUniqueOrThrow({ where: { id: tourDateId } })).startDate } },
    });
    if (clash) throw badRequest('Ese vehículo ya está asignado a otra salida ese mismo día.');
  }
  const item = await prisma.tourAssignment.create({ data: { tourDateId, ...input } });
  await audit(req, { action: 'assign', entity: 'tour_assignment', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

operationsRouter.patch('/assignments/:id', requirePermission('logistics.write'), async (req, res) => {
  const body = z.object({ feePaid: z.boolean() }).parse(req.body);
  const item = await prisma.tourAssignment.update({ where: { id: String(req.params.id) }, data: body });
  await audit(req, { action: body.feePaid ? 'fee_paid' : 'fee_unpaid', entity: 'tour_assignment', entityId: item.id });
  res.json({ item: serialize(item) });
});

operationsRouter.delete('/assignments/:id', requirePermission('logistics.write'), async (req, res) => {
  const item = await prisma.tourAssignment.delete({ where: { id: String(req.params.id) } });
  await audit(req, { action: 'unassign', entity: 'tour_assignment', entityId: item.id, before: item });
  res.status(204).end();
});

/** Control de asistencia el día de la salida. */
operationsRouter.patch('/participants/:id/attendance', requirePermission('logistics.write'), async (req, res) => {
  const body = z.object({ attendance: z.enum(['PENDING', 'PRESENT', 'ABSENT']), seatNumber: z.coerce.number().int().min(1).max(500).nullable().optional() }).parse(req.body);
  const item = await prisma.bookingParticipant.update({ where: { id: String(req.params.id) }, data: body });
  res.json({ item: serialize(item) });
});
