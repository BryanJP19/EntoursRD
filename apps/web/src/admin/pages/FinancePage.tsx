import { useState } from 'react';
import { Plus, Paperclip, Ban } from 'lucide-react';
import { PAYABLE_STATUS, PAYMENT_METHODS, BOOKING_STATUS, type BookingStatus, type PaymentMethod } from '@entours/shared/constants';
import { authApi, openProtectedFile, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextInput } from '../../components/ui/Field';
import { DataTable, FilterSelect, FormError, Kpi, Modal, PageTitle, Pagination, SearchInput, Tabs, VoidDialog, useForm, useList, useToast } from '../ui';
import { usePeriod } from '../period';
import { ACCEPTED_FILES, uploadDocument } from '../documents';
import { BookingModal, bookingTone } from './BookingsPage';

type TabKey = 'expenses' | 'incomes' | 'receivables' | 'payables';
const today = () => new Date().toISOString().slice(0, 10);
const methods = Object.entries(PAYMENT_METHODS).map(([k, m]) => [k, m.label] as [string, string]);

export function FinancePage() {
  const { can } = useAuth();
  const fin = can('finance.read');
  const [tab, setTab] = useState<TabKey>(fin ? 'expenses' : 'receivables');
  return (
    <>
      <PageTitle title="Finanzas" subtitle="Gastos, otros ingresos, cuentas por cobrar y por pagar. Nada se borra: los movimientos se anulan con motivo." />
      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'expenses', label: 'Gastos', hidden: !fin },
          { key: 'incomes', label: 'Otros ingresos', hidden: !fin },
          { key: 'receivables', label: 'Por cobrar' },
          { key: 'payables', label: 'Por pagar', hidden: !fin },
        ]}
      />
      {tab === 'expenses' && <Expenses />}
      {tab === 'incomes' && <Incomes />}
      {tab === 'receivables' && <Receivables />}
      {tab === 'payables' && <Payables />}
      <p className="mt-6 text-xs text-ink/50 dark:text-white/50">
        Este módulo es un control interno de gestión. No sustituye la contabilidad formal ni emite comprobantes fiscales; la facturación electrónica (e-CF) de la DGII queda pendiente de implementar y validar.
      </p>
    </>
  );
}

/* ───────── Gastos ───────── */

interface Expense {
  id: string; description: string; amount: number; date: string; responsible: string; paymentMethod: PaymentMethod; status: 'ACTIVE' | 'VOIDED'; receiptDocId: string | null;
  category: { id: string; name: string }; supplier: { name: string } | null; vehicle: { plate: string } | null; tourDate: { startDate: string; tour: { name: string } } | null;
}

function useFinanceOptions() {
  return useAsync(async () => {
    const [cats, deps, sups, vehs] = await Promise.all([
      authApi<{ items: { id: string; name: string }[] }>('/admin/finance/expense-categories'),
      authApi<{ items: { id: string; startDate: string; tour: { name: string } }[] }>(`/admin/operations/departures?from=${new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10)}&to=${new Date(Date.now() + 180 * 864e5).toISOString().slice(0, 10)}`).catch(() => ({ items: [] })),
      authApi<{ items: { id: string; name: string }[] }>('/admin/suppliers?pageSize=200&active=true').catch(() => ({ items: [] })),
      authApi<{ items: { id: string; plate: string; model: string }[] }>('/admin/vehicles?pageSize=200').catch(() => ({ items: [] })),
    ]);
    return { cats: cats.items, deps: deps.items, sups: sups.items, vehs: vehs.items };
  }, []);
}

