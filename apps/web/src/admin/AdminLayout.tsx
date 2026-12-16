import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { LogOut, Menu, Moon, Search, Sun, X, ExternalLink } from 'lucide-react';
import { ROLE_LABELS, BOOKING_STATUS, type RoleKey, type BookingStatus } from '@entours/shared/constants';
import { useAuth, authApi } from '../lib/auth';
import { formatDate } from '../lib/format';
import { Spinner, ToastProvider } from './ui';
import { NAV } from './nav';
import { NotificationBell } from './Notifications';

const THEME_KEY = 'entours-admin-theme';

/** Estructura del panel: menú lateral por permisos, barra superior con búsqueda global y modo oscuro. */
export function AdminLayout() {
  const { user, loading, can, logout } = useAuth();
  const location = useLocation();
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) === 'dark' || (!localStorage.getItem(THEME_KEY) && matchMedia('(prefers-color-scheme: dark)').matches));
  const [menu, setMenu] = useState(false);
  useEffect(() => localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'), [dark]);
  useEffect(() => setMenu(false), [location.pathname]);

  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner /></div>;
  if (!user) return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (user.role === 'CUSTOMER') return <Navigate to="/" replace />;

  const items = NAV.filter((n) => can(...n.perms));
  const allowed = items.some((n) => (n.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(n.to)));
  if (!allowed && items.length) return <Navigate to={items[0].to} replace />;

  const sidebar = (
    <nav aria-label="Módulos" className="flex flex-col gap-0.5">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/admin'}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-brand-500 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white'}`
          }
        >
          <n.icon className="size-[18px]" aria-hidden />
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <ToastProvider>
      <div className={dark ? 'dark' : ''}>
        <div className="min-h-screen bg-sand text-ink dark:bg-neutral-950 dark:text-white">
          <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-ink px-3 py-5 lg:flex">
            <Brand />
            <div className="mt-6 flex-1 overflow-y-auto">{sidebar}</div>
            <a href="/" target="_blank" rel="noreferrer" className="mt-4 flex items-center gap-2 px-3 text-xs text-white/50 hover:text-white">
              Ver sitio público <ExternalLink className="size-3.5" />
            </a>
          </aside>
          {menu && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <button aria-label="Cerrar menú" className="absolute inset-0 bg-ink/60" onClick={() => setMenu(false)} />
              <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-ink px-3 py-5">
                <Brand />
                <div className="mt-6 flex-1 overflow-y-auto">{sidebar}</div>
              </aside>
            </div>
          )}
          <div className="lg:pl-60">
            <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink/8 bg-white/90 px-4 backdrop-blur dark:border-white/10 dark:bg-neutral-900/90 sm:px-6">
              <button className="rounded-lg p-2 hover:bg-ink/5 dark:hover:bg-white/10 lg:hidden" aria-label="Abrir menú" onClick={() => setMenu(true)}><Menu className="size-5" /></button>
              <GlobalSearch />
              <NotificationBell />
              <button onClick={() => setDark((d) => !d)} className="rounded-lg p-2 hover:bg-ink/5 dark:hover:bg-white/10" aria-label={dark ? 'Usar modo claro' : 'Usar modo oscuro'} title={dark ? 'Modo claro' : 'Modo oscuro'}>
                {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
              </button>
              <div className="hidden text-right text-sm leading-tight sm:block">
                <p className="font-semibold">{user.firstName} {user.lastName}</p>
                <p className="text-xs text-ink/50 dark:text-white/50">{ROLE_LABELS[user.role as RoleKey] ?? user.role}</p>
              </div>
              <button onClick={logout} className="rounded-lg p-2 hover:bg-ink/5 dark:hover:bg-white/10" aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut className="size-5" /></button>
            </header>
            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
              <Outlet />
            </main>
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}

function Brand() {
  return (
    <Link to="/admin" className="flex items-center gap-2.5 px-2">
      <img src="/images/brand/mascota.png" alt="" className="size-9 rounded-full bg-white" />
      <span className="font-display text-lg font-black text-white">ENTOURS<span className="text-brand-500">RD</span></span>
    </Link>
  );
}

interface SearchResult {
  tours: { id: string; name: string; status: string }[];
  bookings: { id: string; code: string; status: BookingStatus; customer: { firstName: string; lastName: string }; tourDate: { startDate: string; tour: { name: string } } }[];
  customers: { id: string; firstName: string; lastName: string; email: string }[];
  suppliers: { id: string; name: string }[];
}

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchResult | null>(null);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (q.trim().length < 2) return setRes(null);
    const t = setTimeout(() => authApi<SearchResult>(`/admin/search?q=${encodeURIComponent(q.trim())}`).then(setRes).catch(() => setRes(null)), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); box.current?.querySelector('input')?.focus(); }
    };
    const onClick = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick); };
  }, []);
  const go = (to: string) => { setOpen(false); setQ(''); nav(to); };
  const total = res ? res.tours.length + res.bookings.length + res.customers.length + res.suppliers.length : 0;
  const item = 'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50 dark:hover:bg-white/10';
  return (
    <div ref={box} className="relative flex-1">
      <label className="relative block max-w-md">
        <span className="sr-only">Buscar en el panel</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40 dark:text-white/40" aria-hidden />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder="Buscar reserva, cliente, tour…"
          className="h-10 w-full rounded-xl border border-transparent bg-sand pl-9 pr-14 text-sm focus:border-brand-500 focus:bg-white focus:outline-none dark:bg-white/10 dark:focus:bg-neutral-900"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-ink/15 px-1.5 text-[10px] text-ink/45 sm:block dark:border-white/20 dark:text-white/45">Ctrl K</kbd>
      </label>
      {open && q.trim().length >= 2 && res && (
        <div className="absolute left-0 top-12 z-30 w-full max-w-md rounded-2xl border border-ink/8 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-neutral-900">
          {!total && <p className="px-3 py-4 text-sm text-ink/55 dark:text-white/55">Sin resultados para “{q}”.</p>}
          {res.bookings.map((b) => (
            <button key={b.id} className={item} onClick={() => go(`/admin/reservas?id=${b.id}`)}>
              <span><b>{b.code}</b> · {b.customer.firstName} {b.customer.lastName}<span className="block text-xs text-ink/50 dark:text-white/50">{b.tourDate.tour.name} · {formatDate(b.tourDate.startDate)}</span></span>
              <span className="text-xs text-ink/50 dark:text-white/50">{BOOKING_STATUS[b.status]}</span>
            </button>
          ))}
          {res.tours.map((t) => <button key={t.id} className={item} onClick={() => go(`/admin/tours/${t.id}`)}><span>{t.name}</span><span className="text-xs text-ink/50 dark:text-white/50">Tour</span></button>)}
          {res.customers.map((c) => <button key={c.id} className={item} onClick={() => go(`/admin/clientes/${c.id}`)}><span>{c.firstName} {c.lastName}<span className="block text-xs text-ink/50 dark:text-white/50">{c.email}</span></span><span className="text-xs text-ink/50 dark:text-white/50">Cliente</span></button>)}
          {res.suppliers.map((s) => <button key={s.id} className={item} onClick={() => go(`/admin/proveedores?q=${encodeURIComponent(s.name)}`)}><span>{s.name}</span><span className="text-xs text-ink/50 dark:text-white/50">Proveedor</span></button>)}
        </div>
      )}
    </div>
  );
}
