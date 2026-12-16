import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { SlidersHorizontal, X, SearchX } from 'lucide-react';
import { TOUR_CATEGORIES, TOUR_CATEGORY_KEYS } from '@entours/shared/constants';
import { api, toQuery } from '../lib/api';
import type { Destination, TourCard as TourCardT } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { Seo } from '../components/layout/Seo';
import { TourCard, TourCardSkeleton } from '../components/tours/TourCard';
import { EmptyState, ErrorState } from '../components/ui/misc';
import { Button } from '../components/ui/Button';

const FILTER_KEYS = ['q', 'destination', 'category', 'minPrice', 'maxPrice', 'from', 'to', 'duration', 'available', 'sort'] as const;

export function ToursPage() {
  const [params, setParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])) as Record<(typeof FILTER_KEYS)[number], string>;
  const key = FILTER_KEYS.map((k) => filters[k]).join('|');

  const tours = useAsync(() => api<{ items: TourCardT[] }>(`/tours${toQuery(filters)}`), [key]);
  const destinations = useAsync(() => api<{ items: Destination[] }>('/destinations'), []);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const activeCount = FILTER_KEYS.filter((k) => k !== 'sort' && filters[k]).length;
  const category = filters.category as keyof typeof TOUR_CATEGORIES;

  const input = 'w-full rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15';
  const label = 'mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink/50';

  const filterPanel = (
    <div className="space-y-6">
      <div>
        <label className={label} htmlFor="f-q">Buscar</label>
        <input id="f-q" className={input} placeholder="Saona, cascada, playa…" defaultValue={filters.q} onKeyDown={(e) => e.key === 'Enter' && set('q', e.currentTarget.value)} onBlur={(e) => set('q', e.target.value)} />
      </div>
      <div>
        <label className={label} htmlFor="f-dest">Destino</label>
        <select id="f-dest" className={input} value={filters.destination} onChange={(e) => set('destination', e.target.value)}>
          <option value="">Todos</option>
          {(destinations.data?.items ?? []).map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className={label}>Categoría</legend>
        <div className="flex flex-wrap gap-2">
          {TOUR_CATEGORY_KEYS.map((k) => (
            <button key={k} type="button" onClick={() => set('category', filters.category === k ? '' : k)} aria-pressed={filters.category === k}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${filters.category === k ? 'bg-brand-500 text-white' : 'bg-sand text-ink/70 hover:bg-brand-50 hover:text-brand-700'}`}>
              {TOUR_CATEGORIES[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={label}>Precio por persona (RD$)</legend>
        <div className="flex items-center gap-2">
          <input type="number" min={0} step={100} aria-label="Precio mínimo" placeholder="Mín." className={input} defaultValue={filters.minPrice} onBlur={(e) => set('minPrice', e.target.value)} />
          <span className="text-ink/40">–</span>
          <input type="number" min={0} step={100} aria-label="Precio máximo" placeholder="Máx." className={input} defaultValue={filters.maxPrice} onBlur={(e) => set('maxPrice', e.target.value)} />
        </div>
      </fieldset>
      <fieldset>
        <legend className={label}>Fecha</legend>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" aria-label="Desde" className={input} value={filters.from} onChange={(e) => set('from', e.target.value)} />
          <input type="date" aria-label="Hasta" className={input} value={filters.to} onChange={(e) => set('to', e.target.value)} />
        </div>
      </fieldset>
      <div>
        <label className={label} htmlFor="f-dur">Duración</label>
        <select id="f-dur" className={input} value={filters.duration} onChange={(e) => set('duration', e.target.value)}>
          <option value="">Cualquiera</option>
          <option value="1">1 día (full day)</option>
          <option value="2+">2 días o más</option>
        </select>
      </div>
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-sand px-4 py-3 text-sm font-semibold">
        Solo con cupos disponibles
        <input type="checkbox" className="size-5 accent-brand-500" checked={filters.available === 'true'} onChange={(e) => set('available', e.target.checked ? 'true' : '')} />
      </label>
      {activeCount > 0 && (
        <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600">
          <X className="size-4" /> Limpiar filtros
        </button>
      )}
    </div>
  );

  return (
    <>
      <Seo
        title={category && TOUR_CATEGORIES[category] ? `Excursiones de ${TOUR_CATEGORIES[category].toLowerCase()} en República Dominicana` : 'Tours y excursiones en República Dominicana'}
        description="Catálogo de excursiones todo incluido desde Santo Domingo: playas, montañas, ríos, camping y aventuras. Filtra por destino, precio y fecha."
      />
      <section className="bg-ink pb-14 pt-12 text-white">
        <div className="container-page">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand-400">Catálogo</p>
          <h1 className="mt-3 text-4xl font-black uppercase sm:text-6xl">Excursiones</h1>
          <p className="mt-4 max-w-xl text-white/65">Todas incluyen transporte desde Santo Domingo, comidas y la mejor vibra.</p>
        </div>
      </section>
      <div className="container-page grid gap-10 py-10 lg:grid-cols-[17rem_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-[var(--radius-card)] border border-ink/10 bg-white p-6">{filterPanel}</div>
        </aside>
        <div>
          <div className="mb-6 flex items-center justify-between gap-4">
            <p className="text-sm text-ink/60" aria-live="polite">
              {tours.loading ? 'Buscando…' : `${tours.data?.items.length ?? 0} excursiones`}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setShowFilters(true)}>
                <SlidersHorizontal className="size-4" /> Filtros {activeCount > 0 && `(${activeCount})`}
              </Button>
              <select aria-label="Ordenar" className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm font-semibold" value={filters.sort} onChange={(e) => set('sort', e.target.value)}>
                <option value="">Recomendadas</option>
                <option value="date">Próxima salida</option>
                <option value="price_asc">Precio: menor a mayor</option>
                <option value="price_desc">Precio: mayor a menor</option>
                <option value="name">Nombre</option>
              </select>
            </div>
          </div>
          {tours.error ? (
            <ErrorState message={tours.error.message} onRetry={tours.reload} />
          ) : tours.loading ? (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <TourCardSkeleton key={i} />)}</div>
          ) : tours.data!.items.length === 0 ? (
            <EmptyState icon={<SearchX className="size-8" />} title="No encontramos excursiones con esos filtros" action={<Button variant="outline" onClick={() => setParams(new URLSearchParams())}>Ver todas las excursiones</Button>}>
              Prueba con otras fechas o quita algún filtro.
            </EmptyState>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{tours.data!.items.map((t, i) => <TourCard key={t.id} tour={t} index={i} />)}</div>
          )}
        </div>
      </div>
      {showFilters && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Filtros">
          <div className="animate-fade absolute inset-0 bg-ink/50" onClick={() => setShowFilters(false)} />
          <div className="animate-rise absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-6">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-2xl font-black">Filtros</h2>
              <button onClick={() => setShowFilters(false)} aria-label="Cerrar filtros" className="grid size-10 place-items-center rounded-full bg-sand"><X className="size-5" /></button>
            </div>
            {filterPanel}
            <Button className="mt-8 w-full" size="lg" onClick={() => setShowFilters(false)}>Ver {tours.data?.items.length ?? ''} resultados</Button>
          </div>
        </div>
      )}
    </>
  );
}
