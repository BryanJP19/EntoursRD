import { Link } from 'react-router';
import { CalendarDays, Clock, MapPin, ArrowUpRight } from 'lucide-react';
import { TOUR_CATEGORIES } from '@entours/shared/constants';
import type { TourCard as TourCardT } from '../../lib/types';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge, DemoNotice, Rating, TourImage } from '../ui/misc';

export function TourCard({ tour, index = 0 }: { tour: TourCardT; index?: number }) {
  const soldOut = tour.nextDate && tour.availableDates === 0;
  const fewSeats = tour.nextDate && tour.nextDate.seatsLeft > 0 && tour.nextDate.seatsLeft <= 8;
  return (
    <article className="reveal group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)] ring-1 ring-ink/5 transition duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]" style={{ transitionDelay: `${(index % 3) * 60}ms` }}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <TourImage src={tour.image?.url} alt={tour.image?.alt ?? tour.name} className="size-full transition duration-700 group-hover:scale-105" />
        <div className="absolute inset-x-0 top-0 flex flex-wrap gap-2 p-3">
          <Badge tone="light">{TOUR_CATEGORIES[tour.category]}</Badge>
          {soldOut && <Badge tone="dark">Agotado</Badge>}
          {fewSeats && <Badge tone="brand">¡Últimos {tour.nextDate!.seatsLeft} cupos!</Badge>}
        </div>
        <div className="absolute bottom-3 right-3 rounded-2xl bg-white px-3 py-1.5 text-right shadow-lg">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink/50">Desde</span>
          <span className="font-display text-lg font-black leading-none text-brand-600">{formatMoney(tour.priceAdult, tour.currency)}</span>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex items-center justify-between gap-2 text-sm text-ink/55">
          <span className="inline-flex items-center gap-1"><MapPin className="size-4 text-brand-500" />{tour.destination.name}</span>
          <Rating value={tour.rating} count={tour.reviewCount} />
        </div>
        <h3 className="text-xl font-extrabold leading-tight">
          <Link to={`/tours/${tour.slug}`} className="after:absolute after:inset-0 focus:outline-none">
            {tour.name}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-[15px] text-ink/60">{tour.summary}</p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink/60">
            <span className="inline-flex items-center gap-1"><Clock className="size-4" />{tour.durationLabel}</span>
            {tour.nextDate && <span className="inline-flex items-center gap-1"><CalendarDays className="size-4" />{formatDate(tour.nextDate.startDate)}</span>}
          </div>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600 transition group-hover:bg-brand-500 group-hover:text-white">
            <ArrowUpRight className="size-5" />
          </span>
        </div>
        {tour.isDemo && <DemoNotice className="mt-3 self-start" />}
      </div>
    </article>
  );
}

export function TourCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] bg-white ring-1 ring-ink/5">
      <div className="aspect-[4/3] animate-pulse bg-ink/[0.06]" />
      <div className="space-y-3 p-5">
        <div className="h-4 w-1/3 animate-pulse rounded bg-ink/[0.06]" />
        <div className="h-6 w-3/4 animate-pulse rounded bg-ink/[0.06]" />
        <div className="h-4 w-full animate-pulse rounded bg-ink/[0.06]" />
      </div>
    </div>
  );
}
