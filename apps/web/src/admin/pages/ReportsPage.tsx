import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Info } from 'lucide-react';
import { REPORTS, CUSTOMER_SEGMENTS, type ReportKey } from '@entours/shared/constants';
import { authApi, downloadProtectedFile, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatMoney } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { Card, DataTable, FilterSelect, Kpi, PageTitle, Tabs, useToast, type Column } from '../ui';
import { usePeriod } from '../period';

interface ReportColumn { key: string; label: string; money?: boolean; percent?: boolean }
type Row = Record<string, string | number | null>;
interface Report {
  period: { from: string; to: string };
  columns: ReportColumn[];
  rows: Row[];
  totals?: Row;
  cancelled?: { count: number; value: number };
  summary?: Record<string, number | Record<string, number>>;
}

/** Agrupaciones que acepta cada reporte (mismas opciones que valida la API). */
const GROUPINGS: Partial<Record<ReportKey, [string, string][]>> = {
  sales: [['day', 'Por día'], ['month', 'Por mes'], ['tour', 'Por tour'], ['source', 'Por canal'], ['type', 'Por tipo de reserva']],
  collections: [['method', 'Por método'], ['day', 'Por día'], ['month', 'Por mes']],
  expenses: [['category', 'Por categoría'], ['supplier', 'Por proveedor'], ['month', 'Por mes']],
};

/** Series del gráfico de cada reporte. */
const CHART: Record<ReportKey, { key: string; name: string; color: string }[]> = {
  sales: [{ key: 'gross', name: 'Ventas brutas', color: '#f28c18' }, { key: 'paid', name: 'Cobrado', color: '#23834b' }],
  collections: [{ key: 'collected', name: 'Cobrado', color: '#23834b' }, { key: 'refunded', name: 'Devuelto', color: '#d96b0b' }],
  departures: [{ key: 'estimatedProfit', name: 'Beneficio estimado', color: '#f28c18' }, { key: 'realProfit', name: 'Resultado real', color: '#23834b' }],
  tours: [{ key: 'estimatedProfit', name: 'Beneficio estimado', color: '#f28c18' }, { key: 'realProfit', name: 'Resultado real', color: '#23834b' }],
  customers: [{ key: 'gross', name: 'Ventas brutas', color: '#f28c18' }, { key: 'paid', name: 'Cobrado', color: '#23834b' }],
  expenses: [{ key: 'amount', name: 'Gastos', color: '#d96b0b' }],
};

/** Qué significa cada cifra: evita confundir ventas, cobros y beneficios. */
const NOTES: Record<ReportKey, string> = {
  sales: 'Ventas brutas = reservas creadas en el periodo (sin canceladas). Una reserva pendiente no es dinero recibido: lo cobrado y lo pendiente se muestran por separado.',
  collections: 'Dinero realmente recibido en el periodo, por fecha de cobro. Neto = cobrado − devoluciones.',
  departures: 'Salidas con fecha en el periodo. El beneficio estimado usa los costos planificados del tour; el resultado real usa lo cobrado menos los gastos registrados en la salida.',
  tours: 'Suma por tour de las salidas del periodo. El beneficio estimado usa costos planificados; el resultado real, cobros menos gastos registrados.',
  customers: 'Clientes con reservas creadas en el periodo (hasta 500, ordenados por ventas). No incluye registros de demostración.',
  expenses: 'Gastos registrados (no anulados) por fecha del gasto. El resultado de caja compara cobros y otros ingresos con los gastos; no es un estado financiero oficial.',
};

const short = (n: number) => (Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

function fmt(c: ReportColumn, v: unknown) {
  if (v == null || v === '') return '—';
  if (typeof v === 'number') {
    if (c.money) return formatMoney(v);
    if (c.percent) return `${(v * 100).toFixed(0)}%`;
    return v.toLocaleString('es-DO');
  }
  return String(v);
}

export function ReportsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const finance = can('finance.read');
  const tabs = (Object.keys(REPORTS) as ReportKey[]).map((k) => ({ key: k, label: REPORTS[k].label, hidden: REPORTS[k].finance && !finance }));
  const [tab, setTab] = useState<ReportKey>('sales');
  const [by, setBy] = useState<Partial<Record<ReportKey, string>>>({});
  const period = usePeriod('month', { future: true });
  const groupings = GROUPINGS[tab];
  const group = by[tab] ?? groupings?.[0]?.[0];
  const qs = `from=${period.from}&to=${period.to}${group ? `&by=${group}` : ''}`;
  const { data: d, loading, error, reload } = useAsync(() => authApi<Report>(`/admin/reports/${tab}?${qs}`), [tab, qs]);
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadProtectedFile(`/admin/reports/${tab}?${qs}&format=csv`, `${REPORTS[tab].label.toLowerCase().replace(/\s+/g, '-')}_${period.from}_${period.to}.csv`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo exportar el reporte.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const rows = (d?.rows ?? []).map((r, i) => ({ ...r, id: String(r.id ?? `${r.key}-${i}`) }));
  const columns: Column<Row & { id: string }>[] = (d?.columns ?? []).map((c) => ({
    header: c.label,
    className: c.money || c.percent || typeof d?.rows[0]?.[c.key] === 'number' ? 'text-right tabular-nums whitespace-nowrap' : 'whitespace-nowrap',
    cell: (r) => (r.id === '__total' ? <strong>{fmt(c, r[c.key])}</strong> : fmt(c, r[c.key])),
  }));
  const totalsRow = d?.totals ? { ...d.totals, key: 'TOTAL', id: '__total' } : null;
  const chartData = rows.slice(0, 24);

  return (
    <>
      <PageTitle
        title="Reportes"
        subtitle="Ventas, cobros, rentabilidad, clientes y gastos con exportación a CSV."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {period.control}
            {groupings && <FilterSelect label="Agrupar" value={group!} onChange={(v) => setBy((b) => ({ ...b, [tab]: v }))} options={groupings} />}
            <Button variant="outline" size="sm" onClick={exportCsv} loading={exporting} disabled={!d}>
              {!exporting && <Download className="size-4" />} Exportar CSV
            </Button>
          </div>
        }
      />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      <p className="mt-4 flex gap-2 rounded-xl bg-brand-50 p-3 text-sm text-ink/70 dark:bg-brand-500/10 dark:text-white/70">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-600" /> {NOTES[tab]}
      </p>

      <div className="mt-4 space-y-6">
        {d && <Summary tab={tab} d={d} />}

        {chartData.length > 0 && (
          <Card title="Gráfico">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ left: -10, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" strokeOpacity={0.1} />
                  <XAxis dataKey="key" tickFormatter={(k: string) => (k.length > 14 ? `${k.slice(0, 13)}…` : k)} tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'currentColor', fillOpacity: 0.06 }} formatter={(v) => formatMoney(Number(v))} contentStyle={{ borderRadius: 12, fontSize: 13 }} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  {CHART[tab].map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
            {rows.length > chartData.length && <p className="mt-2 text-xs text-ink/50 dark:text-white/50">El gráfico muestra las primeras {chartData.length} filas; la tabla y el CSV las incluyen todas.</p>}
          </Card>
        )}

        <DataTable columns={columns} rows={d ? (totalsRow && rows.length ? [...rows, totalsRow] : rows) : undefined} loading={loading} error={error} onRetry={reload} empty="No hay datos para este periodo." />
      </div>
    </>
  );
}

