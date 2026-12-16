import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CalendarClock, Plus, UserPlus, AlertTriangle, Target, Inbox, Trophy } from 'lucide-react';
import { LEAD_STATUS, OPPORTUNITY_STAGES, type OpportunityStage } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { Card, DataTable, FilterSelect, FormError, Kpi, Modal, PageTitle, Pagination, SearchInput, Spinner, Tabs, compact, useForm, useList, useToast } from '../ui';
import { InteractionTimeline, STAGE_KEYS, TaskFormButton, TaskList, TaskModal, dateTime, dueLabel, fullName, stageTone, useStaff, type Interaction, type Person, type Task } from '../crm/shared';

interface OppCard {
  id: string; title: string; stage: OpportunityStage; value: number | null; position: number; expectedDate: string | null; lostReason: string | null; updatedAt: string;
  customer: Person | null; lead: { id: string; name: string; phone: string | null } | null; tour: { id: string; name: string } | null; owner: Person | null;
  tasks: { id: string; dueAt: string | null }[];
}
interface Column { stage: OpportunityStage; count: number; value: number; items: OppCard[] }
interface Lead { id: string; name: string; email: string | null; phone: string | null; subject: string | null; message: string | null; consent: boolean; status: keyof typeof LEAD_STATUS; source: string; createdAt: string; opportunities: { id: string; stage: OpportunityStage; customerId: string | null }[] }
interface Summary { openOpportunities: number; pipelineValue: number; newLeads: number; myOverdueTasks: number; myTasksToday: number; wonThisMonth: number }

type TabKey = 'pipeline' | 'tasks' | 'leads';

export function CrmPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) || 'pipeline';
  const setTab = (t: TabKey) => setParams((p) => { p.set('tab', t); return p; }, { replace: true });
  const summary = useAsync(() => authApi<Summary>('/admin/crm/summary'), [tab]);
  const s = summary.data;
  return (
    <>
      <PageTitle title="CRM" subtitle="Embudo comercial, seguimientos y prospectos. Registra aquí lo que se habla por WhatsApp, llamada o correo." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Oportunidades abiertas" value={s?.openOpportunities ?? '…'} hint={s ? `Valor estimado ${formatMoney(s.pipelineValue)}` : undefined} icon={<Target className="size-4" />} />
        <Kpi label="Prospectos nuevos" value={s?.newLeads ?? '…'} hint="Sin contactar todavía" icon={<Inbox className="size-4" />} tone={s?.newLeads ? 'brand' : 'default'} />
        <Kpi label="Mis seguimientos vencidos" value={s?.myOverdueTasks ?? '…'} hint={s ? `${s.myTasksToday} para hoy` : undefined} icon={<AlertTriangle className="size-4" />} tone={s?.myOverdueTasks ? 'bad' : 'default'} />
        <Kpi label="Ganadas este mes" value={s?.wonThisMonth ?? '…'} icon={<Trophy className="size-4" />} tone="good" />
      </div>
      <Tabs<TabKey> value={tab} onChange={setTab} tabs={[{ key: 'pipeline', label: 'Embudo' }, { key: 'tasks', label: 'Seguimientos' }, { key: 'leads', label: 'Prospectos' }]} />
      {tab === 'pipeline' && <Pipeline onChange={summary.reload} />}
      {tab === 'tasks' && <Tasks onChange={summary.reload} />}
      {tab === 'leads' && <Leads onChange={summary.reload} />}
    </>
  );
}

/* ───────────── Embudo (Kanban) ───────────── */

