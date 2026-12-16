import { useEffect, useState } from 'react';
import { Phone, MessageCircle, Mail, Users, StickyNote, CheckCircle2, Circle, Plus, type LucideIcon } from 'lucide-react';
import { INTERACTION_TYPES, OPPORTUNITY_STAGES, type OpportunityStage } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { FormError, Modal, useForm, useToast } from '../ui';

/* Piezas del CRM que comparten la ficha de cliente, la oportunidad y el prospecto. */

export interface Person { id: string; firstName: string; lastName: string }
export interface Interaction { id: string; type: keyof typeof INTERACTION_TYPES; summary: string; occurredAt: string; user: Person | null }
export interface Task { id: string; title: string; description: string | null; dueAt: string | null; status: 'OPEN' | 'DONE' | 'CANCELLED'; assignee: Person | null; customer?: Person | null; opportunity?: { id: string; title: string; stage: OpportunityStage } | null; customerId?: string | null; opportunityId?: string | null }

export const fullName = (p?: { firstName: string; lastName: string } | null) => (p ? `${p.firstName} ${p.lastName}` : '—');

export const stageTone: Record<OpportunityStage, 'muted' | 'brand' | 'green' | 'red' | 'dark'> = {
  NEW: 'muted', CONTACTED: 'muted', INTERESTED: 'brand', QUOTE_SENT: 'brand', BOOKING_PENDING: 'brand', BOOKING_CONFIRMED: 'green', WON: 'green', LOST: 'red',
};
export const STAGE_KEYS = Object.keys(OPPORTUNITY_STAGES) as OpportunityStage[];

const icons: Record<keyof typeof INTERACTION_TYPES, LucideIcon> = { CALL: Phone, WHATSAPP: MessageCircle, EMAIL: Mail, MEETING: Users, NOTE: StickyNote };

export const dateTime = (iso: string) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** Personal que puede ser responsable de oportunidades o seguimientos. */
export function useStaff() {
  return useAsync(() => authApi<{ items: Person[] }>('/admin/crm/staff').then((r) => r.items), []);
}

