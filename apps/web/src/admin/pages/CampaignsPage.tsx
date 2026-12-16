import { useEffect, useState } from 'react';
import { Download, Plus, Users, Info } from 'lucide-react';
import { CAMPAIGN_STATUS, CAMPAIGN_TYPES, CUSTOMER_SEGMENTS, MESSAGE_CHANNELS } from '@entours/shared/constants';
import { authApi, downloadProtectedFile, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { Card, DataTable, FilterSelect, FormError, Kpi, Modal, PageTitle, Pagination, SearchInput, Spinner, useForm, useList, useToast } from '../ui';

type Status = keyof typeof CAMPAIGN_STATUS;
interface Results { bookings: number; gross: number; collected: number }
interface Campaign {
  id: string; name: string; type: keyof typeof CAMPAIGN_TYPES; channel: 'EMAIL' | 'WHATSAPP'; status: Status; targetSegment: keyof typeof CUSTOMER_SEGMENTS | null; destinationId: string | null;
  message: string | null; notes: string | null; startsAt: string | null; endsAt: string | null; destination: { name: string } | null; _count?: { coupons: number }; results?: Results;
}
interface Coupon { id: string; code: string; type: 'PERCENT' | 'FIXED'; value: number; minAmount: number | null; maxUses: number | null; usedCount: number; validFrom: string | null; validTo: string | null; isActive: boolean; tour: { name: string } | null }
interface Audience { target: number; eligible: number; excluded: number }

const statusTone: Record<Status, 'muted' | 'green' | 'brand' | 'dark'> = { DRAFT: 'muted', ACTIVE: 'green', PAUSED: 'brand', FINISHED: 'dark' };
const day = (iso: string | null) => (iso ? formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function CampaignsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Campaign | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useList<Campaign>('/admin/campaigns', { q, status, page, pageSize: 25 });
  return (
    <>
      <PageTitle
        title="Campañas"
        subtitle="Promociones por temporada, destino o segmento. Solo llegan a clientes que aceptaron recibirlas."
        actions={can('marketing.write') && <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Nueva campaña</Button>}
      />
      <p className="mb-4 flex items-start gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm dark:bg-white/5">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-600" />
        El envío por correo y WhatsApp todavía no está conectado: el sistema no manda mensajes. Puedes exportar la audiencia autorizada (con el enlace de baja de cada persona) y medir resultados con cupones de la campaña.
      </p>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} />
        <FilterSelect label="Estado" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={Object.entries(CAMPAIGN_STATUS)} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onRowClick={(c) => setOpenId(c.id)}
        empty="Todavía no hay campañas."
        columns={[
          { header: 'Campaña', cell: (c) => <div><p className="font-semibold">{c.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{CAMPAIGN_TYPES[c.type]} · {MESSAGE_CHANNELS[c.channel]}</p></div> },
          { header: 'Público', cell: (c) => [c.targetSegment ? CUSTOMER_SEGMENTS[c.targetSegment] : 'Todos', c.destination?.name].filter(Boolean).join(' · ') },
          { header: 'Vigencia', cell: (c) => `${day(c.startsAt)} – ${day(c.endsAt)}` },
          { header: 'Reservas', cell: (c) => c.results?.bookings ?? 0, className: 'text-right' },
          { header: 'Vendido', cell: (c) => formatMoney(c.results?.gross ?? 0), className: 'text-right tabular-nums' },
          { header: 'Estado', cell: (c) => <Badge tone={statusTone[c.status]}>{CAMPAIGN_STATUS[c.status]}</Badge> },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <CampaignForm campaign={editing === 'new' ? null : editing} open={!!editing} onClose={() => setEditing(null)} onSaved={(id) => { list.reload(); setOpenId(id); }} />
      {openId && <CampaignDetail id={openId} onClose={() => setOpenId(null)} onEdit={(c) => { setOpenId(null); setEditing(c); }} onChanged={list.reload} />}
    </>
  );
}

function useDestinations() {
  return useAsync(() => authApi<{ items: { id: string; name: string }[] }>('/admin/tours/destinations').then((r) => r.items).catch(() => []), []);
}

function CampaignForm({ campaign, open, onClose, onSaved }: { campaign: Campaign | null; open: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const dest = useDestinations();
  const empty = () => ({
    name: campaign?.name ?? '', type: campaign?.type ?? 'SEASON', channel: campaign?.channel ?? 'WHATSAPP', targetSegment: campaign?.targetSegment ?? '', destinationId: campaign?.destinationId ?? '',
    message: campaign?.message ?? '', notes: campaign?.notes ?? '', startsAt: campaign?.startsAt?.slice(0, 10) ?? '', endsAt: campaign?.endsAt?.slice(0, 10) ?? '',
  });
  const f = useForm(empty());
  useEffect(() => { if (open) f.setValues(empty()); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = f.values;
  const preview = useAsync(
    () => (open ? authApi<Audience>(`/admin/campaigns/audience/preview?targetSegment=${v.targetSegment}&destinationId=${v.destinationId}&channel=${v.channel}`) : Promise.resolve(null)),
    [open, v.targetSegment, v.destinationId, v.channel],
  );
  const save = f.submit(async (vals) => {
    const r = await authApi<{ item: { id: string } }>(campaign ? `/admin/campaigns/${campaign.id}` : '/admin/campaigns', { method: campaign ? 'PUT' : 'POST', json: vals });
    toast(campaign ? 'Campaña actualizada' : 'Campaña creada en borrador');
    onClose();
    onSaved(r.item.id);
  });
  return (
    <Modal open={open} onClose={onClose} wide title={campaign ? 'Editar campaña' : 'Nueva campaña'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
      <FormError message={f.formError} />
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextInput label="Nombre" placeholder="Semana Santa 2027" {...f.field('name')} /></div>
        <SelectInput label="Tipo" {...f.field('type')}>{Object.entries(CAMPAIGN_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
        <SelectInput label="Canal" {...f.field('channel')}><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Correo</option></SelectInput>
        <SelectInput label="Segmento" optional {...f.field('targetSegment')}><option value="">Todos los clientes</option>{Object.entries(CUSTOMER_SEGMENTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
        <SelectInput label="Clientes que viajaron a" optional {...f.field('destinationId')}><option value="">Cualquier destino</option>{dest.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SelectInput>
        <TextInput label="Inicio" type="date" optional {...f.field('startsAt')} />
        <TextInput label="Fin" type="date" optional {...f.field('endsAt')} />
        <div className="sm:col-span-2"><TextArea label="Mensaje" optional hint="Texto base para el envío manual. Incluye siempre cómo darse de baja." className="min-h-24" {...f.field('message')} /></div>
        <div className="sm:col-span-2"><TextArea label="Notas internas" optional className="min-h-16" {...f.field('notes')} /></div>
      </form>
      <AudienceLine a={preview.data} />
    </Modal>
  );
}

function AudienceLine({ a }: { a: Audience | null | undefined }) {
  if (!a) return null;
  return (
    <p className="mt-4 flex items-center gap-2 rounded-xl bg-ink/[0.03] px-4 py-3 text-sm dark:bg-white/5">
      <Users className="size-4 text-brand-600" />
      <span><strong>{a.eligible}</strong> clientes pueden recibirla. {a.excluded > 0 && <>{a.excluded} del mismo público quedan fuera por no haber aceptado promociones, haberse dado de baja o no tener el dato del canal.</>}</span>
    </p>
  );
}

function CampaignDetail({ id, onClose, onEdit, onChanged }: { id: string; onClose: () => void; onEdit: (c: Campaign) => void; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const d = useAsync(() => authApi<{ item: Campaign & { coupons: Coupon[] }; audience: Audience; results: Results; channelConnected: boolean }>(`/admin/campaigns/${id}`), [id]);
  const writable = can('marketing.write');
  const setStatus = async (status: Status) => {
    try {
      await authApi(`/admin/campaigns/${id}/status`, { method: 'PATCH', json: { status } });
      toast(`Campaña: ${CAMPAIGN_STATUS[status].toLowerCase()}`);
      d.reload();
      onChanged();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const exportCsv = async () => {
    try { await downloadProtectedFile(`/admin/campaigns/${id}/audience.csv`, `audiencia-${d.data?.item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ?? id}.csv`); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const toggleCoupon = async (c: Coupon) => {
    try { await authApi(`/admin/campaigns/coupons/${c.id}`, { method: 'PATCH', json: { isActive: !c.isActive } }); d.reload(); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const c = d.data?.item;
  return (
    <Modal open onClose={onClose} wide title={c?.name ?? 'Campaña'}>
      {!d.data || !c ? <div className="grid place-items-center py-10"><Spinner /></div> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={statusTone[c.status]}>{CAMPAIGN_STATUS[c.status]}</Badge>
            <span className="text-ink/60 dark:text-white/60">{CAMPAIGN_TYPES[c.type]} · {MESSAGE_CHANNELS[c.channel]} · {day(c.startsAt)} – {day(c.endsAt)}</span>
            {writable && (
              <div className="ml-auto flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" onClick={() => onEdit(c)}>Editar</Button>
                {c.status !== 'ACTIVE' && c.status !== 'FINISHED' && <Button size="sm" onClick={() => setStatus('ACTIVE')}>Activar</Button>}
                {c.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => setStatus('PAUSED')}>Pausar</Button>}
                {c.status !== 'FINISHED' && c.status !== 'DRAFT' && <Button size="sm" variant="ghost" onClick={() => setStatus('FINISHED')}>Terminar</Button>}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Pueden recibirla" value={d.data.audience.eligible} hint={`${d.data.audience.excluded} del público sin autorización`} />
            <Kpi label="Reservas con cupón" value={d.data.results.bookings} />
            <Kpi label="Vendido" value={formatMoney(d.data.results.gross)} hint="Reservas no canceladas" />
            <Kpi label="Cobrado" value={formatMoney(d.data.results.collected)} tone="good" />
          </div>
          <Card title="Envío" actions={writable && <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!d.data.audience.eligible}><Download className="size-4" />Exportar audiencia (CSV)</Button>}>
            <p className="text-sm text-ink/60 dark:text-white/60">
              {d.data.channelConnected ? 'Canal conectado.' : `${MESSAGE_CHANNELS[c.channel]} no está conectado: no se envía nada desde aquí.`} El CSV solo incluye clientes con consentimiento vigente y trae el enlace de baja de cada uno. La exportación queda en la bitácora.
            </p>
            {c.message && <blockquote className="mt-3 whitespace-pre-line rounded-xl bg-ink/[0.03] px-4 py-3 text-sm dark:bg-white/5">{c.message}</blockquote>}
            {c.notes && <p className="mt-3 text-sm"><span className="font-semibold">Notas:</span> {c.notes}</p>}
          </Card>
          <Card title="Cupones">
            <p className="mb-3 text-sm text-ink/60 dark:text-white/60">Un cupón de campaña solo se acepta mientras la campaña está activa. Al pausarla o terminarla se desactivan.</p>
            {c.coupons.length > 0 && (
              <ul className="mb-4 divide-y divide-ink/5 text-sm dark:divide-white/5">
                {c.coupons.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="font-mono font-semibold">{k.code}</span>
                    <span>{k.type === 'PERCENT' ? `${Number(k.value)}%` : formatMoney(Number(k.value))}{k.minAmount ? ` desde ${formatMoney(Number(k.minAmount))}` : ''}{k.tour ? ` · ${k.tour.name}` : ''}</span>
                    <span className="text-ink/55 dark:text-white/55">{k.usedCount}{k.maxUses ? ` de ${k.maxUses}` : ''} usos · hasta {day(k.validTo)}</span>
                    <Badge tone={k.isActive ? 'green' : 'muted'}>{k.isActive ? 'Activo' : 'Inactivo'}</Badge>
                    {writable && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => toggleCoupon(k)}>{k.isActive ? 'Desactivar' : 'Activar'}</Button>}
                  </li>
                ))}
              </ul>
            )}
            {writable && <CouponForm campaignId={c.id} onSaved={d.reload} />}
          </Card>
        </div>
      )}
    </Modal>
  );
}

function CouponForm({ campaignId, onSaved }: { campaignId: string; onSaved: () => void }) {
  const toast = useToast();
  const initial = { code: '', type: 'PERCENT', value: '', minAmount: '', maxUses: '', validTo: '' };
  const f = useForm(initial);
  const save = f.submit(async (v) => {
    await authApi(`/admin/campaigns/${campaignId}/coupons`, { method: 'POST', json: v });
    f.setValues(initial);
    toast('Cupón creado');
    onSaved();
  });
  return (
    <form onSubmit={save} className="rounded-xl border border-ink/8 p-3 dark:border-white/10">
      <FormError message={f.formError} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextInput label="Código" placeholder="SEMANASANTA10" {...f.field('code')} />
        <SelectInput label="Tipo" {...f.field('type')}><option value="PERCENT">Porcentaje</option><option value="FIXED">Monto fijo (RD$)</option></SelectInput>
        <TextInput label="Descuento" type="number" min={0} {...f.field('value')} />
        <TextInput label="Compra mínima" type="number" min={0} optional {...f.field('minAmount')} />
        <TextInput label="Usos máximos" type="number" min={1} optional {...f.field('maxUses')} />
        <TextInput label="Válido hasta" type="date" optional hint="Si lo dejas vacío, el fin de la campaña." {...f.field('validTo')} />
      </div>
      <div className="mt-3 flex justify-end"><Button size="sm" type="submit" loading={f.saving}>Crear cupón</Button></div>
    </form>
  );
}
