import { Router, type Request } from 'express';
import { z } from 'zod';
import { addonsSchema, costItemsSchema, destinationInputSchema, tourDateInputSchema, tourImagesSchema, tourInputSchema, tourStatusSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, notFound } from '../../lib/errors';
import { listQuery } from './crud';
import { departureMetrics, isoDay } from './metrics';

/** Gestión interna del catálogo: tours, salidas, costos, fotos y extras. */
export const adminToursRouter = Router();
const read = requirePermission('tours.read');
const write = requirePermission('tours.write');

/** Los costos solo los ve quien tiene acceso a finanzas. */
const present = (req: Request, tour: Awaited<ReturnType<typeof loadTour>>) =>
  serialize(req.user!.permissions.has('finance.read') ? tour : { ...tour, costItems: undefined });

adminToursRouter.get('/destinations', read, async (_req, res) => {
  const items = await prisma.destination.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { tours: true } } } });
  res.json({ items: serialize(items) });
});
adminToursRouter.post('/destinations', write, async (req, res) => {
  const data = destinationInputSchema.parse(req.body);
  const item = await prisma.destination.create({ data });
  await audit(req, { action: 'create', entity: 'destination', entityId: item.id, after: data });
  res.status(201).json({ item: serialize(item) });
});
adminToursRouter.put('/destinations/:id', write, async (req, res) => {
  const data = destinationInputSchema.parse(req.body);
  const item = await prisma.destination.update({ where: { id: String(req.params.id) }, data });
  await audit(req, { action: 'update', entity: 'destination', entityId: item.id, after: data });
  res.json({ item: serialize(item) });
});

