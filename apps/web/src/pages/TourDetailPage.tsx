import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Check, X, Clock, MapPin, Users, CalendarDays, Backpack, Lightbulb, ShieldAlert, ChevronLeft, MessageCircle, PlayCircle } from 'lucide-react';
import { BRAND, TOUR_CATEGORIES } from '@entours/shared/constants';
import { api, ApiError } from '../lib/api';
import type { TourDetail } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { Seo } from '../components/layout/Seo';
import { ButtonLink } from '../components/ui/Button';
import { Badge, DemoNotice, ErrorState, Rating, Skeleton, Stars, TourImage, EmptyState } from '../components/ui/misc';
import { formatDate, formatLongDate, formatMoney, whatsappLink } from '../lib/format';
import { NotFoundPage } from './NotFoundPage';
import { FavoriteButton } from '../components/account/FavoriteButton';

function List({ items, icon: Icon, tone }: { items: string[]; icon: typeof Check; tone: string }) {
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i} className="flex gap-3">
          <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-hidden />
          <span className="text-ink/75">{i}</span>
        </li>
      ))}
    </ul>
  );
}

export function TourDetailPage() {
  const { slug = '' } = useParams();
  const { data: tour, error, loading, reload } = useAsync(() => api<TourDetail>(`/tours/${slug}`), [slug]);
  const [dateId, setDateId] = useState<string | null>(null);

  if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
  if (error) return <div className="container-page py-20"><ErrorState message={error.message} onRetry={reload} /></div>;
  if (loading || !tour) {
    return (
      <div className="container-page space-y-6 py-12">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="aspect-[21/9] w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const openDates = tour.dates.filter((d) => d.status === 'OPEN');
  const selected = openDates.find((d) => d.id === dateId) ?? openDates.find((d) => d.seatsLeft > 0) ?? null;
  const price = selected?.priceOverride ?? tour.priceAdult;
  const [hero, ...rest] = tour.images;
  const mapSrc = tour.latitude != null && tour.longitude != null ? `https://maps.google.com/maps?q=${tour.latitude},${tour.longitude}&z=10&output=embed` : null;

  return (
    <>
      <Seo
        title={tour.seoTitle ?? `${tour.name} | Excursión todo incluido`}
        description={tour.seoDescription ?? tour.summary}
        image={hero?.url}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'TouristTrip',
          name: tour.name,
          description: tour.summary,
          touristType: TOUR_CATEGORIES[tour.category],
          itinerary: { '@type': 'Place', name: tour.destination.name },
          offers: { '@type': 'Offer', price: tour.priceAdult, priceCurrency: tour.currency, availability: openDates.some((d) => d.seatsLeft > 0) ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' },
          provider: { '@type': 'TravelAgency', name: 'EntoursRD' },
          ...(tour.rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: tour.rating, reviewCount: tour.reviewCount } } : {}),
        }}
      />
      <div className="container-page pt-6">
        <Link to="/tours" className="inline-flex items-center gap-1 text-sm font-semibold text-ink/60 hover:text-brand-600"><ChevronLeft className="size-4" /> Todas las excursiones</Link>
      </div>

      <section className="container-page pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{TOUR_CATEGORIES[tour.category]}</Badge>
          {tour.isDemo && <DemoNotice />}
          <Rating value={tour.rating} count={tour.reviewCount} />
        </div>
        <h1 className="mt-4 max-w-4xl text-balance text-4xl font-black leading-[0.95] sm:text-6xl">{tour.name}</h1>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-ink/60">
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-5 text-brand-500" />{tour.destination.name}{tour.destination.province && `, ${tour.destination.province}`}</span>
          <span className="inline-flex items-center gap-1.5"><Clock className="size-5 text-brand-500" />{tour.durationLabel}</span>
          <span className="inline-flex items-center gap-1.5"><Users className="size-5 text-brand-500" />Sale desde Santo Domingo</span>
        </p>
        {rest.length >= 2 ? (
          // Fotos por parada (vienen de los flyers del tour): se muestran a tamaño moderado porque son de baja resolución.
          <ul className={`mt-8 grid gap-3 ${rest.length === 3 ? 'max-w-2xl grid-cols-3' : 'max-w-3xl grid-cols-2 sm:grid-cols-4'}`}>
            {rest.map((img) => (
              <li key={img.id} className="relative overflow-hidden rounded-[var(--radius-card)]">
                <TourImage src={img.url} alt={img.alt} className="aspect-[3/5] w-full" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2.5 pt-8 text-sm font-semibold text-white">{img.alt}</span>
              </li>
            ))}
          </ul>
        ) : (
          <TourImage src={hero?.url} alt={hero?.alt ?? tour.name} className="mt-8 aspect-[16/9] max-h-[28rem] w-full rounded-[var(--radius-card)] md:aspect-[21/9]" />
        )}
      </section>

      <div className="container-page grid gap-12 py-12 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-14">
          <section>
            <p className="text-xl leading-relaxed text-ink/80">{tour.description}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {tour.highlights.map((h) => <span key={h} className="rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-800">{h}</span>)}
            </div>
          </section>

          {tour.videoUrl && (
            <section>
              <h2 className="mb-5 flex items-center gap-2 text-2xl font-black"><PlayCircle className="size-6 text-brand-500" />Video</h2>
              <div className="aspect-video overflow-hidden rounded-[var(--radius-card)] bg-ink">
                <iframe src={tour.videoUrl} title={`Video de ${tour.name}`} className="size-full" loading="lazy" allowFullScreen />
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-6 text-2xl font-black">Itinerario</h2>
            <ol className="relative space-y-6 border-l-2 border-dashed border-brand-200 pl-8">
              {tour.itinerary.map((step, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[2.6rem] grid size-7 place-items-center rounded-full bg-brand-500 text-xs font-black text-white">{i + 1}</span>
                  <p className="text-sm font-bold uppercase tracking-wide text-brand-600">{step.time}</p>
                  <h3 className="mt-1 font-sans text-lg font-bold">{step.title}</h3>
                  <p className="text-ink/65">{step.description}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="grid gap-8 sm:grid-cols-2">
            <div className="rounded-[var(--radius-card)] bg-jungle-50 p-6">
              <h2 className="mb-4 text-xl font-black">Incluye</h2>
              <List items={tour.includes} icon={Check} tone="text-jungle-500" />
            </div>
            <div className="rounded-[var(--radius-card)] bg-sand p-6">
              <h2 className="mb-4 text-xl font-black">No incluye</h2>
              <List items={tour.excludes} icon={X} tone="text-ink/40" />
            </div>
          </section>

          <section className="grid gap-8 sm:grid-cols-2">
            <div>
              <h2 className="mb-4 flex items-center gap-2 text-xl font-black"><Backpack className="size-5 text-brand-500" />Qué llevar</h2>
              <List items={tour.whatToBring} icon={Check} tone="text-brand-500" />
            </div>
            <div>
              <h2 className="mb-4 flex items-center gap-2 text-xl font-black"><Lightbulb className="size-5 text-brand-500" />Recomendaciones</h2>
              <List items={tour.recommendations} icon={Check} tone="text-brand-500" />
            </div>
          </section>

          <section>
            <h2 className="mb-5 flex items-center gap-2 text-2xl font-black"><MapPin className="size-6 text-brand-500" />Ubicación</h2>
            <p className="mb-4 text-ink/65"><strong>Punto de salida:</strong> {tour.meetingPoint}{tour.departureTime && ` · ${tour.departureTime}`}</p>
            {mapSrc && (
              <div className="aspect-[16/9] overflow-hidden rounded-[var(--radius-card)] ring-1 ring-ink/10">
                <iframe src={mapSrc} title={`Mapa de ${tour.destination.name}`} className="size-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-4 flex items-center gap-2 text-2xl font-black"><ShieldAlert className="size-6 text-brand-500" />Política de cancelación</h2>
            <p className="rounded-[var(--radius-card)] border border-ink/10 p-6 text-ink/70">{tour.cancellationPolicy}</p>
          </section>

          <section>
            <h2 className="mb-5 text-2xl font-black">Opiniones</h2>
            {tour.reviews.length === 0 ? (
              <EmptyState title="Aún no hay opiniones verificadas">Las opiniones las publican viajeros que completaron esta excursión.</EmptyState>
            ) : (
              <div className="space-y-4">
                {tour.reviews.map((r) => (
                  <article key={r.id} className="rounded-2xl border border-ink/10 p-5">
                    <div className="flex items-center justify-between"><strong>{r.authorName}</strong><Stars value={r.rating} /></div>
                    <p className="mt-2 text-ink/70">{r.comment}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Tarjeta de reserva */}
        <aside className="lg:relative">
          <div className="sticky top-24 rounded-[var(--radius-card)] bg-white p-6 shadow-[var(--shadow-lift)] ring-1 ring-ink/5">
            <p className="text-sm text-ink/55">Desde</p>
            <p className="font-display text-4xl font-black text-brand-600">{formatMoney(price, tour.currency)} <span className="text-base font-semibold text-ink/50">/ persona</span></p>
            {tour.priceChild != null && <p className="mt-1 text-sm text-ink/60">Niños: {formatMoney(tour.priceChild)}</p>}
            {tour.priceGroup != null && tour.groupMinSize && <p className="text-sm text-ink/60">Grupos de {tour.groupMinSize}+: {formatMoney(tour.priceGroup)} c/u</p>}

            <h3 className="mb-3 mt-6 flex items-center gap-2 font-sans text-sm font-bold uppercase tracking-wide text-ink/60"><CalendarDays className="size-4" />Fechas disponibles</h3>
            {openDates.length === 0 ? (
              <p className="rounded-xl bg-sand p-4 text-sm text-ink/70">No hay salidas programadas por ahora. Escríbenos y te avisamos de la próxima.</p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1" role="radiogroup" aria-label="Fecha de salida">
                {openDates.map((d) => {
                  const soldOut = d.seatsLeft === 0;
                  const active = selected?.id === d.id;
                  return (
                    <button key={d.id} type="button" role="radio" aria-checked={active} onClick={() => setDateId(d.id)}
                      className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition ${active ? 'border-brand-500 bg-brand-50' : 'border-ink/10 hover:border-brand-300'}`}>
                      <span>
                        <span className="block font-semibold">{formatLongDate(d.startDate)}</span>
                        <span className="text-xs text-ink/55">{d.departureTime ?? ''}</span>
                      </span>
                      <span className={`text-sm font-bold ${soldOut ? 'text-ink/40' : d.seatsLeft <= 8 ? 'text-brand-600' : 'text-jungle-500'}`}>{soldOut ? 'Lista de espera' : `${d.seatsLeft} cupos`}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {openDates.length > 0 && (
              <ButtonLink to={`/reservar/${tour.slug}${selected ? `?fecha=${selected.id}` : dateId ? `?fecha=${dateId}` : ''}`} size="lg" className="mt-5 w-full">
                {selected ? 'Reservar ahora' : 'Unirme a la lista de espera'}
              </ButtonLink>
            )}
            {tour.depositPerPerson != null && <p className="mt-3 text-center text-sm text-ink/55">Separa tu cupo con {formatMoney(tour.depositPerPerson)} por persona.</p>}
            <a href={whatsappLink(BRAND.whatsapp, `Hola EntoursRD, quiero información sobre ${tour.name}${selected ? ` (${formatDate(selected.startDate)})` : ''}.`)} target="_blank" rel="noreferrer"
              className="mt-4 flex items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold text-jungle-600 transition hover:bg-jungle-50">
              <MessageCircle className="size-4" /> Preguntar por WhatsApp
            </a>
            <FavoriteButton tourId={tour.id} slug={tour.slug} />
          </div>
        </aside>
      </div>
    </>
  );
}
