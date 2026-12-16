/** Moderación de opiniones de clientes: solo las aprobadas se muestran en la web. */
import { useState } from 'react';
import { Link } from 'react-router';
import { Check, Star, X } from 'lucide-react';
import { authApi, useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { Card, PageTitle, Pagination, Spinner, Tabs, useList, useToast } from '../ui';

type Status = 'PENDING' | 'APPROVED' | 'REJECTED';
interface Review {
  id: string;
  rating: number;
  comment: string;
  authorName: string;
  status: Status;
  createdAt: string;
  tour: { name: string; slug: string };
  customer: { id: string; firstName: string; lastName: string } | null;
  booking: { code: string } | null;
}

export function ReviewsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState<Status>('PENDING');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useList<Review>('/admin/reviews', { status, page });
  const pending = (data as unknown as { pending?: number } | undefined)?.pending;
  const writable = can('customers.write');

  const moderate = async (id: string, next: 'APPROVED' | 'REJECTED') => {
    try {
      await authApi(`/admin/reviews/${id}`, { method: 'PATCH', json: { status: next } });
      toast(next === 'APPROVED' ? 'Opinión publicada en la web.' : 'Opinión rechazada: no se publica.');
      reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <>
      <PageTitle title="Opiniones" subtitle="Los clientes opinan desde Mi cuenta después de un viaje completado. Nada se publica sin aprobación." />
      <Tabs
        tabs={[
          { key: 'PENDING', label: `Por revisar${pending ? ` (${pending})` : ''}` },
          { key: 'APPROVED', label: 'Publicadas' },
          { key: 'REJECTED', label: 'Rechazadas' },
        ]}
        value={status}
        onChange={(s) => { setStatus(s); setPage(1); }}
      />
      <div className="mt-4 space-y-3">
        {error && <Card><p className="text-red-600">{error.message} <button className="underline" onClick={reload}>Reintentar</button></p></Card>}
        {!data && loading && <div className="grid place-items-center py-16"><Spinner /></div>}
        {data && !data.items.length && <Card><p className="py-6 text-center text-ink/55 dark:text-white/55">No hay opiniones en esta lista.</p></Card>}
        {data?.items.map((r) => (
          <Card key={r.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1" aria-label={`${r.rating} de 5 estrellas`}>
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`size-4 ${n <= r.rating ? 'fill-brand-500 text-brand-500' : 'text-ink/20 dark:text-white/20'}`} />)}
                  <span className="ml-2 text-sm font-semibold">{r.tour.name}</span>
                </p>
                <p className="mt-2 whitespace-pre-line">{r.comment}</p>
                <p className="mt-2 text-sm text-ink/55 dark:text-white/55">
                  Se publica como <strong>{r.authorName}</strong> · {formatDate(r.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}
                  {r.booking && <> · reserva <span className="font-mono">{r.booking.code}</span></>}
                  {r.customer && <> · <Link to={`/admin/clientes/${r.customer.id}`} className="underline">ver cliente</Link></>}
                </p>
              </div>
              {writable && (
                <div className="flex gap-2">
                  {r.status !== 'APPROVED' && <Button size="sm" onClick={() => moderate(r.id, 'APPROVED')}><Check className="size-4" />Publicar</Button>}
                  {r.status !== 'REJECTED' && <Button size="sm" variant="ghost" onClick={() => moderate(r.id, 'REJECTED')}><X className="size-4" />Rechazar</Button>}
                </div>
              )}
            </div>
          </Card>
        ))}
        {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
    </>
  );
}
