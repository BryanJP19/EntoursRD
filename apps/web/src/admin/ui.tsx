import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Search, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { ApiError, toQuery } from '../lib/api';
import { authApi } from '../lib/auth';
import { useAsync } from '../hooks/useAsync';
import { Button } from '../components/ui/Button';
import { TextArea } from '../components/ui/Field';

/* ───────────── Estructura ───────────── */

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-black sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink/55 dark:text-white/55">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-ink/8 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-bold">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, tone = 'default', icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'good' | 'bad' | 'brand'; icon?: ReactNode }) {
  const tones = { default: '', good: 'text-jungle-600 dark:text-jungle-100', bad: 'text-red-600 dark:text-red-300', brand: 'text-brand-600 dark:text-brand-300' };
  return (
    <div className="rounded-2xl border border-ink/8 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink/50 dark:text-white/50">
        {icon}
        {label}
      </p>
      <p className={`mt-2 font-display text-2xl font-black tabular-nums ${tones[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink/50 dark:text-white/50">{hint}</p>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string; hidden?: boolean }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto border-b border-ink/10 dark:border-white/10">
      {tabs.filter((t) => !t.hidden).map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition ${value === t.key ? 'border-brand-500 text-brand-600 dark:text-brand-300' : 'border-transparent text-ink/55 hover:text-ink dark:text-white/55 dark:hover:text-white'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ───────────── Tablas ───────────── */

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T extends { id: string }>({ columns, rows, loading, error, empty = 'No hay registros.', onRowClick, onRetry }: {
  columns: Column<T>[];
  rows: T[] | undefined;
  loading?: boolean;
  error?: Error | null;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  onRetry?: () => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-ink/8 bg-white dark:border-white/10 dark:bg-neutral-900">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-ink/8 text-xs uppercase tracking-wide text-ink/50 dark:border-white/10 dark:text-white/50">
          <tr>{columns.map((c) => <th key={c.header} scope="col" className={`px-4 py-3 font-semibold ${c.className ?? ''}`}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-ink/5 dark:divide-white/5">
          {error ? (
            <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-red-600 dark:text-red-300">{error.message} {onRetry && <button className="ml-2 font-semibold underline" onClick={onRetry}>Reintentar</button>}</td></tr>
          ) : loading && !rows ? (
            Array.from({ length: 4 }, (_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.header} className="px-4 py-3"><div className="h-4 animate-pulse rounded bg-ink/8 dark:bg-white/10" /></td>)}</tr>
            ))
          ) : !rows?.length ? (
            <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-ink/50 dark:text-white/50">{empty}</td></tr>
          ) : (
            rows.map((r) => (
              <tr
                key={r.id}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(r) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={onRowClick ? 'cursor-pointer transition hover:bg-brand-50/60 focus-visible:bg-brand-50 dark:hover:bg-white/5' : ''}
              >
                {columns.map((c) => <td key={c.header} className={`px-4 py-3 align-middle ${c.className ?? ''}`}>{c.cell(r)}</td>)}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {loading && rows && <div className="h-0.5 animate-pulse bg-brand-500" />}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-sm">
      <span className="text-ink/55 dark:text-white/55">Página {page} de {pages} · {total} registros</span>
      <Button variant="ghost" size="sm" aria-label="Página anterior" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" /></Button>
      <Button variant="ghost" size="sm" aria-label="Página siguiente" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="size-4" /></Button>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  useEffect(() => {
    const t = setTimeout(() => local !== value && onChange(local), 300);
    return () => clearTimeout(t);
  }, [local]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="relative block min-w-56 flex-1 sm:max-w-xs">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40 dark:text-white/40" aria-hidden />
      <input value={local} onChange={(e) => setLocal(e.target.value)} placeholder={placeholder} className={`${compact} pl-9`} />
    </label>
  );
}

/** Control compacto para filtros de tabla. */
export const compact =
  'h-10 w-full rounded-xl border border-ink/15 bg-white px-3 text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 dark:border-white/15 dark:bg-neutral-900 dark:text-white';

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${compact} w-auto pr-8`}>
        <option value="">{label}: todos</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/* ───────────── Datos ───────────── */

export interface Paged<T> { total: number; page: number; pageSize: number; items: T[]; sum?: number }

/** Lista paginada con filtros: se recarga sola cuando cambian los parámetros. */
export function useList<T>(path: string, params: Record<string, string | number | undefined>) {
  const key = path + toQuery(params);
  return useAsync(() => authApi<Paged<T>>(key), [key]);
}

/** Estado de formulario + errores del servidor por campo. */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = useCallback(<K extends keyof T>(k: K, v: T[K]) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => (e[k as string] ? { ...e, [k as string]: '' } : e));
  }, []);
  const submit = (fn: (v: T) => Promise<unknown>) => async (e?: FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await fn(values);
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(Object.fromEntries(Object.entries(err.fields ?? {}).map(([k, v]) => [k, v?.[0] ?? ''])));
        setFormError(err.message);
      } else setFormError('Ocurrió un error inesperado.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  /** Props comunes para un campo: valor, cambio y error. */
  const field = (k: keyof T & string) => ({
    value: (values[k] ?? '') as string | number,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as T[typeof k]),
    error: errors[k] || undefined,
  });
  return { values, setValues, set, errors, formError, saving, submit, field };
}

