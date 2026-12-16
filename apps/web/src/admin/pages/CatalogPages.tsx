import { EMPLOYEE_ROLES, EMPLOYMENT_STATUS, SUPPLIER_TYPES, VEHICLE_STATUS } from '@entours/shared/constants';
import { authApi } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge, Stars } from '../../components/ui/misc';
import { ResourcePage, str } from '../ResourcePage';
import { Card } from '../ui';

interface Supplier { id: string; name: string; type: keyof typeof SUPPLIER_TYPES; contactName: string | null; phone: string | null; email: string | null; services: string | null; rates: string | null; rating: number | null; notes: string | null; isActive: boolean; _count: { invoices: number } }

export function SuppliersPage() {
  return (
    <ResourcePage<Supplier>
      title="Proveedores"
      subtitle="Transporte, restaurantes, hospedaje, guías y demás aliados. Sus facturas se gestionan en Finanzas → Por pagar."
      path="/admin/suppliers"
      singular="Proveedor"
      writePerm="suppliers.write"
      filters={[{ key: 'type', label: 'Tipo', options: Object.entries(SUPPLIER_TYPES) }, { key: 'active', label: 'Estado', options: [['true', 'Activos'], ['false', 'Inactivos']] }]}
      columns={[
        { header: 'Proveedor', cell: (s) => <div><p className="font-semibold">{s.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{SUPPLIER_TYPES[s.type]}</p></div> },
        { header: 'Contacto', cell: (s) => <div><p>{s.contactName}</p><p className="text-xs text-ink/50 dark:text-white/50">{s.phone}</p></div> },
        { header: 'Calificación', cell: (s) => (s.rating ? <Stars value={s.rating} /> : '—') },
        { header: 'Facturas', cell: (s) => s._count.invoices, className: 'text-right' },
        { header: 'Estado', cell: (s) => <Badge tone={s.isActive ? 'green' : 'muted'}>{s.isActive ? 'Activo' : 'Inactivo'}</Badge> },
      ]}
      empty={(s) => ({ name: str(s?.name), type: s?.type ?? 'TRANSPORT', contactName: str(s?.contactName), phone: str(s?.phone), email: str(s?.email), services: str(s?.services), rates: str(s?.rates), rating: str(s?.rating), notes: str(s?.notes), isActive: s?.isActive ?? true })}
      fields={[
        { name: 'name', label: 'Nombre' },
        { name: 'type', label: 'Tipo', type: 'select', options: Object.entries(SUPPLIER_TYPES) },
        { name: 'contactName', label: 'Persona de contacto', optional: true },
        { name: 'phone', label: 'Teléfono', type: 'tel', optional: true },
        { name: 'email', label: 'Correo', type: 'email', optional: true },
        { name: 'rating', label: 'Calificación (1 a 5)', type: 'select', optional: true, options: [['5', '★★★★★'], ['4', '★★★★'], ['3', '★★★'], ['2', '★★'], ['1', '★']] },
        { name: 'services', label: 'Servicios que ofrece', type: 'textarea', optional: true },
        { name: 'rates', label: 'Tarifas acordadas', type: 'textarea', optional: true },
        { name: 'notes', label: 'Notas', type: 'textarea', optional: true },
        { name: 'isActive', label: 'Proveedor activo', type: 'checkbox' },
      ]}
    />
  );
}

interface Vehicle { id: string; plate: string; model: string; capacity: number; ownership: 'OWN' | 'RENTED'; supplierId: string | null; driverId: string | null; responsible: string | null; status: keyof typeof VEHICLE_STATUS; notes: string | null; driver: { firstName: string; lastName: string } | null; supplier: { name: string } | null }

export function VehiclesPage() {
  const opts = useAsync(async () => {
    const [e, s] = await Promise.all([
      authApi<{ items: { id: string; firstName: string; lastName: string }[] }>('/admin/employees?pageSize=200&role=DRIVER').catch(() => ({ items: [] })),
      authApi<{ items: { id: string; name: string }[] }>('/admin/suppliers?pageSize=200&type=TRANSPORT').catch(() => ({ items: [] })),
    ]);
    return { drivers: e.items.map((d) => [d.id, `${d.firstName} ${d.lastName}`] as [string, string]), suppliers: s.items.map((x) => [x.id, x.name] as [string, string]) };
  }, []);
  return (
    <ResourcePage<Vehicle>
      title="Vehículos"
      subtitle="Flotilla propia y alquilada. Combustible y mantenimiento se registran como gastos ligados al vehículo."
      path="/admin/vehicles"
      singular="Vehículo"
      writePerm="logistics.write"
      filters={[{ key: 'status', label: 'Estado', options: Object.entries(VEHICLE_STATUS) }]}
      columns={[
        { header: 'Placa', cell: (v) => <span className="font-mono font-semibold">{v.plate}</span> },
        { header: 'Modelo', cell: (v) => v.model },
        { header: 'Capacidad', cell: (v) => `${v.capacity} pasajeros` },
        { header: 'Tipo', cell: (v) => (v.ownership === 'OWN' ? 'Propio' : `Alquilado${v.supplier ? ` · ${v.supplier.name}` : ''}`) },
        { header: 'Conductor', cell: (v) => (v.driver ? `${v.driver.firstName} ${v.driver.lastName}` : '—') },
        { header: 'Estado', cell: (v) => <Badge tone={v.status === 'AVAILABLE' ? 'green' : v.status === 'MAINTENANCE' ? 'brand' : 'muted'}>{VEHICLE_STATUS[v.status]}</Badge> },
      ]}
      empty={(v) => ({ plate: str(v?.plate), model: str(v?.model), capacity: str(v?.capacity), ownership: v?.ownership ?? 'RENTED', supplierId: str(v?.supplierId), driverId: str(v?.driverId), responsible: str(v?.responsible), status: v?.status ?? 'AVAILABLE', notes: str(v?.notes) })}
      fields={[
        { name: 'plate', label: 'Placa' },
        { name: 'model', label: 'Marca y modelo' },
        { name: 'capacity', label: 'Capacidad (pasajeros)', type: 'number' },
        { name: 'ownership', label: 'Propiedad', type: 'select', options: [['OWN', 'Propio'], ['RENTED', 'Alquilado']] },
        { name: 'supplierId', label: 'Proveedor (si es alquilado)', type: 'select', optional: true, options: () => opts.data?.suppliers ?? [] },
        { name: 'driverId', label: 'Conductor habitual', type: 'select', optional: true, options: () => opts.data?.drivers ?? [] },
        { name: 'responsible', label: 'Responsable', optional: true },
        { name: 'status', label: 'Estado', type: 'select', options: Object.entries(VEHICLE_STATUS) },
        { name: 'notes', label: 'Notas (mantenimientos, seguro…)', type: 'textarea', optional: true },
      ]}
    />
  );
}

interface Employee { id: string; firstName: string; lastName: string; role: keyof typeof EMPLOYEE_ROLES; position: string | null; phone: string | null; email: string | null; documentId: string | null; status: keyof typeof EMPLOYMENT_STATUS; defaultFee: number | null }

export function EmployeesPage() {
  return (
    <ResourcePage<Employee>
      title="Personal"
      subtitle="Guías, coordinadores, conductores y equipo administrativo, con su historial de salidas y honorarios."
      path="/admin/employees"
      singular="Colaborador"
      writePerm="staff.write"
      filters={[{ key: 'role', label: 'Función', options: Object.entries(EMPLOYEE_ROLES) }, { key: 'status', label: 'Estado', options: Object.entries(EMPLOYMENT_STATUS) }]}
      columns={[
        { header: 'Nombre', cell: (e) => <div><p className="font-semibold">{e.firstName} {e.lastName}</p><p className="text-xs text-ink/50 dark:text-white/50">{e.position}</p></div> },
        { header: 'Función', cell: (e) => EMPLOYEE_ROLES[e.role] },
        { header: 'Teléfono', cell: (e) => e.phone ?? '—' },
        { header: 'Honorario base', cell: (e) => (e.defaultFee != null ? formatMoney(e.defaultFee) : '—'), className: 'tabular-nums' },
        { header: 'Estado', cell: (e) => <Badge tone={e.status === 'ACTIVE' ? 'green' : 'muted'}>{EMPLOYMENT_STATUS[e.status]}</Badge> },
      ]}
      empty={(e) => ({ firstName: str(e?.firstName), lastName: str(e?.lastName), role: e?.role ?? 'GUIDE', position: str(e?.position), phone: str(e?.phone), email: str(e?.email), documentId: str(e?.documentId), status: e?.status ?? 'ACTIVE', defaultFee: str(e?.defaultFee) })}
      fields={[
        { name: 'firstName', label: 'Nombre' },
        { name: 'lastName', label: 'Apellido' },
        { name: 'role', label: 'Función', type: 'select', options: Object.entries(EMPLOYEE_ROLES) },
        { name: 'position', label: 'Cargo', optional: true },
        { name: 'phone', label: 'Teléfono', type: 'tel', optional: true },
        { name: 'email', label: 'Correo', type: 'email', optional: true },
        { name: 'documentId', label: 'Cédula', optional: true },
        { name: 'defaultFee', label: 'Honorario por salida', type: 'number', optional: true },
        { name: 'status', label: 'Estado', type: 'select', options: Object.entries(EMPLOYMENT_STATUS) },
      ]}
      detail={(e) => <EmployeeHistory id={e.id} />}
    />
  );
}

function EmployeeHistory({ id }: { id: string }) {
  const h = useAsync(() => authApi<{ items: { id: string; role: string; fee: number | null; feePaid: boolean; tourDate: { startDate: string; tour: { name: string } } }[]; totals: { fees: number; pending: number } }>(`/admin/employees/${id}/assignments`), [id]);
  if (!h.data) return null;
  return (
    <Card title="Historial de salidas" className="mt-6">
      <p className="mb-3 text-sm">Honorarios: <b>{formatMoney(h.data.totals.fees)}</b> · pendientes de pago: <b className="text-brand-700 dark:text-brand-300">{formatMoney(h.data.totals.pending)}</b></p>
      {!h.data.items.length ? <p className="text-sm text-ink/55 dark:text-white/55">Aún no tiene salidas asignadas.</p> : (
        <ul className="divide-y divide-ink/5 text-sm dark:divide-white/5">
          {h.data.items.map((a) => (
            <li key={a.id} className="flex justify-between gap-3 py-2">
              <span>{formatDate(a.tourDate.startDate, { day: 'numeric', month: 'short', year: 'numeric' })} · {a.tourDate.tour.name} · {a.role}</span>
              <span className="tabular-nums">{a.fee != null ? `${formatMoney(a.fee)} ${a.feePaid ? '✓' : '(pendiente)'}` : '—'}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