function Pipeline({ onChange }: { onChange: () => void }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const staff = useStaff();
  const data = useAsync(() => authApi<{ columns: Column[] }>(`/admin/crm/pipeline?q=${encodeURIComponent(q)}&ownerId=${owner}`), [q, owner]);
  const [cols, setCols] = useState<Column[] | null>(null);
  useEffect(() => { if (data.data) setCols(data.data.columns); }, [data.data]);
  const [creating, setCreating] = useState(false);
  const [losing, setLosing] = useState<{ id: string; position: number } | null>(null);
  // Sube cada vez que se mueve una tarjeta, para que la oportunidad abierta se recargue.
  const [rev, setRev] = useState(0);
  const drag = useRef<{ id: string; from: OpportunityStage } | null>(null);
  const [over, setOver] = useState<OpportunityStage | null>(null);
  const openId = params.get('op');
  const open = (id: string | null) => setParams((p) => { if (id) p.set('op', id); else p.delete('op'); return p; }, { replace: true });
  const writable = can('crm.write');

  const reload = () => { data.reload(); onChange(); };

  async function move(id: string, stage: OpportunityStage, position: number, lostReason?: string) {
    if (stage === 'LOST' && !lostReason) { setLosing({ id, position }); return; }
    // Actualización optimista: la tarjeta cambia de columna al instante.
    setCols((prev) => {
      if (!prev) return prev;
      const card = prev.flatMap((c) => c.items).find((c) => c.id === id);
      if (!card) return prev;
      return prev.map((c) => {
        const items = c.items.filter((x) => x.id !== id);
        if (c.stage === stage) items.splice(Math.min(position, items.length), 0, { ...card, stage });
        return { ...c, items, count: items.length, value: items.reduce((a, x) => a + Number(x.value ?? 0), 0) };
      });
    });
    try {
      await authApi(`/admin/crm/opportunities/${id}/move`, { method: 'PATCH', json: { stage, position, lostReason } });
      setRev((r) => r + 1);
      onChange();
    } catch (e) {
      toast((e as Error).message, 'error');
      data.reload();
    }
  }

  const onDrop = (e: DragEvent, stage: OpportunityStage, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const d = drag.current;
    drag.current = null;
    if (d) move(d.id, stage, index);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar oportunidad o cliente" />
        <FilterSelect label="Responsable" value={owner} onChange={setOwner} options={[...(user ? [[user.id, 'Mías'] as [string, string]] : []), ['none', 'Sin responsable'], ...(staff.data ?? []).filter((p) => p.id !== user?.id).map((p) => [p.id, fullName(p)] as [string, string])]} />
        {writable && <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}><Plus className="size-4" />Nueva oportunidad</Button>}
      </div>
      {data.error && <p className="text-red-600">{data.error.message}</p>}
      {!cols ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
          <div className="flex min-w-max gap-3">
            {cols.map((col) => (
              <section
                key={col.stage}
                aria-label={OPPORTUNITY_STAGES[col.stage]}
                onDragOver={writable ? (e) => { e.preventDefault(); setOver(col.stage); } : undefined}
                onDragLeave={() => setOver((o) => (o === col.stage ? null : o))}
                onDrop={writable ? (e) => onDrop(e, col.stage, col.items.length) : undefined}
                className={`flex w-56 shrink-0 flex-col rounded-2xl border bg-ink/[0.03] p-2 transition dark:bg-white/[0.03] ${over === col.stage ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : 'border-transparent'}`}
              >
                <header className="mb-2 flex items-baseline justify-between px-1.5 pt-1">
                  <h3 className="text-sm font-bold">{OPPORTUNITY_STAGES[col.stage]} <span className="font-normal text-ink/45 dark:text-white/45">{col.items.length}</span></h3>
                  {col.value > 0 && <span className="text-xs tabular-nums text-ink/50 dark:text-white/50">{formatMoney(col.value)}</span>}
                </header>
                <ol className="flex min-h-24 flex-1 flex-col gap-2">
                  {col.items.map((card, i) => {
                    const next = card.tasks[0];
                    const due = next ? dueLabel({ dueAt: next.dueAt, status: 'OPEN' }) : null;
                    return (
                      <li
                        key={card.id}
                        draggable={writable}
                        onDragStart={(e) => { drag.current = { id: card.id, from: card.stage }; e.dataTransfer.effectAllowed = 'move'; }}
                        onDragOver={writable ? (e) => { e.preventDefault(); setOver(col.stage); } : undefined}
                        onDrop={writable ? (e) => onDrop(e, col.stage, i) : undefined}
                      >
                        <button
                          type="button"
                          onClick={() => open(card.id)}
                          className="w-full cursor-pointer rounded-xl border border-ink/8 bg-white p-3 text-left shadow-sm transition hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-white/10 dark:bg-neutral-900"
                        >
                          <p className="text-sm font-semibold leading-snug">{card.title}</p>
                          <p className="mt-0.5 text-xs text-ink/55 dark:text-white/55">{card.customer ? fullName(card.customer) : card.lead ? `${card.lead.name} (prospecto)` : '—'}{card.tour ? ` · ${card.tour.name}` : ''}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink/55 dark:text-white/55">
                            {card.value != null && <span className="font-semibold tabular-nums text-ink dark:text-white">{formatMoney(Number(card.value))}</span>}
                            {due && <span className={`inline-flex items-center gap-1 ${due.late ? 'font-semibold text-red-600 dark:text-red-300' : ''}`}><CalendarClock className="size-3.5" />{due.late ? 'Vencido' : due.text}</span>}
                            {card.owner && <span className="ml-auto">{card.owner.firstName}</span>}
                          </div>
                          {card.stage === 'LOST' && card.lostReason && <p className="mt-1 text-xs text-red-600 dark:text-red-300">{card.lostReason}</p>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-ink/50 dark:text-white/50">Arrastra las tarjetas entre columnas o ábrelas para cambiar la etapa. Las ganadas y perdidas se muestran durante 60 días.</p>

      <NewOpportunityModal open={creating} onClose={() => setCreating(false)} onSaved={(id) => { reload(); open(id); }} />
      {openId && <OpportunityModal id={openId} rev={rev} onClose={() => open(null)} onChanged={reload} onMove={move} />}
      <LostReasonModal open={!!losing} onClose={() => setLosing(null)} onConfirm={(reason) => { if (losing) move(losing.id, 'LOST', losing.position, reason); setLosing(null); }} />
    </>
  );
}

function LostReasonModal({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  useEffect(() => { if (open) { setReason(''); setError(undefined); } }, [open]);
  const go = () => (reason.trim().length < 3 ? setError('Indica por qué se perdió.') : onConfirm(reason.trim()));
  return (
    <Modal open={open} onClose={onClose} title="Marcar como perdida" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={go}>Marcar perdida</Button></>}>
      <TextArea label="Motivo" placeholder="Eligió otra agencia, cambió de fecha, precio…" className="min-h-20" value={reason} error={error} onChange={(e) => { setReason(e.target.value); setError(undefined); }} />
    </Modal>
  );
}

/** Buscador de clientes para enlazar una oportunidad. */
function CustomerPicker({ value, onChange, error }: { value: Person | null; onChange: (p: Person | null) => void; error?: string }) {
  const [q, setQ] = useState('');
  const res = useAsync(() => (q.trim().length >= 2 ? authApi<{ items: (Person & { email: string })[] }>(`/admin/customers?pageSize=6&q=${encodeURIComponent(q)}`).then((r) => r.items) : Promise.resolve([])), [q]);
  if (value) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-semibold text-ink/80 dark:text-white/80">Cliente</p>
        <p className="flex items-center justify-between rounded-xl border border-ink/15 px-4 py-3 text-sm dark:border-white/15">{fullName(value)}<button type="button" className="text-xs font-semibold underline" onClick={() => onChange(null)}>Cambiar</button></p>
      </div>
    );
  }
  return (
    <div>
      <TextInput label="Cliente" placeholder="Busca por nombre, correo o teléfono" value={q} onChange={(e) => setQ(e.target.value)} error={error} hint="Si es alguien nuevo, créalo primero en Clientes." />
      {!!res.data?.length && (
        <ul className="mt-1 divide-y divide-ink/5 rounded-xl border border-ink/10 dark:divide-white/5 dark:border-white/10">
          {res.data.map((c) => <li key={c.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-brand-50 dark:hover:bg-white/5" onClick={() => onChange(c)}>{fullName(c)} <span className="text-xs text-ink/50 dark:text-white/50">{c.email}</span></button></li>)}
        </ul>
      )}
    </div>
  );
}

function useTourOptions() {
  return useAsync(() => authApi<{ items: { id: string; name: string }[] }>('/admin/tours?pageSize=200').then((r) => r.items).catch(() => []), []);
}

function NewOpportunityModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const staff = useStaff();
  const tours = useTourOptions();
  const [customer, setCustomer] = useState<Person | null>(null);
  const f = useForm({ title: '', value: '', tourId: '', ownerId: '', expectedDate: '' });
  useEffect(() => { if (open) { f.setValues({ title: '', value: '', tourId: '', ownerId: '', expectedDate: '' }); setCustomer(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    const r = await authApi<{ item: { id: string } }>('/admin/crm/opportunities', { method: 'POST', json: { ...v, customerId: customer?.id ?? '' } });
    toast('Oportunidad creada');
    onClose();
    onSaved(r.item.id);
  });
  return (
    <Modal open={open} onClose={onClose} title="Nueva oportunidad" footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Crear</Button></>}>
      <FormError message={f.formError} />
      <form onSubmit={save} className="grid gap-4">
        <CustomerPicker value={customer} onChange={setCustomer} error={f.errors.customerId} />
        <TextInput label="Título" placeholder="Grupo de 12 a Samaná en enero" {...f.field('title')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Valor estimado (RD$)" type="number" min={0} optional {...f.field('value')} />
          <TextInput label="Fecha esperada" type="date" optional {...f.field('expectedDate')} />
          <SelectInput label="Tour de interés" optional {...f.field('tourId')}><option value="">—</option>{tours.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</SelectInput>
          <SelectInput label="Responsable" {...f.field('ownerId')}><option value="">Yo</option>{staff.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</SelectInput>
        </div>
      </form>
    </Modal>
  );
}

interface OpportunityDetail extends Omit<OppCard, 'tasks' | 'customer' | 'lead'> {
  customerId: string | null; leadId: string | null; tourId: string | null; ownerId: string | null;
  customer: (Person & { email: string; phone: string }) | null;
  lead: { id: string; name: string; email: string | null; phone: string | null; message: string | null; status: keyof typeof LEAD_STATUS } | null;
  interactions: Interaction[]; tasks: Task[];
}

function OpportunityModal({ id, rev, onClose, onChanged, onMove }: { id: string; rev: number; onClose: () => void; onChanged: () => void; onMove: (id: string, stage: OpportunityStage, position: number) => Promise<void> }) {
  const { can } = useAuth();
  const toast = useToast();
  const staff = useStaff();
  const tours = useTourOptions();
  const d = useAsync(() => authApi<{ item: OpportunityDetail }>(`/admin/crm/opportunities/${id}`).then((r) => r.item), [id, rev]);
  const o = d.data;
  const f = useForm({ title: '', value: '', tourId: '', ownerId: '', expectedDate: '' });
  useEffect(() => {
    if (o) f.setValues({ title: o.title, value: o.value != null ? String(o.value) : '', tourId: o.tourId ?? '', ownerId: o.ownerId ?? '', expectedDate: o.expectedDate?.slice(0, 10) ?? '' });
  }, [o]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    await authApi(`/admin/crm/opportunities/${id}`, { method: 'PUT', json: { ...v, customerId: o?.customerId ?? '', leadId: o?.leadId ?? '' } });
    toast('Cambios guardados');
    d.reload();
    onChanged();
  });
  const changeStage = (stage: OpportunityStage) => onMove(id, stage, 0);
  const writable = can('crm.write');
  return (
    <Modal open onClose={onClose} wide title={o?.title ?? 'Oportunidad'} footer={writable && o ? <><Button variant="ghost" onClick={onClose}>Cerrar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></> : undefined}>
      {!o ? <div className="grid place-items-center py-10"><Spinner /></div> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Badge tone={stageTone[o.stage]}>{OPPORTUNITY_STAGES[o.stage]}</Badge>
            {o.customer ? <Link className="font-semibold underline" to={`/admin/clientes/${o.customer.id}`}>{fullName(o.customer)}</Link> : o.lead ? <span>{o.lead.name} <span className="text-ink/50 dark:text-white/50">(prospecto · {o.lead.phone ?? o.lead.email})</span></span> : null}
            {writable && (
              <label className="ml-auto flex items-center gap-2">
                <span className="whitespace-nowrap text-ink/60 dark:text-white/60">Mover a</span>
                <select aria-label="Mover a etapa" className={`${compact} w-auto`} value={o.stage} onChange={(e) => changeStage(e.target.value as OpportunityStage)}>
                  {STAGE_KEYS.map((s) => <option key={s} value={s}>{OPPORTUNITY_STAGES[s]}</option>)}
                </select>
              </label>
            )}
          </div>
          {o.stage === 'LOST' && o.lostReason && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300">Perdida: {o.lostReason}</p>}
          {o.lead?.message && <blockquote className="rounded-xl bg-ink/[0.03] px-4 py-3 text-sm dark:bg-white/5"><p className="mb-1 text-xs font-semibold uppercase text-ink/50 dark:text-white/50">Mensaje del formulario</p>{o.lead.message}</blockquote>}
          <FormError message={f.formError} />
          <form onSubmit={save}>
            <fieldset disabled={!writable} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><TextInput label="Título" {...f.field('title')} /></div>
              <TextInput label="Valor estimado (RD$)" type="number" min={0} optional {...f.field('value')} />
              <TextInput label="Fecha esperada" type="date" optional {...f.field('expectedDate')} />
              <SelectInput label="Tour de interés" optional {...f.field('tourId')}><option value="">—</option>{tours.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</SelectInput>
              <SelectInput label="Responsable" optional {...f.field('ownerId')}><option value="">Sin responsable</option>{staff.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}</SelectInput>
            </fieldset>
          </form>
          <div className="grid gap-6 md:grid-cols-2">
            <section>
              <h3 className="mb-3 font-bold">Interacciones</h3>
              <InteractionTimeline items={o.interactions} link={{ opportunityId: o.id }} onAdded={() => { d.reload(); onChanged(); }} />
            </section>
            <section>
              <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Seguimientos</h3><TaskFormButton link={{ opportunityId: o.id, ...(o.customerId ? { customerId: o.customerId } : {}) }} onSaved={() => { d.reload(); onChanged(); }} label="Agregar" /></div>
              <TaskList items={o.tasks} onChanged={() => { d.reload(); onChanged(); }} />
            </section>
          </div>
          <p className="text-xs text-ink/45 dark:text-white/45">Última actualización: {dateTime(o.updatedAt)} · los cambios de etapa quedan en la bitácora.</p>
        </div>
      )}
    </Modal>
  );
}

/* ───────────── Seguimientos ───────────── */

function Tasks({ onChange }: { onChange: () => void }) {
  const { can } = useAuth();
  const [scope, setScope] = useState('mine');
  const [due, setDue] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const list = useList<Task>('/admin/crm/tasks', { scope, due, status, page, pageSize: 50 });
  const reload = () => { list.reload(); onChange(); };
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <select aria-label="De quién" className={`${compact} w-auto`} value={scope} onChange={(e) => { setScope(e.target.value); setPage(1); }}><option value="mine">Mis seguimientos</option><option value="all">De todo el equipo</option></select>
        <select aria-label="Estado" className={`${compact} w-auto`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="OPEN">Pendientes</option><option value="DONE">Hechos</option><option value="CANCELLED">Cancelados</option></select>
        <FilterSelect label="Vencimiento" value={due} onChange={(v) => { setDue(v); setPage(1); }} options={[['overdue', 'Vencidos'], ['today', 'Hoy'], ['week', 'Próximos 7 días'], ['none', 'Sin fecha']]} />
        {can('crm.write') && <Button size="sm" className="ml-auto" onClick={() => setEditing('new')}><Plus className="size-4" />Nuevo seguimiento</Button>}
      </div>
      <Card>
        {list.loading && !list.data ? <Spinner /> : list.error ? <p className="text-red-600">{list.error.message}</p> : <TaskList items={list.data?.items ?? []} onChanged={reload} showLink />}
      </Card>
      {list.data && <Pagination page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
      <TaskModal open={!!editing} onClose={() => setEditing(null)} task={editing === 'new' ? null : editing} onSaved={reload} />
    </>
  );
}

/* ───────────── Prospectos ───────────── */

const leadTone: Record<keyof typeof LEAD_STATUS, 'muted' | 'brand' | 'green' | 'red' | 'dark'> = { NEW: 'brand', CONTACTED: 'muted', QUALIFIED: 'dark', CONVERTED: 'green', DISCARDED: 'red' };

function Leads({ onChange }: { onChange: () => void }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Lead | null>(null);
  const list = useList<Lead>('/admin/crm/leads', { q, status, page, pageSize: 25 });
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Nombre, correo o teléfono" />
        <FilterSelect label="Estado" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={Object.entries(LEAD_STATUS)} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        onRowClick={setSelected}
        empty="No hay prospectos. Llegan desde el formulario de contacto de la web."
        columns={[
          { header: 'Recibido', cell: (l) => formatDate(l.createdAt, { day: 'numeric', month: 'short' }) },
          { header: 'Persona', cell: (l) => <div><p className="font-semibold">{l.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{[l.phone, l.email].filter(Boolean).join(' · ')}</p></div> },
          { header: 'Asunto', cell: (l) => <span className="line-clamp-2">{l.subject ?? l.message}</span> },
          { header: 'Promociones', cell: (l) => (l.consent ? <Badge tone="green">Aceptó</Badge> : <Badge tone="muted">No</Badge>) },
          { header: 'Estado', cell: (l) => <Badge tone={leadTone[l.status]}>{LEAD_STATUS[l.status]}</Badge> },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      {selected && <LeadModal lead={selected} onClose={() => setSelected(null)} onChanged={() => { list.reload(); onChange(); }} />}
    </>
  );
}

function LeadModal({ lead, onClose, onChanged }: { lead: Lead; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const d = useAsync(() => authApi<{ lead: Lead & { interactions: Interaction[] } }>(`/admin/crm/leads/${lead.id}`).then((r) => r.lead), [lead.id]);
  const l = d.data ?? { ...lead, interactions: [] };
  const [first, ...rest] = lead.name.split(' ');
  const [converting, setConverting] = useState(false);
  const f = useForm({ firstName: first ?? '', lastName: rest.join(' '), email: lead.email ?? '', phone: lead.phone ?? '' });
  const convert = f.submit(async (v) => {
    const r = await authApi<{ customer: { id: string }; created: boolean }>(`/admin/crm/leads/${lead.id}/convert`, { method: 'POST', json: v });
    toast(r.created ? 'Cliente creado' : 'Enlazado al cliente existente');
    onChanged();
    navigate(`/admin/clientes/${r.customer.id}`);
  });
  const setStatus = async (status: string) => {
    try {
      await authApi(`/admin/crm/leads/${lead.id}`, { method: 'PATCH', json: { status } });
      toast('Estado actualizado');
      d.reload();
      onChanged();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const writable = can('crm.write') && l.status !== 'CONVERTED';
  return (
    <Modal open onClose={onClose} wide title={lead.name}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={leadTone[l.status]}>{LEAD_STATUS[l.status]}</Badge>
          <span className="text-ink/60 dark:text-white/60">{[l.phone, l.email].filter(Boolean).join(' · ')} · {dateTime(l.createdAt)}</span>
          {l.opportunities[0] && <Link className="ml-auto text-sm font-semibold underline" to={`/admin/crm?tab=pipeline&op=${l.opportunities[0].id}`} onClick={onClose}>Ver oportunidad</Link>}
        </div>
        {l.message && <blockquote className="rounded-xl bg-ink/[0.03] px-4 py-3 text-sm dark:bg-white/5">{l.subject && <p className="font-semibold">{l.subject}</p>}{l.message}</blockquote>}
        <p className="text-xs text-ink/55 dark:text-white/55">{l.consent ? 'Marcó la casilla para recibir promociones.' : 'No autorizó promociones: solo se le responde la consulta.'}</p>
        {writable && (
          <div className="flex flex-wrap gap-2">
            {can('customers.write') && <Button size="sm" onClick={() => setConverting(true)}><UserPlus className="size-4" />Convertir en cliente</Button>}
            {l.status !== 'QUALIFIED' && <Button size="sm" variant="ghost" onClick={() => setStatus('QUALIFIED')}>Marcar calificado</Button>}
            {l.status !== 'DISCARDED' && <Button size="sm" variant="ghost" onClick={() => setStatus('DISCARDED')}>Descartar</Button>}
          </div>
        )}
        {converting && (
          <form onSubmit={convert} className="rounded-xl border border-ink/10 p-4 dark:border-white/10">
            <FormError message={f.formError} />
            <p className="mb-3 text-sm text-ink/60 dark:text-white/60">Si ya existe un cliente con ese correo, se enlaza a él.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label="Nombre" {...f.field('firstName')} />
              <TextInput label="Apellido" {...f.field('lastName')} />
              <TextInput label="Correo" type="email" {...f.field('email')} />
              <TextInput label="Teléfono" type="tel" {...f.field('phone')} />
            </div>
            <div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="ghost" type="button" onClick={() => setConverting(false)}>Cancelar</Button><Button size="sm" type="submit" loading={f.saving}>Crear cliente</Button></div>
          </form>
        )}
        <section>
          <h3 className="mb-3 font-bold">Interacciones</h3>
          <InteractionTimeline items={l.interactions} link={{ leadId: lead.id }} onAdded={() => { d.reload(); onChanged(); }} />
        </section>
      </div>
    </Modal>
  );
}