adminToursRouter.get('/', read, async (req, res) => {
  const q = listQuery.extend({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional() }).parse(req.query);
  const where = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' as const } }, { destination: { name: { contains: q.q, mode: 'insensitive' as const } } }] } : {}),
  };
  const today = isoDay(new Date().toISOString().slice(0, 10));
  const [total, items] = await Promise.all([
    prisma.tour.count({ where }),
    prisma.tour.findMany({
      where,
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        destination: { select: { name: true } },
        images: { take: 1, orderBy: { sortOrder: 'asc' } },
        dates: { where: { startDate: { gte: today }, status: 'OPEN' }, orderBy: { startDate: 'asc' }, take: 1, select: { startDate: true, capacity: true, seatsBooked: true } },
        _count: { select: { dates: true } },
      },
    }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

async function loadTour(id: string) {
  const tour = await prisma.tour.findUnique({
    where: { id },
    include: {
      destination: true,
      images: { orderBy: { sortOrder: 'asc' } },
      addons: { orderBy: { createdAt: 'asc' } },
      costItems: { orderBy: { createdAt: 'asc' } },
      dates: { orderBy: { startDate: 'asc' } },
    },
  });
  if (!tour) throw notFound('Tour no encontrado.');
  return tour;
}

adminToursRouter.get('/:id', read, async (req, res) => {
  res.json({ tour: present(req, await loadTour(String(req.params.id))) });
});

adminToursRouter.post('/', write, async (req, res) => {
  const data = tourInputSchema.parse(req.body);
  const tour = await prisma.tour.create({ data: { ...data, status: 'DRAFT' } });
  await audit(req, { action: 'create', entity: 'tour', entityId: tour.id, after: data });
  res.status(201).json({ tour: serialize(await loadTour(tour.id)) });
});

adminToursRouter.put('/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await loadTour(id);
  const data = tourInputSchema.parse(req.body);
  await prisma.tour.update({ where: { id }, data });
  await audit(req, { action: 'update', entity: 'tour', entityId: id, before: { ...before, dates: undefined }, after: data });
  res.json({ tour: present(req, await loadTour(id)) });
});

adminToursRouter.patch('/:id/status', write, async (req, res) => {
  const id = String(req.params.id);
  const { status } = tourStatusSchema.parse(req.body);
  const tour = await loadTour(id);
  if (status === 'PUBLISHED' && !tour.images.length) throw badRequest('Agrega al menos una foto antes de publicar.');
  await prisma.tour.update({ where: { id }, data: { status, ...(status !== 'PUBLISHED' ? { isFeatured: false } : {}) } });
  await audit(req, { action: `status:${status}`, entity: 'tour', entityId: id, before: { status: tour.status }, after: { status } });
  res.json({ tour: present(req, await loadTour(id)) });
});

adminToursRouter.put('/:id/costs', requirePermission('finance.write'), async (req, res) => {
  const id = String(req.params.id);
  const { items } = costItemsSchema.parse(req.body);
  await loadTour(id);
  await prisma.$transaction([prisma.tourCostItem.deleteMany({ where: { tourId: id } }), prisma.tourCostItem.createMany({ data: items.map((c) => ({ ...c, tourId: id })) })]);
  await audit(req, { action: 'update_costs', entity: 'tour', entityId: id, after: items });
  res.json({ tour: present(req, await loadTour(id)) });
});

adminToursRouter.put('/:id/images', write, async (req, res) => {
  const id = String(req.params.id);
  const { images } = tourImagesSchema.parse(req.body);
  const tour = await loadTour(id);
  if (tour.status === 'PUBLISHED' && !images.length) throw badRequest('Un tour publicado necesita al menos una foto.');
  for (const img of images) if (!/^(\/|https:\/\/)/.test(img.url)) throw badRequest('Las fotos deben ser rutas del sitio (/images/...) o enlaces https.');
  await prisma.$transaction([
    prisma.tourImage.deleteMany({ where: { tourId: id } }),
    prisma.tourImage.createMany({ data: images.map((img, i) => ({ ...img, tourId: id, sortOrder: i })) }),
  ]);
  await audit(req, { action: 'update_images', entity: 'tour', entityId: id, after: images });
  res.json({ tour: present(req, await loadTour(id)) });
});

adminToursRouter.put('/:id/addons', write, async (req, res) => {
  const id = String(req.params.id);
  const { addons } = addonsSchema.parse(req.body);
  const tour = await loadTour(id);
  await prisma.$transaction(async (tx) => {
    const keep = new Set(addons.filter((a) => a.id).map((a) => a.id!));
    for (const old of tour.addons.filter((a) => !keep.has(a.id))) {
      // Un extra que ya se vendió no se borra: se desactiva para conservar el historial de reservas.
      const used = await tx.bookingAddon.count({ where: { addonId: old.id } });
      if (used) await tx.addon.update({ where: { id: old.id }, data: { isActive: false } });
      else await tx.addon.delete({ where: { id: old.id } });
    }
    for (const { id: addonId, ...a } of addons) {
      if (addonId) {
        if (!tour.addons.some((x) => x.id === addonId)) throw badRequest('Extra inválido.');
        await tx.addon.update({ where: { id: addonId }, data: a });
      } else await tx.addon.create({ data: { ...a, tourId: id } });
    }
  });
  await audit(req, { action: 'update_addons', entity: 'tour', entityId: id, after: addons });
  res.json({ tour: present(req, await loadTour(id)) });
});

function dateData(input: z.output<typeof tourDateInputSchema>, durationDays: number) {
  const start = isoDay(input.startDate);
  const end = input.endDate ? isoDay(input.endDate) : new Date(start.getTime() + (durationDays - 1) * 86_400_000);
  if (end < start) throw badRequest('La fecha de regreso no puede ser anterior a la salida.');
  const { endDate: _e, startDate: _s, ...rest } = input;
  return { ...rest, startDate: start, endDate: end };
}

adminToursRouter.post('/:id/dates', write, async (req, res) => {
  const id = String(req.params.id);
  const tour = await loadTour(id);
  const data = dateData(tourDateInputSchema.parse(req.body), tour.durationDays);
  const item = await prisma.tourDate.create({ data: { ...data, tourId: id } });
  await audit(req, { action: 'create', entity: 'tour_date', entityId: item.id, after: data });
  res.status(201).json({ item: serialize(item) });
});

adminToursRouter.put('/dates/:dateId', write, async (req, res) => {
  const dateId = String(req.params.dateId);
  const before = await prisma.tourDate.findUnique({ where: { id: dateId }, include: { tour: { select: { durationDays: true } } } });
  if (!before) throw notFound('Salida no encontrada.');
  const data = dateData(tourDateInputSchema.parse(req.body), before.tour.durationDays);
  if (data.capacity < before.seatsBooked) throw badRequest(`Ya hay ${before.seatsBooked} cupos vendidos: la capacidad no puede ser menor.`);
  if (data.status === 'CANCELLED' && before.seatsBooked > 0) throw badRequest('Hay reservas activas en esta salida. Cancélalas o reprográmalas primero.');
  const item = await prisma.tourDate.update({ where: { id: dateId }, data });
  await audit(req, { action: 'update', entity: 'tour_date', entityId: dateId, before, after: data });
  res.json({ item: serialize(item) });
});

/** Rentabilidad por salida: estimada (reservas + costos planificados) y real (cobros − gastos). */
adminToursRouter.get('/:id/profitability', requirePermission('finance.read'), async (req, res) => {
  const tour = await loadTour(String(req.params.id));
  const metrics = await departureMetrics(tour.dates.map((d) => d.id));
  res.json({
    items: tour.dates.map((d) => ({ id: d.id, startDate: d.startDate.toISOString(), status: d.status, ...metrics.get(d.id) })),
  });
});
