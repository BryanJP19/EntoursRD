import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Printer, Trash2, UserPlus } from 'lucide-react';
import { ATTENDANCE_STATUS, BOOKING_STATUS, EMPLOYEE_ROLES, type BookingStatus } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextInput } from '../../components/ui/Field';
import { Card, FormError, Modal, PageTitle, Spinner, useForm, useToast } from '../ui';

interface Assignment { id: string; role: string; fee: number | null; feePaid: boolean; employee: { id: string; firstName: string; lastName: string } | null; vehicle: { id: string; plate: string; capacity: number } | null }
interface Departure { id: string; startDate: string; capacity: number; seatsBooked: number; status: string; tour: { id: string; name: string }; assignments: Assignment[] }

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const WEEK = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Calendario de salidas con cupos y equipo asignado. */
export function OperationsPage() {
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1)); });
  const [open, setOpen] = useState<string | null>(null);
  const from = ymd(month);
  const to = ymd(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)));
  const deps = useAsync(() => authApi<{ items: Departure[] }>(`/admin/operations/departures?from=${from}&to=${to}`).then((r) => r.items), [from]);

  const cells = useMemo(() => {
    const first = (month.getUTCDay() + 6) % 7; // lunes = 0
    const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), i + 1)))];
  }, [month]);
  const byDay = useMemo(() => {
    const m = new Map<string, Departure[]>();
    for (const d of deps.data ?? []) m.set(d.startDate.slice(0, 10), [...(m.get(d.startDate.slice(0, 10)) ?? []), d]);
    return m;
  }, [deps.data]);
  const shift = (n: number) => setMonth((m) => new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + n, 1)));
  const today = ymd(new Date());

  return (
    <>
      <PageTitle
        title="Operación"
        subtitle="Salidas del mes, cupos, guías, vehículos y lista de pasajeros."
        actions={
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Mes anterior" onClick={() => shift(-1)}><ChevronLeft className="size-4" /></Button>
            <span className="min-w-36 text-center font-semibold capitalize">{month.toLocaleDateString('es-DO', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
            <Button size="sm" variant="ghost" aria-label="Mes siguiente" onClick={() => shift(1)}><ChevronRight className="size-4" /></Button>
          </div>
        }
      />
      {deps.error && <p className="mb-3 text-red-600">{deps.error.message}</p>}
      <div className="overflow-hidden rounded-2xl border border-ink/8 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="grid grid-cols-7 border-b border-ink/8 text-center text-xs font-semibold uppercase text-ink/50 dark:border-white/10 dark:text-white/50">{WEEK.map((w) => <div key={w} className="py-2">{w}</div>)}</div>
        <div className="grid grid-cols-7">
          {cells.map((d, i) => {
            const key = d ? ymd(d) : `e${i}`;
            const list = d ? byDay.get(ymd(d)) ?? [] : [];
            return (
              <div key={key} className={`min-h-24 border-b border-r border-ink/5 p-1.5 dark:border-white/5 ${!d ? 'bg-sand/50 dark:bg-white/[0.02]' : ''}`}>
                {d && <p className={`mb-1 text-xs font-semibold ${ymd(d) === today ? 'inline-grid size-6 place-items-center rounded-full bg-brand-500 text-white' : 'text-ink/50 dark:text-white/50'}`}>{d.getUTCDate()}</p>}
                {list.map((dep) => {
                  const staffed = dep.assignments.some((a) => a.employee) && dep.assignments.some((a) => a.vehicle);
                  return (
                    <button key={dep.id} onClick={() => setOpen(dep.id)} className={`mb-1 block w-full truncate rounded-md px-1.5 py-1 text-left text-[11px] font-semibold leading-tight ${dep.status === 'CANCELLED' ? 'bg-red-50 text-red-700 line-through dark:bg-red-500/15 dark:text-red-300' : 'bg-brand-50 text-brand-800 hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-200'}`}>
                      {dep.tour.name}
                      <span className="block font-normal opacity-75">{dep.seatsBooked}/{dep.capacity} cupos{staffed ? '' : ' · falta equipo'}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {deps.loading && !deps.data && <div className="grid place-items-center py-6"><Spinner /></div>}
      <ManifestModal id={open} onClose={() => setOpen(null)} onChanged={deps.reload} />
    </>
  );
}

interface Manifest {
  id: string; startDate: string; capacity: number; seatsBooked: number; departureTime: string | null;
  tour: { name: string; meetingPoint: string };
  bookings: { id: string; code: string; status: BookingStatus; total: number; amountPaid: number; customer: { firstName: string; lastName: string; phone: string }; participants: { id: string; fullName: string; type: string; seatNumber: number | null; attendance: keyof typeof ATTENDANCE_STATUS }[] }[];
  assignments: (Assignment & { employee: { id: string; firstName: string; lastName: string; role: keyof typeof EMPLOYEE_ROLES; phone: string | null } | null })[];
}

function ManifestModal({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const m = useAsync(() => (id ? authApi<{ departure: Manifest }>(`/admin/operations/departures/${id}/manifest`).then((r) => r.departure) : Promise.resolve(null)), [id]);
  const d = m.data;
  const write = can('logistics.write');
  const call = async (path: string, method: string, json?: unknown, msg?: string) => {
    try {
      await authApi(path, { method, json });
      m.reload();
      onChanged();
      if (msg) toast(msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Error', 'error');
    }
  };
  const present = d?.bookings.flatMap((b) => b.participants).filter((p) => p.attendance === 'PRESENT').length ?? 0;
  const total = d?.bookings.reduce((a, b) => a + b.participants.length, 0) ?? 0;

  return (
    <Modal open={!!id} onClose={onClose} title={d ? `${d.tour.name} · ${formatDate(d.startDate, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Salida'} wide>
      {!d ? <div className="grid place-items-center py-16"><Spinner /></div> : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{d.tour.meetingPoint}{d.departureTime ? ` · ${d.departureTime}` : ''} · <b>{d.seatsBooked}/{d.capacity}</b> cupos · asistencia {present}/{total}</p>
            <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="size-4" />Imprimir lista</Button>
          </div>

          <Card title="Equipo y transporte">
            {!d.assignments.length && <p className="text-ink/55 dark:text-white/55">Sin guía ni vehículo asignado.</p>}
            <ul className="divide-y divide-ink/5 dark:divide-white/5">
              {d.assignments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="flex-1">
                    <b>{a.role}</b> · {a.employee ? `${a.employee.firstName} ${a.employee.lastName}` : ''}{a.vehicle ? `${a.employee ? ' · ' : ''}${a.vehicle.plate} (${a.vehicle.capacity} pl.)` : ''}
                  </span>
                  {a.fee != null && (
                    <label className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" className="accent-brand-500" disabled={!write} checked={a.feePaid} onChange={(e) => call(`/admin/operations/assignments/${a.id}`, 'PATCH', { feePaid: e.target.checked }, 'Honorario actualizado')} />
                      Honorario {formatMoney(a.fee)} pagado
                    </label>
                  )}
                  {write && <button aria-label="Quitar asignación" className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15" onClick={() => call(`/admin/operations/assignments/${a.id}`, 'DELETE', undefined, 'Asignación eliminada')}><Trash2 className="size-4" /></button>}
                </li>
              ))}
            </ul>
            {write && <AssignForm departureId={d.id} onDone={() => { m.reload(); onChanged(); toast('Asignado'); }} />}
          </Card>

          <section>
            <h3 className="mb-2 font-bold">Lista de pasajeros</h3>
            {!d.bookings.length && <p className="text-ink/55 dark:text-white/55">Aún no hay reservas para esta salida.</p>}
            <div className="space-y-3">
              {d.bookings.map((b) => (
                <div key={b.id} className="rounded-xl border border-ink/8 p-3 dark:border-white/10">
                  <p className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold">{b.code}</span>
                    <span>{b.customer.firstName} {b.customer.lastName} · {b.customer.phone}</span>
                    <Badge tone={b.total - b.amountPaid > 0 ? 'brand' : 'green'}>{BOOKING_STATUS[b.status]}{b.total - b.amountPaid > 0 ? ` · debe ${formatMoney(b.total - b.amountPaid)}` : ''}</Badge>
                  </p>
                  <ul className="space-y-1">
                    {b.participants.map((p) => (
                      <li key={p.id} className="flex items-center gap-2">
                        <span className="flex-1">{p.fullName}{p.type === 'CHILD' ? ' (niño)' : ''}</span>
                        <div role="group" aria-label={`Asistencia de ${p.fullName}`} className="flex gap-1">
                          {(['PRESENT', 'ABSENT'] as const).map((s) => (
                            <button
                              key={s}
                              disabled={!write}
                              aria-pressed={p.attendance === s}
                              onClick={() => call(`/admin/operations/participants/${p.id}/attendance`, 'PATCH', { attendance: p.attendance === s ? 'PENDING' : s })}
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.attendance === s ? (s === 'PRESENT' ? 'bg-jungle-500 text-white' : 'bg-red-600 text-white') : 'bg-sand text-ink/60 dark:bg-white/10 dark:text-white/60'}`}
                            >
                              {ATTENDANCE_STATUS[s]}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

function AssignForm({ departureId, onDone }: { departureId: string; onDone: () => void }) {
  const opts = useAsync(async () => {
    const [e, v] = await Promise.all([
      authApi<{ items: { id: string; firstName: string; lastName: string; role: keyof typeof EMPLOYEE_ROLES; defaultFee: number | null; status: string }[] }>('/admin/employees?pageSize=200&status=ACTIVE'),
      authApi<{ items: { id: string; plate: string; model: string; capacity: number; status: string }[] }>('/admin/vehicles?pageSize=200'),
    ]);
    return { employees: e.items, vehicles: v.items.filter((x) => x.status !== 'INACTIVE' && x.status !== 'MAINTENANCE') };
  }, []);
  const f = useForm({ employeeId: '', vehicleId: '', role: 'Guía principal', fee: '' });
  const save = f.submit(async (v) => { await authApi(`/admin/operations/departures/${departureId}/assignments`, { method: 'POST', json: v }); f.setValues({ employeeId: '', vehicleId: '', role: 'Guía principal', fee: '' }); onDone(); });
  return (
    <form onSubmit={save} className="mt-4 border-t border-ink/8 pt-4 dark:border-white/10">
      <FormError message={f.formError} />
      <div className="grid gap-3 sm:grid-cols-4">
        <SelectInput label="Persona" optional {...f.field('employeeId')} onChange={(e) => { f.set('employeeId', e.target.value); const emp = opts.data?.employees.find((x) => x.id === e.target.value); if (emp?.defaultFee != null) f.set('fee', String(emp.defaultFee)); }}>
          <option value="">—</option>
          {opts.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} ({EMPLOYEE_ROLES[e.role]})</option>)}
        </SelectInput>
        <SelectInput label="Vehículo" optional {...f.field('vehicleId')}>
          <option value="">—</option>
          {opts.data?.vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.model} ({v.capacity})</option>)}
        </SelectInput>
        <TextInput label="Función" {...f.field('role')} />
        <TextInput label="Honorario" optional type="number" min={0} {...f.field('fee')} />
      </div>
      <div className="mt-3 flex justify-end"><Button type="submit" size="sm" loading={f.saving}><UserPlus className="size-4" />Asignar</Button></div>
    </form>
  );
}
