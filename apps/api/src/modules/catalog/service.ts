import type { Prisma } from '@prisma/client';
import type { TourFilters } from '@entours/shared';
import { prisma } from '../../db';
import { notFound } from '../../lib/errors';
import { serialize } from '../../lib/serialize';

export const startOfToday = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

const seatsLeft = (d: { capacity: number; seatsBooked: number }) => Math.max(0, d.capacity - d.seatsBooked);

type ParsedFilters = Omit<TourFilters, 'minPrice' | 'maxPrice' | 'from' | 'to'> & {
  minPrice?: number;
  maxPrice?: number;
  from?: Date;
  to?: Date;
};

export async function listTours(f: ParsedFilters) {
  const today = startOfToday();
  const dateWhere: Prisma.TourDateWhereInput = {
    status: 'OPEN',
    startDate: { gte: f.from && f.from > today ? f.from : today, ...(f.to ? { lte: f.to } : {}) },
  };
  const where: Prisma.TourWhereInput = {
    status: 'PUBLISHED',
    ...(f.category ? { category: f.category } : {}),
    ...(f.destination ? { destination: { slug: f.destination } } : {}),
    ...(f.minPrice != null || f.maxPrice != null
      ? { priceAdult: { ...(f.minPrice != null ? { gte: f.minPrice } : {}), ...(f.maxPrice != null ? { lte: f.maxPrice } : {}) } }
      : {}),
    ...(f.duration === '1' ? { durationDays: 1 } : f.duration === '2+' ? { durationDays: { gte: 2 } } : {}),
    ...(f.q
      ? {
          OR: [
            { name: { contains: f.q, mode: 'insensitive' } },
            { summary: { contains: f.q, mode: 'insensitive' } },
            { destination: { name: { contains: f.q, mode: 'insensitive' } } },
          ],
        }
      : {}),
    ...(f.from || f.to ? { dates: { some: dateWhere } } : {}),
  };

  const tours = await prisma.tour.findMany({
    where,
    include: {
      destination: { select: { slug: true, name: true, province: true } },
      images: { orderBy: { sortOrder: 'asc' }, take: 1 },
      dates: { where: dateWhere, orderBy: { startDate: 'asc' } },
      reviews: { where: { status: 'APPROVED' }, select: { rating: true } },
    },
    orderBy: [{ isFeatured: 'desc' }, { name: 'asc' }],
  });

  let items = tours.map((t) => {
    const openDates = t.dates.filter((d) => seatsLeft(d) > 0);
    const next = t.dates[0];
    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      summary: t.summary,
      category: t.category,
      destination: t.destination,
      durationDays: t.durationDays,
      durationLabel: t.durationLabel,
      currency: t.currency,
      priceAdult: Number(t.priceAdult),
      isFeatured: t.isFeatured,
      isDemo: t.isDemo,
      highlights: t.highlights.slice(0, 4),
      image: t.images[0] ? { url: t.images[0].url, alt: t.images[0].alt } : null,
      nextDate: next ? { id: next.id, startDate: next.startDate.toISOString(), seatsLeft: seatsLeft(next) } : null,
      availableDates: openDates.length,
      rating: t.reviews.length ? Number((t.reviews.reduce((s, r) => s + r.rating, 0) / t.reviews.length).toFixed(1)) : null,
      reviewCount: t.reviews.length,
    };
  });

  if (f.available === 'true') items = items.filter((t) => t.availableDates > 0);
  switch (f.sort) {
    case 'price_asc':
      items.sort((a, b) => a.priceAdult - b.priceAdult);
      break;
    case 'price_desc':
      items.sort((a, b) => b.priceAdult - a.priceAdult);
      break;
    case 'name':
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      break;
    case 'date':
      items.sort((a, b) => (a.nextDate?.startDate ?? '9999').localeCompare(b.nextDate?.startDate ?? '9999'));
      break;
  }
  return items;
}

export async function getTour(slug: string) {
  const tour = await prisma.tour.findFirst({
    where: { slug, status: 'PUBLISHED' },
    include: {
      destination: true,
      images: { orderBy: { sortOrder: 'asc' } },
      dates: { where: { status: { in: ['OPEN', 'CLOSED'] }, startDate: { gte: startOfToday() } }, orderBy: { startDate: 'asc' } },
      addons: { where: { isActive: true }, orderBy: { name: 'asc' } },
      reviews: { where: { status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });
  if (!tour) throw notFound('Esta excursión no existe o ya no está disponible.');
  const ratings = tour.reviews.map((r) => r.rating);
  const { costItems: _omit, ...safe } = tour as typeof tour & { costItems?: unknown };
  return serialize({
    ...safe,
    dates: tour.dates.map((d) => ({
      id: d.id,
      startDate: d.startDate,
      endDate: d.endDate,
      departureTime: d.departureTime ?? tour.departureTime,
      capacity: d.capacity,
      seatsLeft: seatsLeft(d),
      priceOverride: d.priceOverride,
      status: d.status,
    })),
    reviews: tour.reviews.map((r) => ({ id: r.id, authorName: r.authorName, rating: r.rating, comment: r.comment, createdAt: r.createdAt, isDemo: r.isDemo })),
    rating: ratings.length ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)) : null,
    reviewCount: ratings.length,
  });
}

export async function listDestinations() {
  const destinations = await prisma.destination.findMany({
    include: { tours: { where: { status: 'PUBLISHED' }, select: { priceAdult: true } } },
    orderBy: { name: 'asc' },
  });
  return destinations
    .filter((d) => d.tours.length > 0)
    .map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
      province: d.province,
      region: d.region,
      description: d.description,
      imageUrl: d.imageUrl,
      tourCount: d.tours.length,
      fromPrice: Math.min(...d.tours.map((t) => Number(t.priceAdult))),
    }));
}

export async function upcomingDates(limit: number) {
  const dates = await prisma.tourDate.findMany({
    where: { status: 'OPEN', startDate: { gte: startOfToday() }, tour: { status: 'PUBLISHED' } },
    include: { tour: { include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 }, destination: { select: { name: true } } } } },
    orderBy: { startDate: 'asc' },
    take: limit,
  });
  return dates.map((d) => ({
    id: d.id,
    startDate: d.startDate.toISOString(),
    seatsLeft: seatsLeft(d),
    capacity: d.capacity,
    price: Number(d.priceOverride ?? d.tour.priceAdult),
    tour: {
      slug: d.tour.slug,
      name: d.tour.name,
      destination: d.tour.destination.name,
      durationLabel: d.tour.durationLabel,
      image: d.tour.images[0] ? { url: d.tour.images[0].url, alt: d.tour.images[0].alt } : null,
    },
  }));
}

export async function featuredReviews(limit: number) {
  const reviews = await prisma.review.findMany({
    where: { status: 'APPROVED', rating: { gte: 4 } },
    include: { tour: { select: { name: true, slug: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return reviews.map((r) => ({
    id: r.id,
    authorName: r.authorName,
    rating: r.rating,
    comment: r.comment,
    tour: r.tour,
    isDemo: r.isDemo,
  }));
}