function Expenses() {
  const { can } = useAuth();
  const toast = useToast();
  const period = usePeriod();
  const [q, setQ] = useState('');
  const [categoryId, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const opts = useFinanceOptions();
  const list = useList<Expense>('/admin/finance/expenses', { from: period.from, to: period.to, q, categoryId, status, page, pageSize: 25 });
  const write = can('finance.write');
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {period.control}
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Descripción o responsable" />
        <FilterSelect label="Categoría" value={categoryId} onChange={(v) => { setCategory(v); setPage(1); }} options={(opts.data?.cats ?? []).map((c) => [c.id, c.name])} />
        <select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-xl border border-ink/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-neutral-900"><option value="">Vigentes</option><option value="VOIDED">Anulados</option></select>
        <div className="flex-1" />
        {write && <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Registrar gasto</Button>}
      </div>
      {list.data && <div className="mb-4 max-w-xs"><Kpi label={status === 'VOIDED' ? 'Total anulado' : 'Total del periodo'} tone="bad" value={formatMoney(list.data.sum ?? 0)} hint={`${list.data.total} movimientos`} /></div>}
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRowClick={write ? (e) => e.status === 'ACTIVE' && setEditing(e) : undefined}
        empty="Sin gastos en este periodo."
        columns={[
          { header: 'Fecha', cell: (e) => formatDate(e.date, { day: 'numeric', month: 'short' }) },
          { header: 'Concepto', cell: (e) => <div><p className="font-semibold">{e.description}</p><p className="text-xs text-ink/50 dark:text-white/50">{[e.category.name, e.supplier?.name, e.vehicle?.plate, e.tourDate && `${e.tourDate.tour.name} ${formatDate(e.tourDate.startDate, { day: 'numeric', month: 'short' })}`].filter(Boolean).join(' · ')}</p></div> },
          { header: 'Responsable', cell: (e) => <div><p>{e.responsible}</p><p className="text-xs text-ink/50 dark:text-white/50">{PAYMENT_METHODS[e.paymentMethod].label}</p></div> },
          { header: 'Monto', cell: (e) => <span className={e.status === 'VOIDED' ? 'line-through opacity-60' : ''}>{formatMoney(e.amount)}</span>, className: 'text-right tabular-nums' },
          { header: '', cell: (e) => (
            <div className="flex justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
              {e.receiptDocId && <button aria-label="Ver comprobante" title="Ver comprobante" className="rounded p-1.5 hover:bg-ink/5 dark:hover:bg-white/10" onClick={() => openProtectedFile(`/admin/documents/${e.receiptDocId}/file`).catch((err) => toast(err.message, 'error'))}><Paperclip className="size-4" /></button>}
              {write && e.status === 'ACTIVE' && <button aria-label="Anular gasto" title="Anular" className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15" onClick={() => setVoiding(e)}><Ban className="size-4" /></button>}
            </div>
          ) },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <ExpenseModal item={editing} options={opts.data} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); toast('Gasto guardado'); }} />
      <VoidDialog open={!!voiding} title="Anular gasto" onClose={() => setVoiding(null)} onConfirm={async (reason) => { await authApi(`/admin/finance/expenses/${voiding!.id}/void`, { method: 'POST', json: { reason } }); list.reload(); toast('Gasto anulado'); }} />
    </>
  );
}

