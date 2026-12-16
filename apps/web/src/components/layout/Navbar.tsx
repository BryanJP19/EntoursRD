import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Menu, X, MessageCircle, UserRound } from 'lucide-react';
import { BRAND } from '@entours/shared/constants';
import { Logo } from './Logo';
import { ButtonLink } from '../ui/Button';
import { whatsappLink } from '../../lib/format';

const LINKS = [
  { to: '/', label: 'Inicio' },
  { to: '/tours', label: 'Tours' },
  { to: '/destinos', label: 'Destinos' },
  { to: '/nosotros', label: 'Nosotros' },
  { to: '/galeria', label: 'Galería' },
  { to: '/contacto', label: 'Contacto' },
];

export function Navbar() {
  const { pathname } = useLocation();
  const overHero = pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
  }, [open]);

  const transparent = overHero && !scrolled && !open;

  return (
    <header className={`sticky top-0 z-50 transition-all duration-300 ${transparent ? 'bg-transparent' : 'border-b border-ink/5 bg-white/90 shadow-[0_6px_24px_-18px_rgb(17_17_17/0.4)] backdrop-blur-lg'}`}>
      <nav className="container-page flex h-[72px] items-center justify-between gap-6" aria-label="Principal">
        <Logo light={transparent} />
        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                end={l.to === '/'}
                className={({ isActive }) =>
                  `relative rounded-full px-4 py-2 text-[15px] font-semibold transition ${
                    transparent ? 'text-white/90 hover:text-white' : 'text-ink/70 hover:text-ink'
                  } ${isActive ? (transparent ? 'text-white after:bg-white' : 'text-ink after:bg-brand-500') : 'after:bg-transparent'} after:absolute after:inset-x-4 after:-bottom-0.5 after:h-0.5 after:rounded-full`
                }
              >
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Link
            to="/mi-cuenta"
            aria-label="Mi cuenta"
            title="Mi cuenta"
            className={`grid size-11 place-items-center rounded-full transition ${transparent ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-ink/5'}`}
          >
            <UserRound className="size-5" />
          </Link>
          <ButtonLink to="/tours" size="sm" className="max-sm:hidden">
            Reservar ahora
          </ButtonLink>
          <button
            className={`grid size-11 place-items-center rounded-full lg:hidden ${transparent ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-ink/5'}`}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          >
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </nav>
      {open && (
        <div id="mobile-menu" className="animate-fade fixed inset-x-0 top-[72px] bottom-0 overflow-y-auto bg-white lg:hidden">
          <ul className="container-page flex flex-col py-6">
            {LINKS.map((l, i) => (
              <li key={l.to} className="animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
                <NavLink to={l.to} end={l.to === '/'} className={({ isActive }) => `block border-b border-ink/5 py-4 font-display text-3xl font-black ${isActive ? 'text-brand-600' : 'text-ink'}`}>
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="container-page flex flex-col gap-3 pb-10">
            <ButtonLink to="/tours" size="lg">Reservar ahora</ButtonLink>
            <ButtonLink to="/mi-cuenta" size="lg" variant="outline">Mi cuenta</ButtonLink>
            <a href={whatsappLink(BRAND.whatsapp, 'Hola EntoursRD, quiero información sobre sus tours.')} target="_blank" rel="noreferrer" className="inline-flex h-13 items-center justify-center gap-2 rounded-full border-2 border-ink/10 font-semibold">
              <MessageCircle className="size-5 text-jungle-500" /> Escríbenos por WhatsApp
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
