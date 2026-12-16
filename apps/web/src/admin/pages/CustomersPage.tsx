import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, MessageCircle, Plus, ShieldCheck, ShieldOff, Sparkles } from 'lucide-react';
import { BOOKING_STATUS, CUSTOMER_SEGMENTS, OPPORTUNITY_STAGES, type BookingStatus, type CustomerSegment, type OpportunityStage } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney, whatsappLink } from '../../lib/format';
import { Badge, ErrorState } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { Card, DataTable, FilterSelect, FormError, Kpi, Modal, PageTitle, Pagination, SearchInput, Spinner, useForm, useList, useToast } from '../ui';
import { bookingTone } from './BookingsPage';
import { InteractionTimeline, TaskFormButton, TaskList, dateTime, stageTone, type Interaction, type Task } from '../crm/shared';

interface Stats { bookings: number; gross: number; collected: number; trips: number; lastTrip: string | null; nextTrip: string | null }
interface CustomerRow {
  id: string; firstName: string; lastName: string; email: string; phone: string; segment: CustomerSegment; marketingConsent: boolean; unsubscribedAt: string | null; isDemo: boolean; createdAt: string; userId: string | null; stats: Stats | null;
}
interface CustomerDetail extends Omit<CustomerRow, 'stats'> {
  documentId: string | null; birthDate: string | null; notes: string | null; preferences: { text?: string } | null; consentAt: string | null; consentSource: string | null; referralCode: string;
  referredBy: { id: string; firstName: string; lastName: string } | null; _count: { referrals: number };
  bookings: { id: string; code: string; status: BookingStatus; total: number; amountPaid: number; adults: number; children: number; createdAt: string; coupon: { code: string } | null; tourDate: { startDate: string; tour: { id: string; name: string } } }[];
  interactions?: Interaction[]; tasks?: Task[];
  opportunities?: { id: string; title: string; stage: OpportunityStage; value: number | null }[];
}

const segmentTone: Record<CustomerSegment, 'muted' | 'brand' | 'green' | 'dark'> = { NEW: 'muted', FREQUENT: 'green', VIP: 'brand', INACTIVE: 'muted', POTENTIAL: 'dark' };
const hasConsent = (c: { marketingConsent: boolean; unsubscribedAt: string | null }) => c.marketingConsent && !c.unsubscribedAt;
const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ''); return d.length === 10 ? `1${d}` : d; };

