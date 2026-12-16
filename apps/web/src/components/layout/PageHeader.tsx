import type { ReactNode } from 'react';

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-ink pb-16 pt-12 text-white">
      <div aria-hidden className="absolute -right-32 -top-32 size-96 rounded-full bg-brand-500/25 blur-3xl" />
      <div className="container-page relative">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand-400">{eyebrow}</p>
        <h1 className="mt-3 max-w-4xl text-balance text-4xl font-black uppercase leading-[0.95] sm:text-6xl">{title}</h1>
        {children && <div className="mt-5 max-w-2xl text-lg text-white/65">{children}</div>}
      </div>
    </section>
  );
}
