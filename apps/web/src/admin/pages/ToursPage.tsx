import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { TOUR_STATUS, TOUR_CATEGORIES, type TourCategory } from '@entours/shared/constants';
import { useAuth } from '../../lib/auth';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge, TourImage, DemoNotice } from '../../components/ui/misc';
import { ButtonLink } from '../../components/ui/Button';
import { DataTable, FilterSelect, PageTitle, Pagination, SearchInput, useList } from '../ui';

export interface TourRow {
  id: string; name: string; slug: string; status: keyof typeof TOUR_STATUS; category: TourCategory; priceAdult: number; isDemo: boolean; isFeatured: boolean;
  destination: { name: string }; images: { url: string; alt: string }[];
  dates: { startDate: string; capacity: number; seatsBooked: number }[]; _count: { dates: number };
}

export const tourStatusTone = { DRAFT: 'muted', PUBLISHED: 'green', ARCHIVED: 'dark' } as const;

export function ToursPage() {
  const nav = useNavigate();
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useList<TourRow>('/admin/tours', { q, status, page, pageSize: 25 });
  return (
    <>
      <PageTitle title="Tours" subtitle="Catálogo, precios, salidas y rentabilidad." actions={can('tours.write') && <ButtonLink to="/admin/tours/nuevo" size="sm"><Plus className="size-4" />Nuevo tour</ButtonLink>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar por nombre o destino" />
        <FilterSelect label="Estado" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={Object.entries(TOUR_STATUS)} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onRowClick={(t) => nav(`/admin/tours/${t.id}`)}
        empty="No hay tours con esos filtros."
        columns={[
          { header: 'Tour', cell: (t) => (
            <div className="flex items-center gap-3">
              <TourImage src={t.images[0]?.url} alt="" className="size-12 shrink-0 rounded-lg" />
              <div><p className="font-semibold">{t.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{t.destination.name} · {TOUR_CATEGORIES[t.category]}</p></div>
            </div>
          ) },
          { header: 'Estado', cell: (t) => <div className="flex flex-wrap gap-1"><Badge tone={tourStatusTone[t.status]}>{TOUR_STATUS[t.status]}</Badge>{t.isDemo && <DemoNotice />}</div> },
          { header: 'Precio adulto', cell: (t) => formatMoney(t.priceAdult), className: 'tabular-nums' },
          { header: 'Próxima salida', cell: (t) => (t.dates[0] ? <span>{formatDate(t.dates[0].startDate)} <span className="text-xs text-ink/50 dark:text-white/50">· {t.dates[0].seatsBooked}/{t.dates[0].capacity}</span></span> : <span className="text-ink/40 dark:text-white/40">Sin fechas</span>) },
          { header: 'Salidas', cell: (t) => t._count.dates, className: 'text-right' },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
    </>
  );
}