/** Historial de interacciones + formulario para registrar una nueva. */
export function InteractionTimeline({ items, link, onAdded }: { items: Interaction[]; link: { customerId?: string; leadId?: string; opportunityId?: string }; onAdded: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const f = useForm({ type: 'WHATSAPP', summary: '' });
  const save = f.submit(async (v) => {
    await authApi('/admin/crm/interactions', { method: 'POST', json: { ...v, ...link } });
    f.setValues({ type: v.type, summary: '' });
    toast('Interacción registrada');
    onAdded();
  });
  return (
    <div>
      {can('crm.write') && (
        <form onSubmit={save} className="mb-5 rounded-xl border border-ink/8 p-3 dark:border-white/10">
          <FormError message={f.formError} />
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <SelectInput label="Tipo" {...f.field('type')}>{Object.entries(INTERACTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
            <TextArea label="¿Qué se habló?" className="min-h-[3.25rem]" {...f.field('summary')} />
          </div>
          <div className="mt-2 flex justify-end"><Button size="sm" type="submit" loading={f.saving}>Registrar</Button></div>
        </form>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-ink/50 dark:text-white/50">Sin interacciones registradas.</p>
      ) : (
        <ol className="space-y-3">
          {items.map((i) => {
            const Icon = icons[i.type];
            return (
              <li key={i.id} className="flex gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600 dark:bg-white/10 dark:text-brand-300"><Icon className="size-4" aria-hidden /></span>
                <div className="min-w-0">
                  <p className="text-xs text-ink/50 dark:text-white/50">{INTERACTION_TYPES[i.type]} · {dateTime(i.occurredAt)}{i.user ? ` · ${fullName(i.user)}` : ''}</p>
                  <p className="whitespace-pre-line text-sm">{i.summary}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function dueLabel(t: Pick<Task, 'dueAt' | 'status'>) {
  if (!t.dueAt) return { text: 'Sin fecha', late: false };
  const late = t.status === 'OPEN' && new Date(t.dueAt).getTime() < Date.now();
  return { text: dateTime(t.dueAt), late };
}

/** Lista de seguimientos con casilla para completarlos. */
export function TaskList({ items, onChanged, showLink }: { items: Task[]; onChanged: () => void; showLink?: boolean }) {
  const { can } = useAuth();
  const toast = useToast();
  const toggle = async (t: Task) => {
    try {
      await authApi(`/admin/crm/tasks/${t.id}/status`, { method: 'PATCH', json: { status: t.status === 'OPEN' ? 'DONE' : 'OPEN' } });
      toast(t.status === 'OPEN' ? 'Seguimiento completado' : 'Seguimiento reabierto');
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  if (!items.length) return <p className="text-sm text-ink/50 dark:text-white/50">Sin seguimientos.</p>;
  return (
    <ul className="divide-y divide-ink/5 dark:divide-white/5">
      {items.map((t) => {
        const due = dueLabel(t);
        return (
          <li key={t.id} className="flex items-start gap-3 py-2.5">
            <button
              type="button"
              disabled={!can('crm.write') || t.status === 'CANCELLED'}
              onClick={() => toggle(t)}
              aria-label={t.status === 'OPEN' ? `Marcar “${t.title}” como hecha` : `Reabrir “${t.title}”`}
              className="mt-0.5 text-ink/40 hover:text-jungle-600 disabled:opacity-40 dark:text-white/40"
            >
              {t.status === 'DONE' ? <CheckCircle2 className="size-5 text-jungle-600" /> : <Circle className="size-5" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${t.status !== 'OPEN' ? 'text-ink/45 line-through dark:text-white/45' : ''}`}>{t.title}</p>
              {t.description && <p className="text-sm text-ink/60 dark:text-white/60">{t.description}</p>}
              <p className="text-xs text-ink/50 dark:text-white/50">
                <span className={due.late ? 'font-semibold text-red-600 dark:text-red-300' : ''}>{due.late ? 'Vencido · ' : ''}{due.text}</span>
                {' · '}{fullName(t.assignee)}
                {showLink && t.customer && <> · {fullName(t.customer)}</>}
                {showLink && t.opportunity && <> · {t.opportunity.title}</>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Convierte una fecha ISO a valor de <input type="datetime-local"> en hora local. */
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

export function TaskFormButton({ link, onSaved, label = 'Nuevo seguimiento' }: { link: { customerId?: string; opportunityId?: string }; onSaved: () => void; label?: string }) {
  const { can, user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!can('crm.write')) return null;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Plus className="size-4" />{label}</Button>
      <TaskModal open={open} onClose={() => setOpen(false)} task={null} defaults={{ ...link, assigneeId: user?.id }} onSaved={onSaved} />
    </>
  );
}

export function TaskModal({ open, onClose, task, defaults = {}, onSaved }: { open: boolean; onClose: () => void; task: Task | null; defaults?: { customerId?: string; opportunityId?: string; assigneeId?: string }; onSaved: () => void }) {
  const staff = useStaff();
  const toast = useToast();
  const empty = () => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    dueAt: toLocalInput(task?.dueAt ?? null),
    assigneeId: task?.assignee?.id ?? defaults.assigneeId ?? '',
    customerId: task?.customerId ?? defaults.customerId ?? '',
    opportunityId: task?.opportunityId ?? defaults.opportunityId ?? '',
  });
  const f = useForm(empty());
  useEffect(() => { if (open) f.setValues(empty()); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    const json = { ...v, dueAt: v.dueAt ? new Date(v.dueAt).toISOString() : '' };
    await authApi(task ? `/admin/crm/tasks/${task.id}` : '/admin/crm/tasks', { method: task ? 'PUT' : 'POST', json });
    toast(task ? 'Seguimiento actualizado' : 'Seguimiento creado');
    onClose();
    onSaved();
  });
  return (
    <Modal open={open} onClose={onClose} title={task ? 'Editar seguimiento' : 'Nuevo seguimiento'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
      <FormError message={f.formError} />
      <form onSubmit={save} className="grid gap-4">
        <TextInput label="Qué hay que hacer" placeholder="Llamar para confirmar el abono" {...f.field('title')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Para cuándo" type="datetime-local" optional {...f.field('dueAt')} />
          <SelectInput label="Responsable" {...f.field('assigneeId')}>
            <option value="">Yo</option>
            {staff.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
          </SelectInput>
        </div>
        <TextArea label="Detalles" optional className="min-h-20" {...f.field('description')} />
      </form>
    </Modal>
  );
}
