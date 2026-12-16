import { Link } from 'react-router';
import { ArrowRight, MapPin } from 'lucide-react';
import { api } from '../lib/api';
import type { Destination } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { Seo } from '../components/layout/Seo';
import { PageHeader } from '../components/layout/PageHeader';
import { ErrorState, Skeleton } from '../components/ui/misc';
import { formatMoney } from '../lib/format';

export function DestinationsPage() {
  const { data, error, loading, reload } = useAsync(() => api<{ items: Destination[] }>('/destinations'), []);
  const byRegion = (data?.items ?? []).reduce<Record<string, Destination[]>>((acc, d) => {
    (acc[d.region ?? 'Otros'] ??= []).push(d);
    return acc;
  }, {});
  return (
    <>
      <Seo title="Destinos en República Dominicana" description="Samaná, Isla Saona, Punta Cana, Constanza, Jarabacoa, Barahona, Punta Rucia y más. Descubre a dónde te lleva EntoursRD." />
      <PageHeader eyebrow="Destinos" title="Toda la República Dominicana en una mochila">De las playas del este a las montañas de la Cordillera Central y el sur profundo.</PageHeader>
      <div className="container-page space-y-14 py-14">
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {loading && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-48" />)}</div>}
        {Object.entries(byRegion).map(([region, items]) => (
          <section key={region}>
            <h2 className="mb-6 text-sm font-bold uppercase tracking-[0.18em] text-ink/50">{region}</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((d) => (
                <Link key={d.id} to={`/tours?destination=${d.slug}`} className="reveal group relative flex min-h-52 flex-col justify-between overflow-hidden rounded-[var(--radius-card)] bg-gradient-to-br from-brand-500 to-brand-700 p-6 text-white transition hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]">
                  <MapPin className="size-7 text-white/70" />
                  <div>
                    <h3 className="text-3xl font-black uppercase">{d.name}</h3>
                    <p className="mt-1 text-white/80">{d.province}</p>
                    <p className="mt-4 flex items-center justify-between text-sm font-semibold">
                      <span>{d.tourCount} {d.tourCount === 1 ? 'excursión' : 'excursiones'} · desde {formatMoney(d.fromPrice)}</span>
                      <ArrowRight className="size-5 transition group-hover:translate-x-1" />
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