export function CustomersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const [consent, setConsent] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const list = useList<CustomerRow>('/admin/customers', { q, segment, consent, page, pageSize: 25 });
  return (
    <>
      <PageTitle
        title="Clientes"
        subtitle="Historial de compras, preferencias, interacciones y consentimiento de cada cliente."
        actions={can('customers.write') && <Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" />Agregar cliente</Button>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Nombre, correo, teléfono o cédula" />
        <FilterSelect label="Segmento" value={segment} onChange={(v) => { setSegment(v); setPage(1); }} options={Object.entries(CUSTOMER_SEGMENTS)} />
        <FilterSelect label="Promociones" value={consent} onChange={(v) => { setConsent(v); setPage(1); }} options={[['yes', 'Acepta promociones'], ['no', 'No acepta / dado de baja']]} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onRowClick={(c) => navigate(`/admin/clientes/${c.id}`)}
        empty="No hay clientes con esos filtros."
        columns={[
          { header: 'Cliente', cell: (c) => <div><p className="font-semibold">{c.firstName} {c.lastName} {c.isDemo && <Badge tone="muted">Demo</Badge>}</p><p className="text-xs text-ink/50 dark:text-white/50">{c.email} · {c.phone}</p></div> },
          { header: 'Segmento', cell: (c) => <Badge tone={segmentTone[c.segment]}>{CUSTOMER_SEGMENTS[c.segment]}</Badge> },
          { header: 'Reservas', cell: (c) => c.stats?.bookings ?? 0, className: 'text-right' },
          { header: 'Vendido', cell: (c) => formatMoney(c.stats?.gross ?? 0), className: 'text-right tabular-nums' },
          { header: 'Cobrado', cell: (c) => formatMoney(c.stats?.collected ?? 0), className: 'text-right tabular-nums' },
          { header: 'Último viaje', cell: (c) => (c.stats?.lastTrip ? formatDate(c.stats.lastTrip, { day: 'numeric', month: 'short', year: 'numeric' }) : '—') },
          { header: 'Promociones', cell: (c) => (hasConsent(c) ? <Badge tone="green">Sí</Badge> : <Badge tone="muted">No</Badge>) },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <CustomerFormModal open={creating} onClose={() => setCreating(false)} customer={null} onSaved={(id) => navigate(`/admin/clientes/${id}`)} />
    </>
  );
}

function CustomerFormModal({ open, onClose, customer, onSaved }: { open: boolean; onClose: () => void; customer: CustomerDetail | null; onSaved: (id: string) => void }) {
  const toast = useToast();
  const empty = () => ({
    firstName: customer?.firstName ?? '', lastName: customer?.lastName ?? '', email: customer?.email ?? '', phone: customer?.phone ?? '',
    documentId: customer?.documentId ?? '', birthDate: customer?.birthDate?.slice(0, 10) ?? '', segment: customer?.segment ?? 'NEW',
    preferences: customer?.preferences?.text ?? '', notes: customer?.notes ?? '',
  });
  const f = useForm(empty());
  useEffect(() => { if (open) f.setValues(empty()); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    const r = await authApi<{ item: { id: string } }>(customer ? `/admin/customers/${customer.id}` : '/admin/customers', { method: customer ? 'PUT' : 'POST', json: v });
    toast(customer ? 'Cliente actualizado' : 'Cliente creado');
    onClose();
    onSaved(r.item.id);
  });
  return (
    <Modal open={open} onClose={onClose} wide title={customer ? 'Editar cliente' : 'Nuevo cliente'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
      <FormError message={f.formError} />
      {!customer && <p className="mb-4 text-sm text-ink/60 dark:text-white/60">El cliente se crea sin permiso para promociones. Si lo autoriza, regístralo después en su ficha con la evidencia.</p>}
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Nombre" {...f.field('firstName')} />
        <TextInput label="Apellido" {...f.field('lastName')} />
        <TextInput label="Correo" type="email" {...f.field('email')} />
        <TextInput label="Teléfono / WhatsApp" type="tel" {...f.field('phone')} />
        <TextInput label="Cédula o pasaporte" optional {...f.field('documentId')} />
        <TextInput label="Fecha de nacimiento" type="date" optional {...f.field('birthDate')} />
        <SelectInput label="Segmento" {...f.field('segment')}>{Object.entries(CUSTOMER_SEGMENTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
        <div className="sm:col-span-2"><TextArea label="Preferencias" optional hint="Destinos favoritos, alergias, si viaja con niños…" className="min-h-16" {...f.field('preferences')} /></div>
        <div className="sm:col-span-2"><TextArea label="Notas internas" optional className="min-h-16" {...f.field('notes')} /></div>
      </form>
    </Modal>
  );
}

function ConsentCard({ c, onChanged }: { c: CustomerDetail; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const [granting, setGranting] = useState(false);
  const f = useForm({ source: '' });
  const on = hasConsent(c);
  const revoke = async () => {
    try {
      await authApi(`/admin/customers/${c.id}/consent`, { method: 'PATCH', json: { marketingConsent: false } });
      toast('Baja de promociones registrada');
      onChanged();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const grant = f.submit(async (v) => {
    await authApi(`/admin/customers/${c.id}/consent`, { method: 'PATCH', json: { marketingConsent: true, source: v.source } });
    setGranting(false);
    toast('Consentimiento registrado');
    onChanged();
  });
  return (
    <Card title="Promociones y consentimiento">
      <p className="flex items-center gap-2 font-semibold">
        {on ? <ShieldCheck className="size-5 text-jungle-600" /> : <ShieldOff className="size-5 text-ink/40 dark:text-white/40" />}
        {on ? 'Acepta recibir promociones' : c.unsubscribedAt ? 'Se dio de baja de promociones' : 'No ha autorizado promociones'}
      </p>
      <p className="mt-1 text-sm text-ink/60 dark:text-white/60">
        {on && c.consentAt && <>Desde el {dateTime(c.consentAt)}{c.consentSource ? ` · ${c.consentSource}` : ''}.</>}
        {!on && c.unsubscribedAt && <>Baja el {dateTime(c.unsubscribedAt)}.</>}
        {!on && ' Solo recibe mensajes de sus reservas.'}
      </p>
      {can('customers.write') && (
        <div className="mt-3">
          {on ? (
            <Button size="sm" variant="ghost" onClick={revoke}>Registrar baja</Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => { f.setValues({ source: '' }); setGranting(true); }}>Registrar consentimiento</Button>
          )}
        </div>
      )}
      <Modal open={granting} onClose={() => setGranting(false)} title="Registrar consentimiento" footer={<><Button variant="ghost" onClick={() => setGranting(false)}>Cancelar</Button><Button loading={f.saving} onClick={() => grant()}>Registrar</Button></>}>
        <FormError message={f.formError} />
        <p className="mb-3 text-sm text-ink/60 dark:text-white/60">Solo si el cliente pidió o aceptó expresamente recibir promociones. Anota cómo y cuándo; queda en la bitácora.</p>
        <TextArea label="Evidencia" placeholder="Pidió por WhatsApp el 12/01 que le avisemos de nuevas salidas" className="min-h-20" {...f.field('source')} />
      </Modal>
    </Card>
  );
}

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const d = useAsync(() => authApi<{ customer: CustomerDetail; stats: Stats; loyaltyPoints: number; suggestion: { segment: CustomerSegment; reason: string } | null }>(`/admin/customers/${id}`), [id]);
  if (d.error) return <ErrorState message={d.error.message} onRetry={d.reload} />;
  if (!d.data) return <div className="grid place-items-center py-20"><Spinner /></div>;
  const { customer: c, stats, loyaltyPoints, suggestion } = d.data;
  const pending = stats.gross - stats.collected;
  const applySuggestion = async () => {
    if (!suggestion) return;
    try {
      await authApi(`/admin/customers/${c.id}`, { method: 'PUT', json: { firstName: c.firstName, lastName: c.lastName, email: c.email, phone: c.phone, documentId: c.documentId ?? '', birthDate: c.birthDate?.slice(0, 10) ?? '', segment: suggestion.segment, preferences: c.preferences?.text ?? '', notes: c.notes ?? '' } });
      toast('Segmento actualizado');
      d.reload();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <>
      <Link to="/admin/clientes" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-ink/60 hover:text-ink dark:text-white/60 dark:hover:text-white"><ArrowLeft className="size-4" />Clientes</Link>
      <PageTitle
        title={`${c.firstName} ${c.lastName}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={segmentTone[c.segment]}>{CUSTOMER_SEGMENTS[c.segment]}</Badge>{c.isDemo && <Badge tone="muted">Demo</Badge>}{c.email} · {c.phone}{c.userId && ' · Tiene cuenta web'}</span>}
        actions={
          <>
            <a className="inline-flex h-9 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm font-semibold hover:bg-ink/5 dark:border-white/15 dark:hover:bg-white/10" href={whatsappLink(waNumber(c.phone), `Hola ${c.firstName}, te saluda EntoursRD.`)} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />WhatsApp</a>
            {can('customers.write') && <Button size="sm" onClick={() => setEditing(true)}>Editar</Button>}
          </>
        }
      />
      {suggestion && can('customers.write') && (
        <p className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm dark:bg-white/5">
          <Sparkles className="size-4 text-brand-600" />Sugerencia: pasar a <strong>{CUSTOMER_SEGMENTS[suggestion.segment]}</strong>. {suggestion.reason}
          <Button size="sm" variant="ghost" onClick={applySuggestion}>Aplicar</Button>
        </p>
      )}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Reservas" value={stats.bookings} hint={`${stats.trips} viajes realizados`} />
        <Kpi label="Vendido" value={formatMoney(stats.gross)} hint="Reservas no canceladas" />
        <Kpi label="Cobrado" value={formatMoney(stats.collected)} tone="good" hint="Pagos confirmados" />
        <Kpi label="Por cobrar" value={formatMoney(pending)} tone={pending > 0 ? 'brand' : 'default'} />
        <Kpi label="Puntos" value={loyaltyPoints} hint={stats.nextTrip ? `Próximo viaje: ${formatDate(stats.nextTrip)}` : stats.lastTrip ? `Último viaje: ${formatDate(stats.lastTrip, { day: 'numeric', month: 'short', year: 'numeric' })}` : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card title="Historial de reservas">
            <DataTable
              rows={c.bookings}
              empty="Todavía no ha reservado."
              onRowClick={can('bookings.read') ? (b) => navigate(`/admin/reservas?id=${b.id}`) : undefined}
              columns={[
                { header: 'Código', cell: (b) => <span className="font-mono text-xs">{b.code}</span> },
                { header: 'Tour', cell: (b) => <div><p className="font-semibold">{b.tourDate.tour.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{formatDate(b.tourDate.startDate, { day: 'numeric', month: 'short', year: 'numeric' })} · {b.adults + b.children} pers.{b.coupon ? ` · ${b.coupon.code}` : ''}</p></div> },
                { header: 'Estado', cell: (b) => <Badge tone={bookingTone[b.status]}>{BOOKING_STATUS[b.status]}</Badge> },
                { header: 'Total', cell: (b) => formatMoney(b.total), className: 'text-right tabular-nums' },
                { header: 'Pagado', cell: (b) => formatMoney(b.amountPaid), className: 'text-right tabular-nums' },
              ]}
            />
          </Card>
          {c.interactions && (
            <Card title="Interacciones">
              <InteractionTimeline items={c.interactions} link={{ customerId: c.id }} onAdded={d.reload} />
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <ConsentCard c={c} onChanged={d.reload} />
          {c.tasks && (
            <Card title="Seguimientos" actions={<TaskFormButton link={{ customerId: c.id }} onSaved={d.reload} label="Agregar" />}>
              <TaskList items={c.tasks} onChanged={d.reload} />
            </Card>
          )}
          {c.opportunities && (
            <Card title="Oportunidades">
              {c.opportunities.length === 0 ? <p className="text-sm text-ink/50 dark:text-white/50">Ninguna.</p> : (
                <ul className="space-y-2">
                  {c.opportunities.map((o) => (
                    <li key={o.id}><Link to={`/admin/crm?op=${o.id}`} className="flex items-center justify-between gap-2 text-sm hover:underline"><span>{o.title}</span><Badge tone={stageTone[o.stage]}>{OPPORTUNITY_STAGES[o.stage]}</Badge></Link></li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title="Datos">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-ink/50 dark:text-white/50">Documento</dt><dd>{c.documentId ?? '—'}</dd>
              <dt className="text-ink/50 dark:text-white/50">Nacimiento</dt><dd>{c.birthDate ? formatDate(c.birthDate, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</dd>
              <dt className="text-ink/50 dark:text-white/50">Cliente desde</dt><dd>{formatDate(c.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
              <dt className="text-ink/50 dark:text-white/50">Código referido</dt><dd className="font-mono text-xs">{c.referralCode}</dd>
              <dt className="text-ink/50 dark:text-white/50">Referido por</dt><dd>{c.referredBy ? <Link className="underline" to={`/admin/clientes/${c.referredBy.id}`}>{c.referredBy.firstName} {c.referredBy.lastName}</Link> : '—'}</dd>
              <dt className="text-ink/50 dark:text-white/50">Ha referido</dt><dd>{c._count.referrals}</dd>
            </dl>
            {c.preferences?.text && <><p className="mt-3 text-xs font-semibold uppercase text-ink/50 dark:text-white/50">Preferencias</p><p className="whitespace-pre-line text-sm">{c.preferences.text}</p></>}
            {c.notes && <><p className="mt-3 text-xs font-semibold uppercase text-ink/50 dark:text-white/50">Notas internas</p><p className="whitespace-pre-line text-sm">{c.notes}</p></>}
          </Card>
        </div>
      </div>
      <CustomerFormModal open={editing} onClose={() => setEditing(false)} customer={c} onSaved={() => d.reload()} />
    </>
  );
}