function ExpenseModal({ item, options, onClose, onSaved }: { item: Expense | 'new' | null; options: ReturnType<typeof useFinanceOptions>['data']; onClose: () => void; onSaved: () => void }) {
  const { user, can } = useAuth();
  const e = item && item !== 'new' ? (item as Expense & { categoryId?: string; tourDateId?: string; supplierId?: string; vehicleId?: string }) : null;
  const f = useForm({ categoryId: '', description: '', amount: '', date: today(), responsible: '', paymentMethod: 'CASH', tourDateId: '', supplierId: '', vehicleId: '', receiptDocId: '' });
  const [file, setFile] = useState<File | null>(null);
  const [lastItem, setLast] = useState<typeof item>(null);
  if (item !== lastItem) {
    setLast(item);
    setFile(null);
    f.setValues({
      categoryId: e?.categoryId ?? e?.category.id ?? '', description: e?.description ?? '', amount: e ? String(e.amount) : '', date: e?.date.slice(0, 10) ?? today(),
      responsible: e?.responsible ?? (user ? `${user.firstName} ${user.lastName}` : ''), paymentMethod: e?.paymentMethod ?? 'CASH',
      tourDateId: e?.tourDateId ?? '', supplierId: e?.supplierId ?? '', vehicleId: e?.vehicleId ?? '', receiptDocId: e?.receiptDocId ?? '',
    });
  }
  const save = f.submit(async (v) => {
    const receiptDocId = file ? await uploadDocument(file, { title: `Comprobante: ${v.description || 'gasto'}`, category: 'Comprobante', entityType: 'expense' }) : v.receiptDocId;
    await authApi(e ? `/admin/finance/expenses/${e.id}` : '/admin/finance/expenses', { method: e ? 'PUT' : 'POST', json: { ...v, receiptDocId } });
    onSaved();
  });
  return (
    <Modal open={!!item} onClose={onClose} title={e ? 'Editar gasto' : 'Registrar gasto'} wide footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
      <FormError message={f.formError} />
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <SelectInput label="Categoría" {...f.field('categoryId')}><option value="">Elige…</option>{options?.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectInput>
        <TextInput label="Monto (RD$)" type="number" min={0} step="0.01" {...f.field('amount')} />
        <div className="sm:col-span-2"><TextInput label="Descripción" {...f.field('description')} /></div>
        <TextInput label="Fecha" type="date" {...f.field('date')} />
        <SelectInput label="Método de pago" {...f.field('paymentMethod')}>{methods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
        <TextInput label="Responsable" {...f.field('responsible')} />
        <SelectInput label="Salida relacionada" optional hint="Para calcular la rentabilidad real" {...f.field('tourDateId')}><option value="">—</option>{options?.deps.map((d) => <option key={d.id} value={d.id}>{formatDate(d.startDate, { day: 'numeric', month: 'short' })} · {d.tour.name}</option>)}</SelectInput>
        <SelectInput label="Proveedor" optional {...f.field('supplierId')}><option value="">—</option>{options?.sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectInput>
        <SelectInput label="Vehículo" optional hint="Combustible, mantenimiento…" {...f.field('vehicleId')}><option value="">—</option>{options?.vehs.map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.model}</option>)}</SelectInput>
        {can('documents.write') && (
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold text-ink/80 dark:text-white/80">Comprobante <span className="font-normal text-ink/45 dark:text-white/40">(opcional · PDF o foto)</span></span>
            <input type="file" accept={ACCEPTED_FILES} onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
            {f.values.receiptDocId && !file && <span className="mt-1 block text-xs text-ink/55 dark:text-white/55">Ya tiene un comprobante adjunto.</span>}
          </label>
        )}
      </form>
    </Modal>
  );
}

/* ───────── Otros ingresos ───────── */

interface Income { id: string; description: string; amount: number; date: string; method: PaymentMethod; status: 'ACTIVE' | 'VOIDED' }

function Incomes() {
  const { can } = useAuth();
  const toast = useToast();
  const period = usePeriod();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<Income | null>(null);
  const list = useList<Income>('/admin/finance/other-incomes', { from: period.from, to: period.to, page, pageSize: 25 });
  const f = useForm({ description: '', amount: '', date: today(), method: 'TRANSFER' });
  const save = f.submit(async (v) => { await authApi('/admin/finance/other-incomes', { method: 'POST', json: v }); setCreating(false); list.reload(); toast('Ingreso registrado'); });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {period.control}
        <div className="flex-1" />
        {can('finance.write') && <Button size="sm" onClick={() => { f.setValues({ description: '', amount: '', date: today(), method: 'TRANSFER' }); setCreating(true); }}><Plus className="size-4" />Registrar ingreso</Button>}
      </div>
      <p className="mb-4 text-sm text-ink/55 dark:text-white/55">Ingresos que no vienen de reservas (patrocinios, alquileres, ventas de artículos…). Los pagos de reservas se registran en cada reserva.</p>
      {list.data && <div className="mb-4 max-w-xs"><Kpi label="Total del periodo" tone="good" value={formatMoney(list.data.sum ?? 0)} /></div>}
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        empty="Sin otros ingresos en este periodo."
        columns={[
          { header: 'Fecha', cell: (i) => formatDate(i.date, { day: 'numeric', month: 'short' }) },
          { header: 'Descripción', cell: (i) => i.description },
          { header: 'Método', cell: (i) => PAYMENT_METHODS[i.method].label },
          { header: 'Monto', cell: (i) => formatMoney(i.amount), className: 'text-right tabular-nums' },
          { header: '', cell: (i) => can('finance.write') && <button aria-label="Anular ingreso" className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15" onClick={() => setVoiding(i)}><Ban className="size-4" /></button> },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <Modal open={creating} onClose={() => setCreating(false)} title="Registrar otro ingreso" footer={<><Button variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
        <FormError message={f.formError} />
        <form onSubmit={save} className="space-y-4">
          <TextInput label="Descripción" {...f.field('description')} />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextInput label="Monto" type="number" min={0} {...f.field('amount')} />
            <TextInput label="Fecha" type="date" {...f.field('date')} />
            <SelectInput label="Método" {...f.field('method')}>{methods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
          </div>
        </form>
      </Modal>
      <VoidDialog open={!!voiding} title="Anular ingreso" onClose={() => setVoiding(null)} onConfirm={async (reason) => { await authApi(`/admin/finance/other-incomes/${voiding!.id}/void`, { method: 'POST', json: { reason } }); list.reload(); toast('Ingreso anulado'); }} />
    </>
  );
}

/* ───────── Por cobrar ───────── */

interface Receivable { id: string; code: string; status: BookingStatus; total: number; amountPaid: number; balance: number; customer: { firstName: string; lastName: string; phone: string }; tourDate: { startDate: string; tour: { name: string } } }

function Receivables() {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const list = useList<Receivable>('/admin/finance/receivables', { page, pageSize: 25 });
  const now = Date.now();
  return (
    <>
      {list.data && <div className="mb-4 max-w-xs"><Kpi label="Total por cobrar" tone="brand" value={formatMoney(list.data.sum ?? 0)} hint={`${list.data.total} reservas con saldo`} /></div>}
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRowClick={(r) => setOpen(r.id)}
        empty="No hay saldos pendientes."
        columns={[
          { header: 'Salida', cell: (r) => { const late = new Date(r.tourDate.startDate).getTime() < now; return <span className={late ? 'font-semibold text-red-600 dark:text-red-300' : ''}>{formatDate(r.tourDate.startDate, { day: 'numeric', month: 'short' })}{late ? ' · vencida' : ''}</span>; } },
          { header: 'Reserva', cell: (r) => <div><p className="font-mono font-semibold">{r.code}</p><p className="text-xs text-ink/50 dark:text-white/50">{r.tourDate.tour.name}</p></div> },
          { header: 'Cliente', cell: (r) => <div><p>{r.customer.firstName} {r.customer.lastName}</p><p className="text-xs text-ink/50 dark:text-white/50">{r.customer.phone}</p></div> },
          { header: 'Estado', cell: (r) => <Badge tone={bookingTone[r.status]}>{BOOKING_STATUS[r.status]}</Badge> },
          { header: 'Pagado', cell: (r) => `${formatMoney(r.amountPaid)} de ${formatMoney(r.total)}`, className: 'tabular-nums' },
          { header: 'Saldo', cell: (r) => <b>{formatMoney(r.balance)}</b>, className: 'text-right tabular-nums' },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <BookingModal id={open} onClose={() => setOpen(null)} onChanged={list.reload} />
    </>
  );
}

/* ───────── Por pagar ───────── */

interface Invoice { id: string; concept: string; number: string | null; amount: number; amountPaid: number; issueDate: string; dueDate: string; status: keyof typeof PAYABLE_STATUS; documentId: string | null; supplier: { id: string; name: string }; payments: { id: string; amount: number; method: PaymentMethod; paidAt: string; reference: string | null }[] }

function Payables() {
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState('OPEN');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [voiding, setVoiding] = useState<Invoice | null>(null);
  const list = useList<Invoice>('/admin/finance/payables', { status, q, page, pageSize: 25 });
  const sups = useAsync(() => authApi<{ items: { id: string; name: string }[] }>('/admin/suppliers?pageSize=200&active=true').then((r) => r.items), []);
  const write = can('finance.write');
  const nf = useForm({ supplierId: '', concept: '', number: '', amount: '', issueDate: today(), dueDate: today() });
  const [file, setFile] = useState<File | null>(null);
  const create = nf.submit(async (v) => {
    const documentId = file ? await uploadDocument(file, { title: `Factura ${v.number || v.concept}`, category: 'Factura', entityType: 'supplier', entityId: v.supplierId }) : '';
    await authApi('/admin/finance/payables', { method: 'POST', json: { ...v, documentId } });
    setCreating(false);
    list.reload();
    toast('Factura registrada');
  });
  const pf = useForm({ amount: '', method: 'TRANSFER', reference: '', paidAt: today() });
  const pay = pf.submit(async (v) => { await authApi(`/admin/finance/payables/${paying!.id}/payments`, { method: 'POST', json: v }); setPaying(null); list.reload(); toast('Pago registrado y gasto creado'); });
  const now = Date.now();

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Proveedor, concepto o número" />
        <select aria-label="Estado" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-xl border border-ink/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-neutral-900">
          <option value="OPEN">Pendientes</option>
          {Object.entries(PAYABLE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="flex-1" />
        {write && <Button size="sm" onClick={() => { nf.setValues({ supplierId: '', concept: '', number: '', amount: '', issueDate: today(), dueDate: today() }); setFile(null); setCreating(true); }}><Plus className="size-4" />Registrar factura</Button>}
      </div>
      {list.data && status === 'OPEN' && <div className="mb-4 max-w-xs"><Kpi label="Saldo pendiente" value={formatMoney(list.data.sum ?? 0)} hint={`${list.data.total} facturas`} /></div>}
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRowClick={write ? (i) => { if (i.status === 'PENDING' || i.status === 'PARTIAL') { pf.setValues({ amount: String(i.amount - i.amountPaid), method: 'TRANSFER', reference: '', paidAt: today() }); setPaying(i); } } : undefined}
        empty="No hay facturas con este estado."
        columns={[
          { header: 'Vence', cell: (i) => { const late = i.status !== 'PAID' && i.status !== 'VOIDED' && new Date(i.dueDate).getTime() < now; return <span className={late ? 'font-semibold text-red-600 dark:text-red-300' : ''}>{formatDate(i.dueDate, { day: 'numeric', month: 'short' })}{late ? ' · vencida' : ''}</span>; } },
          { header: 'Proveedor', cell: (i) => <div><p className="font-semibold">{i.supplier.name}</p><p className="text-xs text-ink/50 dark:text-white/50">{i.concept}{i.number ? ` · No. ${i.number}` : ''}</p></div> },
          { header: 'Estado', cell: (i) => <Badge tone={i.status === 'PAID' ? 'green' : i.status === 'VOIDED' ? 'muted' : 'brand'}>{PAYABLE_STATUS[i.status]}</Badge> },
          { header: 'Pagado', cell: (i) => `${formatMoney(i.amountPaid)} de ${formatMoney(i.amount)}`, className: 'tabular-nums' },
          { header: 'Saldo', cell: (i) => <b>{formatMoney(i.amount - i.amountPaid)}</b>, className: 'text-right tabular-nums' },
          { header: '', cell: (i) => (
            <div className="flex justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
              {i.documentId && <button aria-label="Ver factura" className="rounded p-1.5 hover:bg-ink/5 dark:hover:bg-white/10" onClick={() => openProtectedFile(`/admin/documents/${i.documentId}/file`).catch((err) => toast(err.message, 'error'))}><Paperclip className="size-4" /></button>}
              {write && i.status === 'PENDING' && <button aria-label="Anular factura" className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15" onClick={() => setVoiding(i)}><Ban className="size-4" /></button>}
            </div>
          ) },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}

      <Modal open={creating} onClose={() => setCreating(false)} title="Registrar factura de proveedor" wide footer={<><Button variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button><Button loading={nf.saving} onClick={() => create()}>Guardar</Button></>}>
        <FormError message={nf.formError} />
        <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
          <SelectInput label="Proveedor" hint={!sups.data?.length ? 'Primero crea el proveedor en Proveedores.' : undefined} {...nf.field('supplierId')}><option value="">Elige…</option>{sups.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectInput>
          <TextInput label="Número de factura" optional {...nf.field('number')} />
          <div className="sm:col-span-2"><TextInput label="Concepto" {...nf.field('concept')} /></div>
          <TextInput label="Monto" type="number" min={0} step="0.01" {...nf.field('amount')} />
          <div />
          <TextInput label="Fecha de emisión" type="date" {...nf.field('issueDate')} />
          <TextInput label="Fecha de vencimiento" type="date" {...nf.field('dueDate')} />
          {can('documents.write') && (
            <label className="block sm:col-span-2">
              <span className="text-sm font-semibold">Archivo de la factura <span className="font-normal text-ink/45 dark:text-white/40">(opcional)</span></span>
              <input type="file" accept={ACCEPTED_FILES} onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
            </label>
          )}
        </form>
      </Modal>

      <Modal open={!!paying} onClose={() => setPaying(null)} title={paying ? `Pagar a ${paying.supplier.name}` : 'Pagar'} footer={<><Button variant="ghost" onClick={() => setPaying(null)}>Cancelar</Button><Button loading={pf.saving} onClick={() => pay()}>Registrar pago</Button></>}>
        {paying && (
          <>
            <FormError message={pf.formError} />
            <p className="mb-4 text-sm">{paying.concept} · saldo <b>{formatMoney(paying.amount - paying.amountPaid)}</b>. Al registrar el pago se crea automáticamente el gasto correspondiente.</p>
            {paying.payments.length > 0 && <ul className="mb-4 text-sm text-ink/60 dark:text-white/60">{paying.payments.map((p) => <li key={p.id}>{formatDate(p.paidAt, { day: 'numeric', month: 'short' })} · {formatMoney(p.amount)} · {PAYMENT_METHODS[p.method].label}</li>)}</ul>}
            <form onSubmit={pay} className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Monto" type="number" min={0} step="0.01" {...pf.field('amount')} />
              <TextInput label="Fecha" type="date" {...pf.field('paidAt')} />
              <SelectInput label="Método" {...pf.field('method')}>{methods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
              <TextInput label="Referencia" optional {...pf.field('reference')} />
            </form>
          </>
        )}
      </Modal>
      <VoidDialog open={!!voiding} title="Anular factura" onClose={() => setVoiding(null)} onConfirm={async (reason) => { await authApi(`/admin/finance/payables/${voiding!.id}/void`, { method: 'POST', json: { reason } }); list.reload(); toast('Factura anulada'); }} />
    </>
  );
}
