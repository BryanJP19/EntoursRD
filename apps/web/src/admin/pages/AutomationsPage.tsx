import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Play, Mail, MessageCircle, CheckCircle2, Info } from 'lucide-react';
import { AUTOMATIONS, MESSAGE_STATUS, type AutomationKey } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { whatsappLink } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { Checkbox, TextArea, TextInput } from '../../components/ui/Field';
import { Card, DataTable, FormError, Modal, PageTitle, Pagination, SearchInput, Spinner, Tabs, useForm, useList, useToast } from '../ui';
import { dateTime } from '../crm/shared';

interface RuleState { key: AutomationKey; enabled: boolean; params: Record<string, number>; lastRunAt: string | null }
interface Run { id: string; trigger: string; startedAt: string; finishedAt: string | null; error: string | null; summary: Record<string, { processed?: number; actions?: number; error?: string; disabled?: boolean }> | null }
interface Overview { scheduler: { enabled: boolean; intervalMin: number }; channels: { EMAIL: boolean; WHATSAPP: boolean }; rules: RuleState[]; runs: Run[] }
interface Template { key: string; channel: 'EMAIL' | 'WHATSAPP' | 'INTERNAL'; subject: string | null; body: string; isActive: boolean; updatedAt: string }

const TEMPLATE_LABELS: Record<string, string> = {
  booking_received: 'Reserva recibida',
  booking_confirmed: 'Reserva confirmada',
  payment_reminder: 'Recordatorio de balance',
  trip_reminder: 'Recordatorio del viaje',
  review_request: 'Pedir opinión (sin usar todavía)',
  waitlist_available: 'Cupo para lista de espera',
  password_reset: 'Restablecer contraseña',
};

type TabKey = 'rules' | 'templates' | 'runs';

export function AutomationsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) || 'rules';
  const d = useAsync(() => authApi<Overview>('/admin/automations'), []);
  return (
    <>
      <PageTitle title="Automatizaciones" subtitle="Recordatorios, seguimientos y avisos que el sistema hace solo. Cada caso se atiende una sola vez." />
      {d.data && (
        <p className="mb-5 flex items-start gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm dark:bg-white/5">
          <Info className="mt-0.5 size-4 shrink-0 text-brand-600" />
          <span>
            {d.data.scheduler.enabled ? `Se ejecutan cada ${d.data.scheduler.intervalMin} minutos.` : 'El programador está apagado (AUTOMATIONS_ENABLED=false); solo se ejecutan con “Ejecutar ahora”.'}{' '}
            Correo: {d.data.channels.EMAIL ? 'conectado' : 'sin conectar'}. WhatsApp: {d.data.channels.WHATSAPP ? 'conectado' : 'sin conectar'}. Mientras no estén conectados, los mensajes quedan redactados en <Link className="font-semibold underline" to="/admin/mensajes">Mensajes</Link> para enviarlos a mano.
          </span>
        </p>
      )}
      <Tabs<TabKey> value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} tabs={[{ key: 'rules', label: 'Reglas' }, { key: 'templates', label: 'Plantillas' }, { key: 'runs', label: 'Ejecuciones' }]} />
      {d.error && <p className="text-red-600">{d.error.message}</p>}
      {!d.data ? <Spinner /> : tab === 'rules' ? <Rules data={d.data} reload={d.reload} /> : tab === 'templates' ? <Templates /> : <Runs runs={d.data.runs} />}
    </>
  );
}

function Rules({ data, reload }: { data: Overview; reload: () => void }) {
  const toast = useToast();
  const [running, setRunning] = useState<string | null>(null);
  const run = async (key?: AutomationKey) => {
    setRunning(key ?? 'all');
    try {
      const r = await authApi<{ summary: Run['summary'] }>('/admin/automations/run', { method: 'POST', json: key ? { key } : {} });
      const acts = Object.values(r.summary ?? {}).reduce((a, s) => a + (s.actions ?? 0), 0);
      toast(`Ejecutado: ${acts} acción(es) nueva(s)`);
      reload();
    } catch (e) { toast((e as Error).message, 'error'); }
    finally { setRunning(null); }
  };
  return (
    <>
      <div className="mb-4 flex justify-end"><Button size="sm" loading={running === 'all'} onClick={() => run()}><Play className="size-4" />Ejecutar todas ahora</Button></div>
      <div className="grid gap-4 md:grid-cols-2">
        {data.rules.map((r) => <RuleCard key={r.key} rule={r} running={running === r.key} onRun={() => run(r.key)} onSaved={reload} />)}
      </div>
    </>
  );
}

