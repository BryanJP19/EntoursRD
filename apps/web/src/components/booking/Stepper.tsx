import { Check } from 'lucide-react';

export const STEPS = ['Tour', 'Fecha', 'Participantes', 'Tus datos', 'Extras', 'Resumen', 'Pago', 'Confirmación'];

export function Stepper({ current }: { current: number }) {
  return (
    <nav aria-label="Progreso de la reserva">
      <p className="mb-3 text-sm font-semibold text-ink/60 sm:hidden">Paso {current + 1} de {STEPS.length}: <span className="text-ink">{STEPS[current]}</span></p>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink/10 sm:hidden"><div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${((current + 1) / STEPS.length) * 100}%` }} /></div>
      <ol className="hidden items-center gap-2 sm:flex">
        {STEPS.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold transition ${done ? 'bg-jungle-500 text-white' : active ? 'bg-brand-500 text-white ring-4 ring-brand-500/20' : 'bg-ink/8 text-ink/40'}`}>
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={`hidden text-sm font-semibold xl:inline ${active ? 'text-ink' : 'text-ink/45'}`}>{s}</span>
              {i < STEPS.length - 1 && <span className={`h-0.5 flex-1 rounded-full ${done ? 'bg-jungle-500' : 'bg-ink/10'}`} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