/* ───────────── Superposiciones ───────────── */

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`m-auto max-h-[92vh] w-[calc(100%-1.5rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-hidden rounded-2xl bg-white p-0 text-ink shadow-2xl backdrop:bg-ink/50 backdrop:backdrop-blur-sm dark:bg-neutral-900 dark:text-white`}
    >
      {open && (
        <div className="flex max-h-[92vh] flex-col">
          <header className="flex items-center justify-between border-b border-ink/8 px-5 py-4 dark:border-white/10">
            <h2 className="text-lg font-bold">{title}</h2>
            <button onClick={onClose} aria-label="Cerrar" className="rounded-full p-1.5 hover:bg-ink/5 dark:hover:bg-white/10"><X className="size-5" /></button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-ink/8 px-5 py-3 dark:border-white/10">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/15 dark:text-red-300"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{message}</p>;
}

/** Anular un movimiento con motivo obligatorio (queda en la bitácora). */
export function VoidDialog({ open, title, onClose, onConfirm }: { open: boolean; title: string; onClose: () => void; onConfirm: (reason: string) => Promise<unknown> }) {
  const f = useForm({ reason: '' });
  useEffect(() => { if (open) f.setValues({ reason: '' }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = f.submit(async (v) => { await onConfirm(v.reason); onClose(); });
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="ghost" onClick={onClose}>Volver</Button><Button className="bg-red-600 hover:bg-red-700" loading={f.saving} onClick={() => go()}>Anular</Button></>}>
      <FormError message={f.formError} />
      <p className="mb-3 text-sm text-ink/60 dark:text-white/60">El registro no se borra: queda anulado, fuera de los totales y con el motivo en la bitácora.</p>
      <TextArea label="Motivo" className="min-h-20" {...f.field('reason')} />
    </Modal>
  );
}

/* ───────────── Avisos ───────────── */

type Toast = (msg: string, tone?: 'ok' | 'error') => void;
const ToastContext = createContext<Toast>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msgs, setMsgs] = useState<{ id: number; text: string; tone: 'ok' | 'error' }[]>([]);
  const push = useCallback<Toast>((text, tone = 'ok') => {
    const id = Date.now() + Math.random();
    setMsgs((m) => [...m, { id, text, tone }]);
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {msgs.map((m) => (
          <p key={m.id} role={m.tone === 'error' ? 'alert' : undefined} className={`flex max-w-sm animate-rise items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${m.tone === 'error' ? 'bg-red-600 text-white' : 'bg-ink text-white dark:bg-white dark:text-ink'}`}>
            {m.tone === 'error' ? <AlertTriangle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0 text-jungle-500" />}{m.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const Spinner = () => <Loader2 className="size-5 animate-spin text-brand-500" aria-label="Cargando" />;
