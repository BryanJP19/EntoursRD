import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

const control =
  'w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-[15px] text-ink placeholder:text-ink/40 transition dark:border-white/15 dark:bg-neutral-900 dark:text-white dark:placeholder:text-white/35 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-red-500/10';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

export function Field({ label, error, hint, optional, children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink/80 dark:text-white/80">
        {label} {optional && <span className="font-normal text-ink/45 dark:text-white/40">(opcional)</span>}
      </label>
      {children(id, describedBy)}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink/50 dark:text-white/50">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type Common = { label: string; error?: string; hint?: string; optional?: boolean };

export function TextInput({ label, error, hint, optional, className = '', ...props }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(id, d) => <input id={id} aria-invalid={Boolean(error)} aria-describedby={d} className={`${control} ${className}`} {...props} />}
    </Field>
  );
}

export function SelectInput({ label, error, hint, optional, className = '', children, ...props }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(id, d) => (
        <select id={id} aria-invalid={Boolean(error)} aria-describedby={d} className={`${control} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23888%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-10 ${className}`} {...props}>
          {children}
        </select>
      )}
    </Field>
  );
}

export function TextArea({ label, error, hint, optional, className = '', ...props }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} error={error} hint={hint} optional={optional}>
      {(id, d) => <textarea id={id} aria-invalid={Boolean(error)} aria-describedby={d} className={`${control} min-h-32 ${className}`} {...props} />}
    </Field>
  );
}

export function Checkbox({ label, error, ...props }: { label: ReactNode; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm text-ink/75 dark:text-white/75">
        <input id={id} type="checkbox" className="mt-0.5 size-5 shrink-0 rounded-md accent-brand-500" aria-invalid={Boolean(error)} {...props} />
        <span>{label}</span>
      </label>
      {error && <p className="mt-1 text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}