function RuleCard({ rule, running, onRun, onSaved }: { rule: RuleState; running: boolean; onRun: () => void; onSaved: () => void }) {
  const toast = useToast();
  const meta = AUTOMATIONS[rule.key];
  const defs = meta.params as Record<string, { label: string; min: number; max: number }>;
  const f = useForm<Record<string, string | boolean>>({ enabled: rule.enabled, ...Object.fromEntries(Object.entries(rule.params).map(([k, v]) => [k, String(v)])) });
  useEffect(() => { f.setValues({ enabled: rule.enabled, ...Object.fromEntries(Object.entries(rule.params).map(([k, v]) => [k, String(v)])) }); }, [rule]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    await authApi(`/admin/automations/${rule.key}`, { method: 'PUT', json: { enabled: v.enabled, params: Object.fromEntries(Object.keys(defs).map((k) => [k, Number(v[k])])) } });
    toast('Automatización guardada');
    onSaved();
  });
  const dirty = f.values.enabled !== rule.enabled || Object.keys(defs).some((k) => String(f.values[k]) !== String(rule.params[k]));
  return (
    <Card title={<span className="flex items-center gap-2">{meta.label}<Badge tone={rule.enabled ? 'green' : 'muted'}>{rule.enabled ? 'Activa' : 'Apagada'}</Badge></span>}>
      <p className="text-sm text-ink/65 dark:text-white/65">{meta.description}</p>
      <form onSubmit={save} className="mt-4 space-y-3">
        <FormError message={f.formError} />
        <Checkbox label="Activa" checked={Boolean(f.values.enabled)} onChange={(e) => f.set('enabled', e.target.checked)} />
        {Object.keys(defs).length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(defs).map(([k, d]) => <TextInput key={k} type="number" min={d.min} max={d.max} label={d.label} {...f.field(k)} value={String(f.values[k] ?? '')} />)}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink/50 dark:text-white/50">{rule.lastRunAt ? `Última ejecución: ${dateTime(rule.lastRunAt)}` : 'Aún no se ha ejecutado'}</span>
          <Button size="sm" variant="ghost" type="button" className="ml-auto" loading={running} onClick={onRun}><Play className="size-4" />Ejecutar</Button>
          <Button size="sm" type="submit" disabled={!dirty} loading={f.saving}>Guardar</Button>
        </div>
      </form>
    </Card>
  );
}

function Templates() {
  const toast = useToast();
  const list = useAsync(() => authApi<{ items: Template[] }>('/admin/automations/templates').then((r) => r.items), []);
  const [editing, setEditing] = useState<Template | null>(null);
  const f = useForm({ subject: '', body: '', isActive: true as boolean });
  useEffect(() => { if (editing) f.setValues({ subject: editing.subject ?? '', body: editing.body, isActive: editing.isActive }); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    await authApi(`/admin/automations/templates/${editing!.key}`, { method: 'PUT', json: v });
    toast('Plantilla guardada');
    setEditing(null);
    list.reload();
  });
  const vars = editing ? [...new Set([...(editing.body + (editing.subject ?? '')).matchAll(/\{\{(\w+)\}\}/g)].map((m) => `{{${m[1]}}}`))] : [];
  return (
    <>
      <DataTable
        rows={list.data?.map((t) => ({ ...t, id: t.key }))}
        loading={list.loading}
        error={list.error}
        onRowClick={(t) => setEditing(t)}
        columns={[
          { header: 'Mensaje', cell: (t) => <span className="font-semibold">{TEMPLATE_LABELS[t.key] ?? t.key}</span> },
          { header: 'Canal', cell: (t) => (t.channel === 'EMAIL' ? <span className="inline-flex items-center gap-1"><Mail className="size-4" />Correo</span> : <span className="inline-flex items-center gap-1"><MessageCircle className="size-4" />WhatsApp</span>) },
          { header: 'Texto', cell: (t) => <span className="line-clamp-2 text-ink/65 dark:text-white/65">{t.body}</span> },
          { header: 'Estado', cell: (t) => <Badge tone={t.isActive ? 'green' : 'muted'}>{t.isActive ? 'Activa' : 'Inactiva'}</Badge> },
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} wide title={editing ? TEMPLATE_LABELS[editing.key] ?? editing.key : ''} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
        <FormError message={f.formError} />
        <form onSubmit={save} className="space-y-4">
          {editing?.channel === 'EMAIL' && <TextInput label="Asunto" {...f.field('subject')} />}
          <TextArea label="Texto" className="min-h-32" {...f.field('body')} hint={`Variables disponibles: ${vars.join(', ')}`} />
          <Checkbox label="Plantilla activa (si se apaga, esos mensajes se omiten)" checked={f.values.isActive} onChange={(e) => f.set('isActive', e.target.checked)} />
        </form>
      </Modal>
    </>
  );
}

function Runs({ runs }: { runs: Run[] }) {
  return (
    <DataTable
      rows={runs}
      empty="Aún no hay ejecuciones."
      columns={[
        { header: 'Inicio', cell: (r) => dateTime(r.startedAt) },
        { header: 'Origen', cell: (r) => (r.trigger === 'manual' ? 'Manual' : 'Programada') },
        {
          header: 'Resultado',
          cell: (r) =>
            r.error ? <span className="text-red-600">{r.error}</span> : (
              <ul className="space-y-0.5 text-xs">
                {Object.entries(r.summary ?? {}).filter(([, s]) => !s.disabled).map(([k, s]) => (
                  <li key={k}>{AUTOMATIONS[k as AutomationKey]?.label ?? k}: {s.error ? <span className="text-red-600">{s.error}</span> : `${s.actions ?? 0} nuevas de ${s.processed ?? 0} revisadas`}</li>
                ))}
              </ul>
            ),
        },
      ]}
    />
  );
}

/* ───────────── Mensajes ───────────── */

interface MessageLog {
  id: string; channel: 'EMAIL' | 'WHATSAPP'; templateKey: string; to: string; body: string | null; status: keyof typeof MESSAGE_STATUS; reason: string | null; marketing: boolean; createdAt: string; handledAt: string | null;
  customer: { id: string; firstName: string; lastName: string } | null; booking: { id: string; code: string } | null; handledBy: { firstName: string; lastName: string } | null;
}
const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ''); return d.length === 10 ? `1${d}` : d; };

