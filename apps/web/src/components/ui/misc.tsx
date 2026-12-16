import type { ReactNode } from 'react';
import { Star, ImageOff, Mountain } from 'lucide-react';

export function Badge({ children, tone = 'brand', className = '' }: { children: ReactNode; tone?: 'brand' | 'green' | 'dark' | 'light' | 'muted' | 'red'; className?: string }) {
  const tones = {
    brand: 'bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200',
    green: 'bg-jungle-50 text-jungle-600 dark:bg-jungle-500/20 dark:text-jungle-100',
    dark: 'bg-ink text-white',
    light: 'bg-white/90 text-ink backdrop-blur',
    muted: 'bg-sand text-ink/70 dark:bg-white/10 dark:text-white/70',
    red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone]} ${className}`}>{children}</span>;
}

export function SectionHeader({ eyebrow, title, subtitle, align = 'left', action }: { eyebrow?: string; title: ReactNode; subtitle?: string; align?: 'left' | 'center'; action?: ReactNode }) {
  return (
    <div className={`reveal mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between ${align === 'center' ? 'items-center text-center md:flex-col md:items-center' : ''}`}>
      <div className={align === 'center' ? 'max-w-2xl' : 'max-w-2xl'}>
        {eyebrow && <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-brand-600">{eyebrow}</p>}
        <h2 className="text-balance text-3xl font-black leading-[1.05] sm:text-4xl lg:text-5xl">{title}</h2>
        {subtitle && <p className="mt-4 text-lg text-ink/60">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Rating({ value, count, className = '' }: { value: number | null; count?: number; className?: string }) {
  if (value == null) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${className}`}>
      <Star className="size-4 fill-brand-500 text-brand-500" aria-hidden />
      {value.toFixed(1)}
      {count != null && <span className="font-normal text-ink/50">({count})</span>}
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex" aria-label={`${value} de 5 estrellas`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={`size-4 ${i < value ? 'fill-brand-500 text-brand-500' : 'text-ink/20'}`} aria-hidden />
      ))}
    </span>
  );
}

/** Imagen de tour con respaldo de marca si no hay foto. */
export function TourImage({ src, alt, className = '' }: { src?: string | null; alt: string; className?: string }) {
  if (!src) {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 ${className}`} role="img" aria-label={alt}>
        <Mountain className="size-16 text-white/35" strokeWidth={1.5} aria-hidden />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={`object-cover ${className}`} />;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-ink/[0.06] ${className}`} />;
}

export function EmptyState({ icon = <ImageOff className="size-8" />, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-dashed border-ink/15 bg-sand/60 px-6 py-14 text-center">
      <div className="mb-4 text-brand-500">{icon}</div>
      <h3 className="text-xl font-bold">{title}</h3>
      {children && <div className="mt-2 max-w-md text-ink/60">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800" role="alert">
      <p className="font-semibold">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 text-sm font-semibold underline underline-offset-4">
          Reintentar
        </button>
      )}
    </div>
  );
}

export function DemoNotice({ className = '' }: { className?: string }) {
  return (
    <Badge tone="muted" className={className}>
      Datos iniciales
    </Badge>
  );
}
