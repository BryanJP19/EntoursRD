import { Link } from 'react-router';
import { ArrowRight, Bus, Coffee, ShieldCheck, Users, Sparkles, CalendarDays, MapPin } from 'lucide-react';
import { Instagram } from '../components/ui/BrandIcons';
import { BRAND } from '@entours/shared/constants';
import { api } from '../lib/api';
import type { Destination, TourCard as TourCardT, UpcomingDate } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { Seo } from '../components/layout/Seo';
import { ButtonLink } from '../components/ui/Button';
import { SectionHeader, Stars, ErrorState, EmptyState } from '../components/ui/misc';
import { TourCard, TourCardSkeleton } from '../components/tours/TourCard';
import { SearchBar } from '../components/tours/SearchBar';
import { Faq, FAQS } from '../components/home/Faq';
import { formatDate, formatMoney } from '../lib/format';

interface Review { id: string; authorName: string; rating: number; comment: string; tour: { name: string; slug: string } }

const BENEFITS = [
  { icon: Coffee, title: 'Todo incluido', text: 'Transporte, café, desayuno, almuerzo, snacks y animación. Tú solo llegas con ganas.' },
  { icon: Bus, title: 'Salidas desde Santo Domingo', text: 'Punto de encuentro fijo en Plaza Sambil, puerta Kennedy. Fácil y puntual.' },
  { icon: ShieldCheck, title: 'Empresa registrada', text: 'Empresa con RNC y certificada por @adavitrd. Viajas con respaldo.' },
  { icon: Users, title: 'Una comunidad que vibra', text: 'Más de 56 mil personas siguen nuestras aventuras. Aquí nadie viaja solo.' },
];

