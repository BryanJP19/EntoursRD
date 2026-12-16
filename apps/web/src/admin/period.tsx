import { useMemo, useState } from 'react';
import { compact } from './ui';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export type PeriodKey = 'month' | 'prev' | '30d' | 'next90' | 'year' | 'custom';

/** Selector de periodo reutilizable (dashboard, finanzas, reportes). */
export function usePeriod(initial: PeriodKey = 'month', opts: { future?: boolean } = {}) {
  const [key, setKey] = useState<PeriodKey>(initial);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const range = useMemo(() => {
    const now = new Date();
    const y = now.getUTCFullYear(), m = now.getUTCMonth();
    switch (key) {
      case 'prev': return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
      case '30d': return { from: iso(new Date(Date.UTC(y, m, now.getUTCDate() - 29))), to: iso(now) };
      case 'next90': return { from: iso(now), to: iso(new Date(Date.UTC(y, m, now.getUTCDate() + 89))) };
      case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` };
      case 'custom': return custom.from && custom.to ? custom : { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
      default: return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
    }
  }, [key, custom]);
  const control = (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Periodo" value={key} onChange={(e) => setKey(e.target.value as PeriodKey)} className={`${compact} w-auto`}>
        <option value="month">Este mes</option>
        <option value="prev">Mes anterior</option>
        <option value="30d">Últimos 30 días</option>
        {opts.future && <option value="next90">Próximos 90 días</option>}
        <option value="year">Este año</option>
        <option value="custom">Personalizado</option>
      </select>
      {key === 'custom' && (
        <>
          <input type="date" aria-label="Desde" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className={`${compact} w-auto`} />
          <input type="date" aria-label="Hasta" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className={`${compact} w-auto`} />
        </>
      )}
    </div>
  );
  return { ...range, control };
}
