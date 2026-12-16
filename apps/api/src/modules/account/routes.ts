/**
 * Portal del cliente (/mi-cuenta). Cada endpoint trabaja solo con la ficha de cliente vinculada a
 * la sesión (req.user.customerId): nunca recibe ids de cliente desde el navegador.
 */
import { Router, type Request } from 'express';
import { accountConsentSchema, accountProfileSchema, reviewInputSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requireAuth } from '../../middleware/auth';
import { audit } from '../../lib/audit';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { notifyRole } from '../../lib/notify';
import { serialize } from '../../lib/serialize';

export const accountRouter = Router();
accountRouter.use(requireAuth);

const customerId = (req: Request) => {
  const id = req.user!.customerId;
  if (!id) throw forbidden('Esta sección es para clientes. Tu usuario no tiene una ficha de cliente.');
  return id;
};
const n = (v: unknown) => Number(v ?? 0);

/** Resumen: perfil, preferencias, puntos y próximas salidas. */
accountRouter.get('/', async (req, res) => {
  const id = customerId(req);
  const [c, points, counts, next] = await Promise.all([
    prisma.customer.findUniqueOrThrow({ where: { id } }),
    prisma.loyaltyTransaction.aggregate({ where: { customerId: id }, _sum: { points: true } }),
    prisma.booking.groupBy({ by: ['status'], where: { customerId: id }, _count: true }),
    prisma.booking.findFirst({
      where: { customerId: id, status: { notIn: ['CANCELLED', 'COMPLETED'] }, tourDate: { startDate: { gte: new Date(new Date().toISOString().slice(0, 10)) } } },
      orderBy: { tourDate: { startDate: 'asc' } },
      include: { tourDate: { include: { tour: { select: { name: true, slug: true } } } } },
    }),
  ]);
  res.json(
    serialize({
      profile: {
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        birthDate: c.birthDate ? c.birthDate.toISOString().slice(0, 10) : '',
        marketingConsent: c.marketingConsent && !c.unsubscribedAt,
        referralCode: c.referralCode,
      },
      points: points._sum.points ?? 0,
      bookings: Object.fromEntries(counts.map((x) => [x.status, x._count])),
      nextTrip: next && { code: next.code, status: next.status, tour: next.tourDate.tour, startDate: next.tourDate.startDate, departureTime: next.tourDate.departureTime },
    }),
  );
});

accountRouter.put('/profile', async (req, res) => {
  const id = customerId(req);
  const input = accountProfileSchema.parse(req.body);
  const before = await prisma.customer.findUniqueOrThrow({ where: { id }, select: { firstName: true, lastName: true, phone: true, birthDate: true } });
  const data = { firstName: input.firstName, lastName: input.lastName, phone: input.phone, birthDate: input.birthDate ? new Date(input.birthDate) : null };
  await prisma.$transaction(async (tx) => {
    await tx.customer.update({ where: { id }, data });
    await tx.user.update({ where: { id: req.user!.id }, data: { firstName: data.firstName, lastName: data.lastName, phone: data.phone } });
    await audit(req, { action: 'account.profile', entity: 'Customer', entityId: id, before, after: data }, tx);
  });
  res.json({ ok: true });
});

/** El cliente da o retira su consentimiento de comunicaciones comerciales. */
accountRouter.patch('/consent', async (req, res) => {
  const id = customerId(req);
  const { marketingConsent } = accountConsentSchema.parse(req.body);
  const now = new Date();
  const data = marketingConsent
    ? { marketingConsent: true, consentAt: now, consentSource: 'Preferencia marcada por el cliente en Mi cuenta', unsubscribedAt: null }
    : { marketingConsent: false, unsubscribedAt: now };
  await prisma.customer.update({ where: { id }, data });
  await audit(req, { action: marketingConsent ? 'consent.granted' : 'consent.revoked', entity: 'Customer', entityId: id, after: { source: 'Mi cuenta' } });
  res.json({ marketingConsent });
});

