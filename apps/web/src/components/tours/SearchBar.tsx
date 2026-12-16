import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Search, MapPin, CalendarDays, Compass } from 'lucide-react';
import { TOUR_CATEGORIES, TOUR_CATEGORY_KEYS } from '@entours/shared/constants';
import type { Destination } from '../../lib/types';

/** Buscador del hero: lleva al catálogo con los filtros aplicados. */
export function SearchBar({ destinations }: { destinations: Destination[] }) {
  const navigate = useNavigate();
  const [destination, setDestination] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = new URLSearchParams();
    if (destination) q.set('destination', destination);
    if (category) q.set('category', category);
    if (from) q.set('from', from);
    navigate(`/tours${q.size ? `?${q}` : ''}`);
  };

  const cell = 'flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 transition focus-within:bg-sand hover:bg-sand/70';
  const sel = 'w-full bg-transparent text-[15px] font-semibold text-ink outline-none';
  return (
    <form onSubmit={submit} role="search" className="flex w-full flex-col gap-1 rounded-[1.75rem] bg-white p-2 shadow-[0_30px_60px_-25px_rgb(0_0_0/0.55)] md:flex-row md:items-center">
      <label className={cell}>
        <MapPin className="size-5 shrink-0 text-brand-500" />
        <span className="flex-1">
          <span className="block text-xs font-bold uppercase tracking-wide text-ink/45">Destino</span>
          <select value={destination} onChange={(e) => setDestination(e.target.value)} className={sel} aria-label="Destino">
            <option value="">Todos los destinos</option>
            {destinations.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
          </select>
        </span>
      </label>
      <span className="hidden h-10 w-px bg-ink/10 md:block" />
      <label className={cell}>
        <Compass className="size-5 shrink-0 text-brand-500" />
        <span className="flex-1">
          <span className="block text-xs font-bold uppercase tracking-wide text-ink/45">Experiencia</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={sel} aria-label="Tipo de experiencia">
            <option value="">Cualquiera</option>
            {TOUR_CATEGORY_KEYS.map((k) => <option key={k} value={k}>{TOUR_CATEGORIES[k]}</option>)}
          </select>
        </span>
      </label>
      <span className="hidden h-10 w-px bg-ink/10 md:block" />
      <label className={cell}>
        <CalendarDays className="size-5 shrink-0 text-brand-500" />
        <span className="flex-1">
          <span className="block text-xs font-bold uppercase tracking-wide text-ink/45">Desde</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={sel} aria-label="Fecha desde" />
        </span>
      </label>
      <button type="submit" className="inline-flex h-14 items-center justify-center gap-2 rounded-[1.25rem] bg-brand-500 px-7 font-bold text-white transition hover:bg-brand-600 active:scale-[0.98]">
        <Search className="size-5" /> Buscar
      </button>
    </form>
  );
}