function Summary({ tab, d }: { tab: ReportKey; d: Report }) {
  const t = d.totals ?? {};
  const num = (v: unknown) => Number(v ?? 0);
  if (tab === 'sales') {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Ventas brutas" value={formatMoney(num(t.gross))} hint={`${num(t.bookings)} reservas · ${num(t.pax)} personas`} />
        <Kpi label="Cobrado de estas reservas" tone="good" value={formatMoney(num(t.paid))} />
        <Kpi label="Por cobrar" tone="brand" value={formatMoney(num(t.pending))} hint="Aún no es dinero recibido" />
        <Kpi label="Canceladas" tone={d.cancelled?.count ? 'bad' : 'default'} value={String(d.cancelled?.count ?? 0)} hint={`Valor: ${formatMoney(d.cancelled?.value ?? 0)} (no cuenta como venta)`} />
      </div>
    );
  }
  if (tab === 'collections') {
    return (
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Cobrado" tone="good" value={formatMoney(num(t.collected))} hint={`${num(t.payments)} pagos`} />
        <Kpi label="Devuelto" tone="bad" value={formatMoney(num(t.refunded))} />
        <Kpi label="Neto recibido" value={formatMoney(num(t.net))} />
      </div>
    );
  }
  if (tab === 'departures' || tab === 'tours') {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Ingreso esperado" value={formatMoney(num(t.expected))} hint={`Ocupación: ${(num(t.occupancy) * 100).toFixed(0)}%`} />
        <Kpi label="Cobrado" tone="good" value={formatMoney(num(t.collected))} />
        <Kpi label="Beneficio estimado" tone={num(t.estimatedProfit) >= 0 ? 'default' : 'bad'} value={formatMoney(num(t.estimatedProfit))} hint="Con costos planificados" />
        <Kpi label="Resultado real" tone={num(t.realProfit) >= 0 ? 'good' : 'bad'} value={formatMoney(num(t.realProfit))} hint="Cobrado − gastos registrados" />
      </div>
    );
  }
  if (tab === 'customers' && d.summary) {
    const s = d.summary as { buyers: number; repeaters: number; newCustomers: number; segments: Record<string, number> };
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Clientes que compraron" value={String(s.buyers)} hint={`Ventas: ${formatMoney(num(t.gross))}`} />
        <Kpi label="Clientes que repiten" tone="good" value={String(s.repeaters)} hint="Más de una reserva en total" />
        <Kpi label="Clientes nuevos" tone="brand" value={String(s.newCustomers)} hint="Registrados en el periodo" />
        <Kpi
          label="Segmentos (todos los clientes)"
          value={String(Object.values(s.segments).reduce((a, b) => a + b, 0))}
          hint={Object.entries(s.segments).map(([k, v]) => `${CUSTOMER_SEGMENTS[k as keyof typeof CUSTOMER_SEGMENTS] ?? k}: ${v}`).join(' · ') || 'Sin clientes'}
        />
      </div>
    );
  }
  if (tab === 'expenses' && d.summary) {
    const s = d.summary as Record<string, number>;
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Cobros de reservas" tone="good" value={formatMoney(s.collected ?? 0)} />
        <Kpi label="Otros ingresos" value={formatMoney(s.otherIncome ?? 0)} />
        <Kpi label="Gastos" tone="bad" value={formatMoney(s.expenses ?? 0)} />
        <Kpi label="Resultado de caja" tone={(s.cashResult ?? 0) >= 0 ? 'good' : 'bad'} value={formatMoney(s.cashResult ?? 0)} hint="Entradas − gastos del periodo" />
      </div>
    );
  }
  return null;
}