export function MessagesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('pending');
  const [page, setPage] = useState(1);
  const list = useList<MessageLog>('/admin/messages', { q, page, pageSize: 25, ...(filter === 'pending' ? { pending: 'true' } : filter ? { status: filter } : {}) });
  const handled = async (m: MessageLog, value: boolean) => {
    try { await authApi(`/admin/messages/${m.id}/handled`, { method: 'PATCH', json: { handled: value } }); list.reload(); toast(value ? 'Marcado como enviado a mano' : 'Marca quitada'); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <>
      <PageTitle title="Mensajes" subtitle="Todo lo que el sistema quiso enviar a clientes. Con los canales sin conectar, aquí queda el texto listo para enviarlo a mano." />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Cliente, teléfono, correo o reserva" />
        <select aria-label="Mostrar" className="h-10 rounded-xl border border-ink/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-neutral-900" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="pending">Pendientes de enviar a mano</option>
          <option value="">Todos</option>
          {Object.entries(MESSAGE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        empty={filter === 'pending' ? 'No hay mensajes pendientes.' : 'No hay mensajes.'}
        columns={[
          { header: 'Fecha', cell: (m) => <span className="whitespace-nowrap text-xs">{dateTime(m.createdAt)}</span> },
          { header: 'Para', cell: (m) => <div><p className="font-semibold">{m.customer ? <Link className="hover:underline" to={`/admin/clientes/${m.customer.id}`}>{m.customer.firstName} {m.customer.lastName}</Link> : m.to}</p><p className="text-xs text-ink/50 dark:text-white/50">{m.channel === 'EMAIL' ? 'Correo' : 'WhatsApp'} · {m.to}{m.booking ? ` · ${m.booking.code}` : ''}</p></div> },
          { header: 'Mensaje', cell: (m) => <p className="max-w-md whitespace-pre-line text-xs text-ink/70 dark:text-white/70">{m.body ?? <em>Contenido privado (no se guarda)</em>}</p> },
          {
            header: 'Estado',
            cell: (m) => m.handledAt
              ? <span className="inline-flex items-center gap-1 text-xs text-jungle-600"><CheckCircle2 className="size-4" />Enviado a mano{m.handledBy ? ` por ${m.handledBy.firstName}` : ''}</span>
              : <div><Badge tone={m.status === 'SKIPPED' ? 'muted' : m.status === 'FAILED' ? 'red' : 'brand'}>{MESSAGE_STATUS[m.status]}</Badge>{m.status === 'SKIPPED' && m.reason && <p className="mt-1 text-xs text-ink/50 dark:text-white/50">{m.reason}</p>}</div>,
          },
          {
            header: '',
            cell: (m) => m.status !== 'NOT_CONFIGURED' || !m.body ? null : (
              <div className="flex flex-col items-end gap-1.5">
                {!m.handledAt && (m.channel === 'WHATSAPP'
                  ? <a className="text-xs font-semibold text-brand-600 hover:underline" href={whatsappLink(waNumber(m.to), m.body)} target="_blank" rel="noreferrer">Abrir en WhatsApp</a>
                  : <a className="text-xs font-semibold text-brand-600 hover:underline" href={`mailto:${m.to}?body=${encodeURIComponent(m.body)}`}>Abrir en el correo</a>)}
                {can('crm.write') && <Button size="sm" variant="ghost" onClick={() => handled(m, !m.handledAt)}>{m.handledAt ? 'Quitar marca' : 'Ya lo envié'}</Button>}
              </div>
            ),
          },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
    </>
  );
}