/** Reservas del cliente con lo pagado y lo pendiente, y si ya dejó opinión. */
accountRouter.get('/bookings', async (req, res) => {
  const id = customerId(req);
  const items = await prisma.booking.findMany({
    where: { customerId: id },
    orderBy: { tourDate: { startDate: 'desc' } },
    take: 100,
    include: {
      tourDate: { include: { tour: { select: { id: true, name: true, slug: true, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } } } } } },
      payments: { where: { status: { in: ['COMPLETED', 'REFUNDED'] } }, orderBy: { receivedAt: 'asc' }, select: { amount: true, method: true, status: true, receivedAt: true, reference: true } },
      review: { select: { rating: true, status: true } },
    },
  });
  res.json(
    serialize({
      items: items.map((b) => ({
        id: b.id,
        code: b.code,
        status: b.status,
        type: b.type,
        adults: b.adults,
        children: b.children,
        total: n(b.total),
        amountPaid: n(b.amountPaid),
        balance: b.status === 'CANCELLED' ? 0 : Math.max(0, n(b.total) - n(b.amountPaid)),
        createdAt: b.createdAt,
        tour: { id: b.tourDate.tour.id, name: b.tourDate.tour.name, slug: b.tourDate.tour.slug, image: b.tourDate.tour.images[0] ?? null },
        startDate: b.tourDate.startDate,
        departureTime: b.tourDate.departureTime,
        payments: b.payments.map((p) => ({ ...p, amount: n(p.amount) })),
        review: b.review,
        canReview: b.status === 'COMPLETED' && !b.review,
      })),
    }),
  );
});

accountRouter.get('/loyalty', async (req, res) => {
  const id = customerId(req);
  const [items, sum] = await Promise.all([
    prisma.loyaltyTransaction.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, points: true, reason: true, createdAt: true } }),
    prisma.loyaltyTransaction.aggregate({ where: { customerId: id }, _sum: { points: true } }),
  ]);
  res.json(serialize({ balance: sum._sum.points ?? 0, items }));
});

/** Opinión de un viaje completado. Queda pendiente hasta que el equipo la apruebe. */
accountRouter.post('/reviews', async (req, res) => {
  const id = customerId(req);
  const input = reviewInputSchema.parse(req.body);
  const booking = await prisma.booking.findFirst({
    where: { id: input.bookingId, customerId: id },
    include: { review: true, customer: true, tourDate: { select: { tourId: true, tour: { select: { name: true } } } } },
  });
  if (!booking) throw notFound('Reserva no encontrada.');
  if (booking.status !== 'COMPLETED') throw conflict('NOT_COMPLETED', 'Podrás opinar cuando el viaje se haya completado.');
  if (booking.review) throw conflict('ALREADY_REVIEWED', 'Ya dejaste una opinión para esta reserva.');
  const review = await prisma.$transaction(async (tx) => {
    const r = await tx.review.create({
      data: {
        tourId: booking.tourDate.tourId,
        customerId: id,
        bookingId: booking.id,
        authorName: `${booking.customer.firstName} ${booking.customer.lastName.charAt(0)}.`,
        rating: input.rating,
        comment: input.comment,
      },
    });
    await notifyRole('MANAGER', { type: 'review.created', title: 'Nueva opinión por revisar', body: `${input.rating}★ en ${booking.tourDate.tour.name}`, link: '/admin/opiniones' }, tx);
    await audit(req, { action: 'review.create', entity: 'Review', entityId: r.id }, tx);
    return r;
  });
  res.status(201).json(serialize({ id: review.id, status: review.status }));
});

accountRouter.get('/favorites', async (req, res) => {
  const id = customerId(req);
  const items = await prisma.favorite.findMany({
    where: { customerId: id, tour: { status: 'PUBLISHED' } },
    orderBy: { createdAt: 'desc' },
    include: { tour: { select: { id: true, slug: true, name: true, summary: true, priceAdult: true, currency: true, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, alt: true } } } } },
  });
  res.json(serialize({ items: items.map((f) => ({ ...f.tour, priceAdult: n(f.tour.priceAdult), image: f.tour.images[0] ?? null, images: undefined })) }));
});

accountRouter.put('/favorites/:tourId', async (req, res) => {
  const id = customerId(req);
  const tourId = String(req.params.tourId);
  const tour = await prisma.tour.findFirst({ where: { id: tourId, status: 'PUBLISHED' }, select: { id: true } });
  if (!tour) throw notFound('Tour no encontrado.');
  await prisma.favorite.upsert({ where: { customerId_tourId: { customerId: id, tourId } }, update: {}, create: { customerId: id, tourId } });
  res.json({ favorite: true });
});

accountRouter.delete('/favorites/:tourId', async (req, res) => {
  const id = customerId(req);
  await prisma.favorite.deleteMany({ where: { customerId: id, tourId: String(req.params.tourId) } });
  res.json({ favorite: false });
});