function Hero({ destinations }: { destinations: Destination[] }) {
  return (
    <section className="relative -mt-[72px] overflow-hidden bg-ink pt-[72px] text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 top-10 size-[38rem] rounded-full bg-brand-500/30 blur-[120px]" />
        <div className="absolute -bottom-40 right-0 size-[30rem] rounded-full bg-brand-700/30 blur-[120px]" />
        <svg className="absolute inset-0 size-full opacity-[0.07]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="topo" width="120" height="120" patternUnits="userSpaceOnUse">
              <path d="M0 60 Q30 30 60 60 T120 60 M0 90 Q30 60 60 90 T120 90 M0 30 Q30 0 60 30 T120 30" fill="none" stroke="white" strokeWidth="1.2" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#topo)" />
        </svg>
      </div>
      <div className="container-page relative grid items-center gap-12 pb-16 pt-14 lg:grid-cols-[1.15fr_0.85fr] lg:pb-24 lg:pt-20">
        <div>
          <p className="animate-rise mb-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-brand-200 ring-1 ring-white/15">
            <Sparkles className="size-4" /> {BRAND.slogan}
          </p>
          <h1 className="animate-rise text-balance text-[2.75rem] font-black uppercase leading-[0.92] sm:text-6xl lg:text-[5.25rem]" style={{ animationDelay: '80ms' }}>
            Descubre República Dominicana <span className="text-brand-500">como nunca antes.</span>
          </h1>
          <p className="animate-rise mt-6 max-w-xl text-lg text-white/70 sm:text-xl" style={{ animationDelay: '160ms' }}>
            Vive experiencias inolvidables, descubre nuevos destinos y comparte aventuras con EntoursRD.
          </p>
          <div className="animate-rise mt-8 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '240ms' }}>
            <ButtonLink to="/tours" size="lg">
              Explorar excursiones <ArrowRight className="size-5" />
            </ButtonLink>
            <ButtonLink to="/tours?available=true" size="lg" variant="light">
              Reservar mi aventura
            </ButtonLink>
          </div>
        </div>
        <div className="animate-fade relative mx-auto hidden h-[30rem] w-full max-w-md lg:block" style={{ animationDelay: '200ms' }} aria-hidden>
          <figure className="absolute left-4 top-4 w-64 rotate-[-6deg] rounded-2xl bg-white p-2.5 pb-10 shadow-2xl transition hover:rotate-[-3deg]">
            <img src="/images/brand/comunidad.webp" alt="" className="aspect-[3/4] w-full rounded-xl object-cover" />
            <figcaption className="absolute bottom-3 left-4 font-display text-sm font-black uppercase text-ink">La vibra EntoursRD</figcaption>
          </figure>
          <figure className="absolute right-0 top-24 w-56 rotate-[7deg] rounded-2xl bg-white p-2.5 pb-10 shadow-2xl transition hover:rotate-[4deg]">
            <img src="/images/tours/punta-rucia-cayo-arena.webp" alt="" className="aspect-square w-full rounded-xl object-cover" />
            <figcaption className="absolute bottom-3 left-4 font-display text-sm font-black uppercase text-ink">Cayo Arena</figcaption>
          </figure>
          <figure className="absolute bottom-0 left-16 w-52 rotate-[2deg] rounded-2xl bg-white p-2.5 pb-10 shadow-2xl transition hover:rotate-[-1deg]">
            <img src="/images/tours/jarabacoa.webp" alt="" className="aspect-[4/3] w-full rounded-xl object-cover" />
            <figcaption className="absolute bottom-3 left-4 font-display text-sm font-black uppercase text-ink">Jarabacoa</figcaption>
          </figure>
          <img src="/images/brand/mascota.png" alt="" className="absolute -right-2 bottom-6 size-28 animate-[bounce_3s_ease-in-out_infinite] rounded-full shadow-xl ring-4 ring-brand-500" />
        </div>
      </div>
      <div className="container-page relative pb-14">
        <SearchBar destinations={destinations} />
        <dl className="mt-10 grid grid-cols-2 gap-6 text-center sm:grid-cols-4">
          {[['56 mil+', 'seguidores en Instagram'], ['100%', 'todo incluido'], ['RNC', 'empresa registrada'], ['Toda RD', 'de norte a sur']].map(([v, l]) => (
            <div key={l}>
              <dt className="sr-only">{l}</dt>
              <dd className="font-display text-3xl font-black text-brand-500 sm:text-4xl">{v}</dd>
              <dd className="mt-1 text-sm text-white/55">{l}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function HomePage() {
  const tours = useAsync(() => api<{ items: TourCardT[] }>('/tours'), []);
  const destinations = useAsync(() => api<{ items: Destination[] }>('/destinations'), []);
  const upcoming = useAsync(() => api<{ items: UpcomingDate[] }>('/tour-dates/upcoming?limit=6'), []);
  const reviews = useAsync(() => api<{ items: Review[] }>('/reviews/featured'), []);

  // Destacados primero; se completa con el resto hasta 6 para no dejar huecos en la cuadrícula.
  const all = tours.data?.items ?? [];
  const showcase = [...all.filter((t) => t.isFeatured), ...all.filter((t) => !t.isFeatured)].slice(0, 6);

  return (
    <>
      <Seo
        title="EntoursRD | Tours y excursiones todo incluido en República Dominicana"
        description="Excursiones todo incluido desde Santo Domingo a Samaná, Saona, Punta Cana, Constanza, Jarabacoa, Barahona y más. Reserva en línea tu próxima aventura."
        jsonLd={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }}
      />
      <Hero destinations={destinations.data?.items ?? []} />

      {/* Tours destacados */}
      <section className="container-page py-20 lg:py-28">
        <SectionHeader eyebrow="Tours destacados" title="Aventuras que se llenan rápido" subtitle="Escoge tu próxima salida. Todo incluido, desde Santo Domingo." action={<ButtonLink to="/tours" variant="outline">Ver todas <ArrowRight className="size-4" /></ButtonLink>} />
        {tours.error ? (
          <ErrorState message={tours.error.message} onRetry={tours.reload} />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {tours.loading ? Array.from({ length: 3 }, (_, i) => <TourCardSkeleton key={i} />) : showcase.map((t, i) => <TourCard key={t.id} tour={t} index={i} />)}
          </div>
        )}
      </section>

      {/* Destinos populares */}
      <section className="bg-sand py-20 lg:py-28">
        <div className="container-page">
          <SectionHeader eyebrow="Destinos populares" title="De la montaña al mar en un solo país" action={<ButtonLink to="/destinos" variant="outline">Todos los destinos <ArrowRight className="size-4" /></ButtonLink>} />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {(destinations.data?.items ?? []).slice(0, 8).map((d, i) => (
              <Link key={d.id} to={`/tours?destination=${d.slug}`} className={`reveal group relative overflow-hidden rounded-[var(--radius-card)] bg-ink p-5 text-white transition hover:-translate-y-1 ${i === 0 ? 'md:col-span-2 md:row-span-2' : ''}`}>
                <div className="absolute inset-0 bg-gradient-to-br from-brand-500 to-brand-700 opacity-90 transition group-hover:opacity-100" style={{ filter: `hue-rotate(${(i * 9) % 30}deg)` }} />
                <div className={`relative flex h-full flex-col justify-between ${i === 0 ? 'min-h-64' : 'min-h-36'}`}>
                  <MapPin className="size-6 text-white/70" />
                  <div>
                    <h3 className={`font-black uppercase leading-none ${i === 0 ? 'text-4xl lg:text-5xl' : 'text-2xl'}`}>{d.name}</h3>
                    <p className="mt-2 text-sm text-white/80">{d.tourCount} {d.tourCount === 1 ? 'excursión' : 'excursiones'} · desde {formatMoney(d.fromPrice)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Beneficios */}
      <section className="container-page py-20 lg:py-28">
        <SectionHeader eyebrow="¿Por qué EntoursRD?" title={<>Más que tours, <span className="text-brand-500">somos una vibra.</span></>} align="center" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ icon: Icon, title, text }, i) => (
            <div key={title} className="reveal rounded-[var(--radius-card)] border border-ink/8 bg-white p-7 transition hover:border-brand-200 hover:shadow-[var(--shadow-card)]" style={{ transitionDelay: `${i * 70}ms` }}>
              <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="size-6" /></span>
              <h3 className="mt-5 text-xl font-extrabold">{title}</h3>
              <p className="mt-2 text-ink/60">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Próximas excursiones */}
      <section className="bg-ink py-20 text-white lg:py-28">
        <div className="container-page">
          <div className="reveal mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-brand-400">Próximas excursiones</p>
              <h2 className="text-3xl font-black sm:text-4xl lg:text-5xl">Separa tu cupo antes de que se agote</h2>
            </div>
          </div>
          {upcoming.data?.items.length === 0 && <p className="text-white/60">Pronto publicaremos nuevas salidas. Síguenos en Instagram para enterarte primero.</p>}
          <ul className="divide-y divide-white/10 overflow-hidden rounded-[var(--radius-card)] bg-white/[0.04] ring-1 ring-white/10">
            {(upcoming.data?.items ?? []).map((d) => (
              <li key={d.id}>
                <Link to={`/tours/${d.tour.slug}`} className="group flex flex-col gap-4 p-5 transition hover:bg-white/[0.06] sm:flex-row sm:items-center">
                  <div className="flex w-20 shrink-0 flex-col items-center rounded-2xl bg-brand-500 py-2 text-center">
                    <span className="text-xs font-bold uppercase">{formatDate(d.startDate, { month: 'short' })}</span>
                    <span className="font-display text-3xl font-black leading-none">{formatDate(d.startDate, { day: 'numeric' })}</span>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-extrabold group-hover:text-brand-300">{d.tour.name}</h3>
                    <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-white/55">
                      <span className="inline-flex items-center gap-1"><MapPin className="size-4" />{d.tour.destination}</span>
                      <span className="inline-flex items-center gap-1"><CalendarDays className="size-4" />{formatDate(d.startDate, { weekday: 'long' })} · {d.tour.durationLabel}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-5 sm:text-right">
                    <span className={`text-sm font-semibold ${d.seatsLeft === 0 ? 'text-white/40' : d.seatsLeft <= 8 ? 'text-brand-300' : 'text-jungle-100'}`}>
                      {d.seatsLeft === 0 ? 'Agotado' : `${d.seatsLeft} cupos`}
                    </span>
                    <span className="font-display text-2xl font-black">{formatMoney(d.price)}</span>
                    <ArrowRight className="size-5 text-brand-400 transition group-hover:translate-x-1" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Galería */}
      <section className="container-page py-20 lg:py-28">
        <SectionHeader eyebrow="Galería de experiencias" title="Así se vive una aventura EntoursRD" action={<ButtonLink to="/galeria" variant="outline">Ver galería <ArrowRight className="size-4" /></ButtonLink>} />
        <div className="grid auto-rows-[10rem] grid-cols-2 gap-3 md:grid-cols-4 md:auto-rows-[13rem]">
          {['brand/comunidad', 'tours/punta-rucia-cayo-arena', 'tours/jarabacoa', 'tours/isla-saona', 'tours/fiesta-playa', 'tours/punta-cana-buggies'].map((src, i) => (
            <div key={src} className={`reveal overflow-hidden rounded-2xl ${i === 0 ? 'row-span-2' : ''} ${i === 2 ? 'md:col-span-2' : ''}`}>
              <img src={`/images/${src}.webp`} alt="" loading="lazy" className="size-full object-cover transition duration-700 hover:scale-105" />
            </div>
          ))}
        </div>
      </section>

      {/* Testimonios */}
      <section className="bg-brand-50 py-20 lg:py-28">
        <div className="container-page">
          <SectionHeader eyebrow="Testimonios" title="Lo que dicen nuestros viajeros" align="center" />
          {reviews.data && reviews.data.items.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-3">
              {reviews.data.items.map((r) => (
                <figure key={r.id} className="reveal rounded-[var(--radius-card)] bg-white p-7 shadow-[var(--shadow-card)]">
                  <Stars value={r.rating} />
                  <blockquote className="mt-4 text-lg text-ink/80">“{r.comment}”</blockquote>
                  <figcaption className="mt-5 text-sm"><strong>{r.authorName}</strong> · <Link to={`/tours/${r.tour.slug}`} className="text-brand-600">{r.tour.name}</Link></figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <EmptyState icon={<Instagram className="size-8" />} title="Las opiniones verificadas llegan después de cada viaje" action={<a href={BRAND.instagram} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 underline underline-offset-4">Ver las historias de la comunidad en Instagram</a>}>
              Cuando completes una excursión podrás calificarla aquí. Mientras tanto, mira lo que comparte nuestra comunidad.
            </EmptyState>
          )}
        </div>
      </section>

      {/* FAQ */}
      <section className="container-page grid gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:py-28">
        <SectionHeader eyebrow="Preguntas frecuentes" title="Todo lo que necesitas saber antes de salir" subtitle="¿Te quedó alguna duda? Escríbenos por WhatsApp y te respondemos." />
        <div className="reveal"><Faq /></div>
      </section>

      {/* CTA */}
      <section className="container-page pb-24">
        <div className="reveal relative overflow-hidden rounded-[2rem] bg-brand-500 px-8 py-14 text-white sm:px-14 lg:py-20">
          <img src="/images/brand/mascota.png" alt="" className="absolute -right-8 -bottom-8 size-56 rotate-12 rounded-full opacity-95 ring-8 ring-white/20 sm:size-72" />
          <div className="relative max-w-2xl">
            <h2 className="text-4xl font-black uppercase leading-[0.95] sm:text-6xl">Tu aventura empieza aquí</h2>
            <p className="mt-5 text-lg text-white/85">Elige tu destino, separa tu cupo con un abono y prepárate para vivir RD como nunca.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink to="/tours" size="lg" variant="dark">Reservar ahora <ArrowRight className="size-5" /></ButtonLink>
              <ButtonLink to="/contacto" size="lg" variant="light">Cotizar para mi grupo</ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
