import { Minus, Plus } from 'lucide-react';

export function Counter({ label, hint, value, min, max, onChange }: { label: string; hint?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-ink/10 p-4">
      <div>
        <p className="font-bold">{label}</p>
        {hint && <p className="text-sm text-ink/55">{hint}</p>}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Quitar ${label.toLowerCase()}`} className="grid size-10 place-items-center rounded-full border-2 border-ink/10 transition hover:border-brand-500 disabled:opacity-30"><Minus className="size-4" /></button>
        <span className="w-8 text-center font-display text-2xl font-black" aria-live="polite">{value}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Agregar ${label.toLowerCase()}`} className="grid size-10 place-items-center rounded-full border-2 border-ink/10 transition hover:border-brand-500 disabled:opacity-30"><Plus className="size-4" /></button>
      </div>
    </div>
  );
}
