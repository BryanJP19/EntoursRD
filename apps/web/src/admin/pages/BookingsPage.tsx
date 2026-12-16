import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { MessageCircle, CheckCircle2, Flag, XCircle, CalendarClock, BadgeDollarSign } from 'lucide-react';
import { BOOKING_STATUS, PAYMENT_METHODS, BOOKING_TYPES, type BookingStatus, type PaymentMethod } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney, whatsappLink } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { DataTable, FilterSelect, FormError, Modal, PageTitle, Pagination, SearchInput, Spinner, useForm, useList, useToast } from '../ui';

interface BookingRow {
  id: string; code: string; status: BookingStatus; total: number; amountPaid: number; adults: number; children: number; createdAt: string;
  customer: { firstName: string; lastName: string; email: string; phone: string };
  tourDate: { startDate: string; tour: { name: string } };
}

interface BookingDetail {
  id: string; code: string; status: BookingStatus; type: keyof typeof BOOKING_TYPES; source: string; adults: number; children: number; companyName: string | null;
  subtotal: number; addonsTotal: number; discount: number; total: number; amountPaid: number; balance: number; paymentPlan: string; paymentMethod: PaymentMethod;
  coupon: string | null; notes: string | null; cancellationReason: string | null; createdAt: string;
  customer: { firstName: string; lastName: string; email: string; phone: string };
  tour: { id: string; name: string };
  tourDate: { id: string; startDate: string; departureTime: string | null };
  participants: { id: string; fullName: string; type: string }[];
  addons: { name: string; quantity: number; total: number }[];
  payments: { id: string; amount: number; method: PaymentMethod; status: string; receivedAt: string; reference?: string | null }[];
}

export const bookingTone: Record<BookingStatus, 'muted' | 'brand' | 'green' | 'red' | 'dark'> = { PENDING: 'brand', CONFIRMED: 'green', PARTIALLY_PAID: 'brand', PAID: 'green', CANCELLED: 'red', COMPLETED: 'dark' };

