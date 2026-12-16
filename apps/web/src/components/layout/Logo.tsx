import { Link } from 'react-router';

export function Logo({ light = false, className = '' }: { light?: boolean; className?: string }) {
  return (
    <Link to="/" className={`group flex items-center gap-2.5 ${className}`} aria-label="EntoursRD, ir al inicio">
      <img src="/images/brand/mascota.png" alt="" width={40} height={40} className="size-10 rounded-full ring-2 ring-white transition-transform duration-300 group-hover:-rotate-12" />
      <span className={`font-display text-[1.35rem] font-black uppercase leading-none tracking-tight ${light ? 'text-white' : 'text-brand-600'}`}>
        Entours<span className={light ? 'text-white' : 'text-ink'}>RD</span>
      </span>
    </Link>
  );
}
