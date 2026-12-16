import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell } from 'lucide-react';
import { authApi } from '../lib/auth';

interface Item { id: string; type: string; title: string; body: string; link: string | null; read: boolean; createdAt: string }

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short' }).format(new Date(iso));
};

/** Campana de avisos internos (nuevas reservas, pagos, prospectos, automatizaciones). Se actualiza cada minuto. */
export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ unreadCount: number; items: Item[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(() => authApi<{ unreadCount: number; items: Item[] }>('/admin/notifications').then(setData).catch(() => undefined), []);

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const openItem = async (n: Item) => {
    setOpen(false);
    if (!n.read) await authApi(`/admin/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
    load();
    if (n.link) navigate(n.link);
  };
  const readAll = async () => { await authApi('/admin/notifications/read-all', { method: 'POST' }).catch(() => undefined); load(); };
  const unread = data?.unreadCount ?? 0;

  return (
    <div ref={box} className="relative">
      <button onClick={() => { setOpen((o) => !o); if (!open) load(); }} className="relative rounded-lg p-2 hover:bg-ink/5 dark:hover:bg-white/10" aria-label={unread ? `Avisos: ${unread} sin leer` : 'Avisos'} aria-expanded={open} title="Avisos">
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-bold leading-4 text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900">
          <header className="flex items-center justify-between border-b border-ink/8 px-4 py-3 dark:border-white/10">
            <p className="font-bold">Avisos</p>
            {unread > 0 && <button className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300" onClick={readAll}>Marcar todo como leído</button>}
          </header>
          <ul className="max-h-96 divide-y divide-ink/5 overflow-y-auto dark:divide-white/5">
            {!data?.items.length && <li className="px-4 py-8 text-center text-sm text-ink/50 dark:text-white/50">No tienes avisos.</li>}
            {data?.items.map((n) => (
              <li key={n.id}>
                <button onClick={() => openItem(n)} className={`flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-brand-50/60 dark:hover:bg-white/5 ${n.read ? 'opacity-60' : ''}`}>
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand-500'}`} aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-semibold">{n.title}</span>
                    <span className="block text-ink/65 dark:text-white/65">{n.body}</span>
                    <span className="block text-xs text-ink/45 dark:text-white/45">{ago(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
