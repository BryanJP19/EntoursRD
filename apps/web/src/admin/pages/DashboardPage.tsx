import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarDays, TrendingUp, Wallet, Receipt, Users, Info } from 'lucide-react';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Card, Kpi, PageTitle, Spinner } from '../ui';
import { usePeriod } from '../period';

interface Dashboard {
  period: { from: string; to: string; granularity: 'day' | 'month' };
  sales: { today: number; todayCount: number; period: number; periodCount: number };
  collected: { today: number; period: number };
  receivables: number;
  upcomingBookings: { pending: number; confirmed: number };
  newCustomers: number;
  upcomingDepartures: { id: string; startDate: string; capacity: number; seatsBooked: number; status: string; tour: { id: string; name: string }; breakEvenParticipants?: number | null; participants?: number }[];
  topTours: { tourId: string; name: string; bookings: number; participants: number; gross: number }[];
  series: { bucket: string; sales: number; collected: number }[];
  finance?: {
    expenses: number; otherIncome: number; cashIn: number; realProfit: number; payables: number;
    estimated: { departures: number; expectedRevenue: number; plannedCost: number; profit: number; margin: number | null };
    expensesByCategory: { category: string; amount: number }[];
  };
}

const short = (n: number) => (Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const BRAND = '#f28c18', GREEN = '#23834b';

export function DashboardPage() {
  const period = usePeriod();
  const { can } = useAuth();
  const { data: d, loading, error, reload } = useAsync(() => authApi<Dashboard>(`/admin/dashboard?from=${period.from}&to=${period.to}`), [period.from, period.to]);

  return (
    <>
      <PageTitle title="Resumen" subtitle="Ventas, cobros y operación del periodo." actions={period.control} />
      {error && <Card><p className="text-red-600">{error.message} <button className="underline" onClick={reload}>Reintentar</button></p></Card>}
      {!d && loading && <div className="grid place-items-center py-24"><Spinner /></div>}
      {d && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={<TrendingUp className="size-4" />} label="Ventas del día" value={formatMoney(d.sales.today)} hint={`${d.sales.todayCount} reservas hoy`} />
            <Kpi icon={<TrendingUp className="size-4" />} label="Ventas brutas del periodo" value={formatMoney(d.sales.period)} hint={`${d.sales.periodCount} reservas · aún no es dinero cobrado`} />
            <Kpi icon={<Wallet className="size-4" />} label="Cobrado en el periodo" tone="good" value={formatMoney(d.collected.period)} hint={`Hoy: ${formatMoney(d.collected.today)}`} />
            <Kpi icon={<Receipt className="size-4" />} label="Por cobrar" tone="brand" value={formatMoney(d.receivables)} hint="Saldos de reservas activas" />
          </div>

          {d.finance && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi label="Gastos del periodo" tone="bad" value={formatMoney(d.finance.expenses)} hint={d.finance.otherIncome ? `Otros ingresos: ${formatMoney(d.finance.otherIncome)}` : undefined} />
              <Kpi label="Resultado de caja" tone={d.finance.realProfit >= 0 ? 'good' : 'bad'} value={formatMoney(d.finance.realProfit)} hint="Cobros + otros ingresos − gastos" />
              <Kpi
                label="Beneficio estimado"
                value={formatMoney(d.finance.estimated.profit)}
                hint={`${d.finance.estimated.departures} salidas del periodo${d.finance.estimated.margin != null ? ` · margen ${(d.finance.estimated.margin * 100).toFixed(0)}%` : ''}`}
              />
              <Kpi label="Por pagar a proveedores" value={formatMoney(d.finance.payables)} />
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-3">
            <Card title={`Ventas brutas vs. cobros (${d.period.granularity === 'day' ? 'por día' : 'por mes'})`} className="xl:col-span-2">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.series} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" strokeOpacity={0.1} />
                    <XAxis dataKey="bucket" tickFormatter={(b: string) => (b.length === 7 ? b.slice(5) : b.slice(8))} tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: 'currentColor', opacity: 0.6 }} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: 'currentColor', fillOpacity: 0.06 }} formatter={(v) => formatMoney(Number(v))} labelFormatter={(l) => String(l)} contentStyle={{ borderRadius: 12, fontSize: 13 }} />
                    <Legend wrapperStyle={{ fontSize: 13 }} />
                    <Bar dataKey="sales" name="Ventas brutas" fill={BRAND} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collected" name="Cobrado" fill={GREEN} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Reservas próximas">
              <dl className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-500/15"><dt className="text-xs font-semibold text-ink/55 dark:text-white/55">Pendientes de pago</dt><dd className="mt-1 text-2xl font-black">{d.upcomingBookings.pending}</dd></div>
                <div className="rounded-xl bg-jungle-50 p-3 dark:bg-jungle-500/15"><dt className="text-xs font-semibold text-ink/55 dark:text-white/55">Confirmadas o pagadas</dt><dd className="mt-1 text-2xl font-black">{d.upcomingBookings.confirmed}</dd></div>
              </dl>
              <p className="mt-4 flex items-center gap-2 text-sm text-ink/60 dark:text-white/60"><Users className="size-4" />{d.newCustomers} clientes nuevos en el periodo</p>
              {d.finance && d.finance.expensesByCategory.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/50 dark:text-white/50">Gastos por categoría</h3>
                  <ul className="space-y-1.5 text-sm">
                    {d.finance.expensesByCategory.slice(0, 5).map((c) => (
                      <li key={c.category} className="flex justify-between"><span>{c.category}</span><span className="tabular-nums">{formatMoney(c.amount)}</span></li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Próximas salidas" actions={can('logistics.read') ? <Link to="/admin/operacion" className="text-sm font-semibold text-brand-600">Ver operación</Link> : undefined}>
              {!d.upcomingDepartures.length ? (
                <p className="text-sm text-ink/55 dark:text-white/55">No hay salidas programadas.</p>
              ) : (
                <ul className="divide-y divide-ink/5 dark:divide-white/5">
                  {d.upcomingDepartures.map((u) => {
                    const pct = Math.min(100, Math.round((u.seatsBooked / u.capacity) * 100));
                    const below = u.breakEvenParticipants != null && (u.participants ?? 0) < u.breakEvenParticipants;
                    return (
                      <li key={u.id} className="flex items-center gap-4 py-3">
                        <CalendarDays className="size-5 shrink-0 text-brand-500" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{u.tour.name}</p>
                          <p className="text-xs text-ink/55 dark:text-white/55">
                            {formatDate(u.startDate, { weekday: 'long', day: 'numeric', month: 'long' })}
                            {below && <span className="ml-2 text-red-600 dark:text-red-300">· bajo el punto de equilibrio ({u.breakEvenParticipants} pers.)</span>}
                          </p>
                        </div>
                        <div className="w-28 text-right text-xs">
                          <p className="font-semibold tabular-nums">{u.seatsBooked}/{u.capacity} cupos</p>
                          <div className="mt-1 h-1.5 rounded-full bg-ink/10 dark:bg-white/10"><div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} /></div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card title="Tours más vendidos del periodo">
              {!d.topTours.length ? (
                <p className="text-sm text-ink/55 dark:text-white/55">Aún no hay ventas en este periodo.</p>
              ) : (
                <ol className="space-y-3">
                  {d.topTours.map((t, i) => (
                    <li key={t.tourId} className="flex items-center gap-3">
                      <span className="grid size-7 place-items-center rounded-full bg-sand text-xs font-bold dark:bg-white/10">{i + 1}</span>
                      <span className="flex-1 truncate font-semibold">{t.name}</span>
                      <span className="text-xs text-ink/55 dark:text-white/55">{t.participants} pers.</span>
                      <span className="w-28 text-right text-sm font-semibold tabular-nums">{formatMoney(t.gross)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
          <p className="flex items-start gap-2 text-xs text-ink/50 dark:text-white/50">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Ventas brutas = valor de las reservas no canceladas creadas en el periodo. Cobrado = pagos confirmados recibidos. El beneficio estimado usa los costos planificados de cada tour; el resultado de caja solo cuenta dinero real.
          </p>
        </div>
      )}
    </>
  );
}