export function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useList<BookingRow>('/admin/bookings', { q, status, page, pageSize: 25 });
  const openId = params.get('id');
  const open = (id: string | null) => setParams((p) => { if (id) p.set('id', id); else p.delete('id'); return p; }, { replace: true });

  return (
    <>
      <PageTitle title="Reservas" subtitle="Todas las reservas, pagos y cambios. Las reservas pendientes no cuentan como dinero recibido." />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Código, nombre, correo o teléfono" />
        <FilterSelect label="Estado" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={Object.entries(BOOKING_STATUS)} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onRowClick={(b) => open(b.id)}
        empty="No hay reservas con esos filtros."
        columns={[
          { header: 'Código', cell: (b) => <span className="font-mono font-semibold">{b.code}</span> },
          { header: 'Cliente', cell: (b) => <div><p className="font-semibold">{b.customer.firstName} {b.customer.lastName}</p><p className="text-xs text-ink/50 dark:text-white/50">{b.customer.phone}</p></div> },
          { header: 'Tour', cell: (b) => <div><p>{b.tourDate.tour.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{formatDate(b.tourDate.startDate)} · {b.adults + b.children} pers.</p></div> },
          { header: 'Estado', cell: (b) => <Badge tone={bookingTone[b.status]}>{BOOKING_STATUS[b.status]}</Badge> },
          { header: 'Total', cell: (b) => formatMoney(b.total), className: 'text-right tabular-nums' },
          { header: 'Saldo', cell: (b) => (b.status === 'CANCELLED' ? '—' : <span className={b.total - b.amountPaid > 0 ? 'text-brand-700 dark:text-brand-300' : ''}>{formatMoney(b.total - b.amountPaid)}</span>), className: 'text-right tabular-nums' },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <BookingModal id={openId} onClose={() => open(null)} onChanged={list.reload} />
    </>
  );
}

type Action = 'payment' | 'cancel' | 'reschedule' | null;

export function BookingModal({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const [b, setB] = useState<BookingDetail | null>(null);
  const [action, setAction] = useState<Action>(null);
  const detail = useAsync(() => (id ? authApi<{ booking: BookingDetail }>(`/admin/bookings/${id}`).then((r) => r.booking) : Promise.resolve(null)), [id]);
  useEffect(() => { setB(detail.data); setAction(null); }, [detail.data]);

  const act = async (path: string, json?: unknown, msg = 'Reserva actualizada') => {
    try {
      const r = await authApi<{ booking: BookingDetail }>(`/admin/bookings/${b!.id}/${path}`, { method: 'POST', json: json ?? {} });
      setB(r.booking);
      setAction(null);
      onChanged();
      toast(msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo completar la acción.', 'error');
      throw e;
    }
  };

  const closed = b?.status === 'CANCELLED' || b?.status === 'COMPLETED';
  return (
    <Modal open={!!id} onClose={onClose} title={b ? `Reserva ${b.code}` : 'Reserva'} wide>
      {!b ? (
        detail.error ? <p className="text-red-600">{detail.error.message}</p> : <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={bookingTone[b.status]}>{BOOKING_STATUS[b.status]}</Badge>
            <Badge tone="muted">{BOOKING_TYPES[b.type]}</Badge>
            <span className="text-xs text-ink/50 dark:text-white/50">Creada {formatDate(b.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })} · origen {b.source === 'WEB' ? 'web' : 'panel'}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className="rounded-xl bg-sand p-4 dark:bg-white/5">
              <h3 className="mb-1 font-bold">{b.customer.firstName} {b.customer.lastName}</h3>
              <p>{b.customer.email}</p>
              <p>{b.customer.phone}</p>
              {b.companyName && <p>Empresa: {b.companyName}</p>}
              <a className="mt-2 inline-flex items-center gap-1 font-semibold text-jungle-600 dark:text-jungle-100" target="_blank" rel="noreferrer" href={whatsappLink(b.customer.phone.replace(/\D/g, '').replace(/^(8[024]9)/, '1$1'), `Hola ${b.customer.firstName}, te escribimos de EntoursRD sobre tu reserva ${b.code}.`)}>
                <MessageCircle className="size-4" />Escribir por WhatsApp
              </a>
            </section>
            <section className="rounded-xl bg-sand p-4 dark:bg-white/5">
              <h3 className="mb-1 font-bold">{b.tour.name}</h3>
              <p>{formatDate(b.tourDate.startDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{b.tourDate.departureTime ? ` · ${b.tourDate.departureTime}` : ''}</p>
              <p>{b.adults} adulto(s){b.children ? `, ${b.children} niño(s)` : ''}</p>
              {b.addons.map((a) => <p key={a.name}>+ {a.name} ×{a.quantity} ({formatMoney(a.total)})</p>)}
            </section>
          </div>

          <section>
            <h3 className="mb-2 font-bold">Pagos</h3>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-ink/8 p-3 dark:border-white/10"><dt className="text-xs text-ink/55 dark:text-white/55">Total</dt><dd className="font-bold tabular-nums">{formatMoney(b.total)}</dd>{b.discount > 0 && <dd className="text-xs text-ink/50 dark:text-white/50">Desc. {formatMoney(b.discount)}{b.coupon ? ` (${b.coupon})` : ''}</dd>}</div>
              <div className="rounded-xl border border-ink/8 p-3 dark:border-white/10"><dt className="text-xs text-ink/55 dark:text-white/55">Cobrado</dt><dd className="font-bold tabular-nums text-jungle-600 dark:text-jungle-100">{formatMoney(b.amountPaid)}</dd></div>
              <div className="rounded-xl border border-ink/8 p-3 dark:border-white/10"><dt className="text-xs text-ink/55 dark:text-white/55">Saldo</dt><dd className="font-bold tabular-nums text-brand-700 dark:text-brand-300">{formatMoney(b.balance)}</dd></div>
            </dl>
            {b.payments.length > 0 && (
              <ul className="mt-3 divide-y divide-ink/5 dark:divide-white/5">
                {b.payments.map((p) => (
                  <li key={p.id} className="flex justify-between py-2">
                    <span>{formatDate(p.receivedAt, { day: 'numeric', month: 'short' })} · {PAYMENT_METHODS[p.method].label}{p.reference ? ` · ref. ${p.reference}` : ''}</span>
                    <span className="font-semibold tabular-nums">{formatMoney(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="mb-2 font-bold">Participantes</h3>
            <ol className="grid gap-1 sm:grid-cols-2">{b.participants.map((p, i) => <li key={p.id}>{i + 1}. {p.fullName} <span className="text-xs text-ink/50 dark:text-white/50">{p.type === 'CHILD' ? 'niño' : 'adulto'}</span></li>)}</ol>
          </section>
          {b.notes && <p className="rounded-xl bg-brand-50 p-3 dark:bg-brand-500/10"><b>Notas del cliente:</b> {b.notes}</p>}
          {b.cancellationReason && <p className="rounded-xl bg-red-50 p-3 text-red-700 dark:bg-red-500/10 dark:text-red-300"><b>Motivo de cancelación:</b> {b.cancellationReason}</p>}

          {!closed && (
            <div className="flex flex-wrap gap-2 border-t border-ink/8 pt-4 dark:border-white/10">
              {can('payments.write') && b.balance > 0 && <Button size="sm" onClick={() => setAction('payment')}><BadgeDollarSign className="size-4" />Registrar pago</Button>}
              {can('bookings.write') && b.status === 'PENDING' && <Button size="sm" variant="outline" onClick={() => act('confirm', undefined, 'Reserva confirmada').catch(() => undefined)}><CheckCircle2 className="size-4" />Confirmar sin pago</Button>}
              {can('bookings.write') && <Button size="sm" variant="outline" onClick={() => setAction('reschedule')}><CalendarClock className="size-4" />Cambiar fecha</Button>}
              {can('bookings.write') && new Date(b.tourDate.startDate) <= new Date() && <Button size="sm" variant="outline" onClick={() => act('complete', undefined, 'Reserva completada').catch(() => undefined)}><Flag className="size-4" />Marcar completada</Button>}
              {can('bookings.write') && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setAction('cancel')}><XCircle className="size-4" />Cancelar reserva</Button>}
            </div>
          )}
          {action === 'payment' && <PaymentForm balance={b.balance} onCancel={() => setAction(null)} onSubmit={(v) => act('payments', v, 'Pago registrado')} />}
          {action === 'cancel' && <CancelForm onCancel={() => setAction(null)} onSubmit={(reason) => act('cancel', { reason }, 'Reserva cancelada')} />}
          {action === 'reschedule' && <RescheduleForm tourId={b.tour.id} current={b.tourDate.id} seats={b.adults + b.children} onCancel={() => setAction(null)} onSubmit={(tourDateId) => act('reschedule', { tourDateId }, 'Fecha cambiada')} />}
        </div>
      )}
    </Modal>
  );
}

function PaymentForm({ balance, onCancel, onSubmit }: { balance: number; onCancel: () => void; onSubmit: (v: unknown) => Promise<unknown> }) {
  const f = useForm({ amount: String(balance), method: 'TRANSFER', reference: '', notes: '' });
  const save = f.submit((v) => onSubmit({ ...v, amount: Number(v.amount), reference: v.reference || undefined, notes: v.notes || undefined }));
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-brand-200 p-4 dark:border-brand-500/30">
      <h3 className="font-bold">Registrar pago recibido</h3>
      <p className="text-xs text-ink/55 dark:text-white/55">Registra solo dinero que ya entró (transferencia verificada, efectivo recibido…). Las pasarelas de tarjeta aún no están conectadas.</p>
      <FormError message={f.formError} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextInput label="Monto" type="number" min={1} max={balance} step="0.01" {...f.field('amount')} />
        <SelectInput label="Método" {...f.field('method')}>{Object.entries(PAYMENT_METHODS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</SelectInput>
        <TextInput label="Referencia" optional placeholder="No. de transferencia" {...f.field('reference')} />
      </div>
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={onCancel}>Volver</Button><Button type="submit" size="sm" loading={f.saving}>Guardar pago</Button></div>
    </form>
  );
}

function CancelForm({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (reason: string) => Promise<unknown> }) {
  const f = useForm({ reason: '' });
  const save = f.submit((v) => onSubmit(v.reason));
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-red-200 p-4 dark:border-red-500/30">
      <h3 className="font-bold">Cancelar reserva</h3>
      <p className="text-xs text-ink/55 dark:text-white/55">Libera los cupos. Si hubo pagos, gestiona el reembolso según la política y regístralo en Finanzas.</p>
      <FormError message={f.formError} />
      <TextArea label="Motivo" className="min-h-20" {...f.field('reason')} />
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={onCancel}>Volver</Button><Button type="submit" size="sm" className="bg-red-600 hover:bg-red-700" loading={f.saving}>Cancelar reserva</Button></div>
    </form>
  );
}

function RescheduleForm({ tourId, current, seats, onCancel, onSubmit }: { tourId: string; current: string; seats: number; onCancel: () => void; onSubmit: (id: string) => Promise<unknown> }) {
  const dates = useAsync(() => authApi<{ tour: { dates: { id: string; startDate: string; capacity: number; seatsBooked: number; status: string }[] } }>(`/admin/tours/${tourId}`).then((r) => r.tour.dates), [tourId]);
  const f = useForm({ tourDateId: '' });
  const options = (dates.data ?? []).filter((d) => d.id !== current && d.status === 'OPEN' && new Date(d.startDate) >= new Date(new Date().toDateString()));
  const save = f.submit((v) => onSubmit(v.tourDateId));
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-ink/10 p-4 dark:border-white/15">
      <h3 className="font-bold">Cambiar a otra salida del mismo tour</h3>
      <FormError message={f.formError} />
      <SelectInput label="Nueva fecha" {...f.field('tourDateId')}>
        <option value="">Elige…</option>
        {options.map((d) => <option key={d.id} value={d.id} disabled={d.capacity - d.seatsBooked < seats}>{formatDate(d.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {d.capacity - d.seatsBooked} cupos libres</option>)}
      </SelectInput>
      {!dates.loading && !options.length && <p className="text-xs text-ink/55 dark:text-white/55">No hay otras salidas abiertas. Créala primero en Tours → Salidas.</p>}
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={onCancel}>Volver</Button><Button type="submit" size="sm" loading={f.saving} disabled={!f.values.tourDateId}>Cambiar fecha</Button></div>
    </form>
  );
}
