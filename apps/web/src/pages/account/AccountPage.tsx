/** Portal del cliente: resumen, reservas (con pagos y opiniones), puntos, favoritos y perfil. */
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { CalendarDays, Gift, Heart, LogOut, Star, Ticket, UserRound } from 'lucide-react';
import { BOOKING_STATUS, PAYMENT_METHODS, type BookingStatus } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Seo } from '../../components/layout/Seo';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Checkbox, TextArea, TextInput } from '../../components/ui/Field';
import { Badge, EmptyState, ErrorState, Skeleton, TourImage } from '../../components/ui/misc';
import { FormError, Modal, useForm, useToast, ToastProvider } from '../../admin/ui';

interface Summary {
  profile: { firstName: string; lastName: string; email: string; phone: string; birthDate: string; marketingConsent: boolean; referralCode: string };
  points: number;
  bookings: Partial<Record<BookingStatus, number>>;
  nextTrip: { code: string; status: BookingStatus; tour: { name: string; slug: string }; startDate: string; departureTime: string | null } | null;
}
interface MyBooking {
  id: string;
  code: string;
  status: BookingStatus;
  adults: number;
  children: number;
  total: number;
  amountPaid: number;
  balance: number;
  tour: { id: string; name: string; slug: string; image: { url: string; alt: string } | null };
  startDate: string;
  departureTime: string | null;
  payments: { amount: number; method: keyof typeof PAYMENT_METHODS; status: 'COMPLETED' | 'REFUNDED'; receivedAt: string; reference: string | null }[];
  review: { rating: number; status: 'PENDING' | 'APPROVED' | 'REJECTED' } | null;
  canReview: boolean;
}

const TABS = [
  { key: 'resumen', label: 'Resumen', icon: UserRound },
  { key: 'reservas', label: 'Mis reservas', icon: Ticket },
  { key: 'puntos', label: 'Puntos', icon: Gift },
  { key: 'favoritos', label: 'Favoritos', icon: Heart },
  { key: 'perfil', label: 'Perfil', icon: UserRound },
] as const;
type Tab = (typeof TABS)[number]['key'];

const STATUS_TONE: Record<BookingStatus, 'brand' | 'green' | 'dark' | 'muted' | 'red'> = {
  PENDING: 'brand', CONFIRMED: 'dark', PARTIALLY_PAID: 'brand', PAID: 'green', COMPLETED: 'muted', CANCELLED: 'red',
};
const day = (iso: string) => formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function AccountPage() {
  const { user, loading, logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const tab = (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'resumen') as Tab;
  if (loading) return <div className="container-page py-16"><Skeleton className="h-64" /></div>;
  if (!user) return <Navigate to="/entrar?next=/mi-cuenta" replace />;
  if (user.role !== 'CUSTOMER') {
    return (
      <div className="container-page py-16">
        <EmptyState title="Esta sección es para clientes" action={<ButtonLink to="/admin">Ir al panel interno</ButtonLink>}>Entraste con una cuenta del equipo.</EmptyState>
      </div>
    );
  }
  return (
    <ToastProvider>
      <Seo title="Mi cuenta" noindex />
      <section className="bg-ink pb-10 pt-10 text-white">
        <div className="container-page flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand-400">Mi cuenta</p>
            <h1 className="mt-2 text-4xl font-black">Hola, {user.firstName}</h1>
          </div>
          <Button variant="light" size="sm" onClick={async () => { await logout(); nav('/', { replace: true }); }}><LogOut className="size-4" />Salir</Button>
        </div>
      </section>
      <div className="container-page py-8">
        <nav aria-label="Secciones de mi cuenta" className="-mx-1 mb-8 flex gap-1 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setParams(t.key === 'resumen' ? {} : { tab: t.key })}
              aria-current={tab === t.key ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === t.key ? 'bg-ink text-white' : 'text-ink/65 hover:bg-ink/5'}`}
            >
              <t.icon className="size-4" />{t.label}
            </button>
          ))}
        </nav>
        {tab === 'resumen' && <SummaryTab go={(k) => setParams({ tab: k })} />}
        {tab === 'reservas' && <BookingsTab />}
        {tab === 'puntos' && <PointsTab />}
        {tab === 'favoritos' && <FavoritesTab />}
        {tab === 'perfil' && <ProfileTab />}
      </div>
    </ToastProvider>
  );
}

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-ink/10 bg-white p-6">
      <header className="mb-4 flex items-center justify-between gap-3"><h2 className="text-xl font-black">{title}</h2>{action}</header>
      {children}
    </section>
  );
}

function SummaryTab({ go }: { go: (k: Tab) => void }) {
  const { data: d, error, reload } = useAsync(() => authApi<Summary>('/account'), []);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!d) return <Skeleton className="h-48" />;
  const active = (d.bookings.PENDING ?? 0) + (d.bookings.CONFIRMED ?? 0) + (d.bookings.PARTIALLY_PAID ?? 0) + (d.bookings.PAID ?? 0);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Panel title="Tu próximo viaje" action={<button className="text-sm font-semibold text-brand-600 underline" onClick={() => go('reservas')}>Ver reservas</button>}>
        {d.nextTrip ? (
          <div>
            <p className="text-lg font-bold">{d.nextTrip.tour.name}</p>
            <p className="mt-1 flex items-center gap-2 text-ink/65"><CalendarDays className="size-4" />{day(d.nextTrip.startDate)}{d.nextTrip.departureTime ? ` · ${d.nextTrip.departureTime}` : ''}</p>
            <p className="mt-3"><Badge tone={STATUS_TONE[d.nextTrip.status]}>{BOOKING_STATUS[d.nextTrip.status]}</Badge> <span className="ml-2 text-sm text-ink/50">{d.nextTrip.code}</span></p>
          </div>
        ) : (
          <p className="text-ink/60">No tienes viajes próximos. <Link to="/tours" className="font-semibold text-brand-600 underline">Explora los tours</Link>.</p>
        )}
      </Panel>
      <Panel title="Tus puntos">
        <p className="text-4xl font-black text-brand-600">{d.points.toLocaleString('es-DO')}</p>
        <p className="mt-2 text-sm text-ink/60">Ganas 1 punto por cada RD$100 pagados al completar un viaje. Las condiciones de canje las anunciará EntoursRD.</p>
      </Panel>
      <Panel title="Resumen">
        <dl className="grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl bg-sand p-3"><dt className="text-xs font-semibold text-ink/55">Reservas activas</dt><dd className="mt-1 text-2xl font-black">{active}</dd></div>
          <div className="rounded-xl bg-sand p-3"><dt className="text-xs font-semibold text-ink/55">Viajes completados</dt><dd className="mt-1 text-2xl font-black">{d.bookings.COMPLETED ?? 0}</dd></div>
        </dl>
        <p className="mt-4 text-sm text-ink/60">Código para invitar amigos: <strong className="font-mono text-ink">{d.profile.referralCode}</strong></p>
      </Panel>
    </div>
  );
}

function BookingsTab() {
  const { data, error, reload } = useAsync(() => authApi<{ items: MyBooking[] }>('/account/bookings'), []);
  const [reviewing, setReviewing] = useState<MyBooking | null>(null);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-48" />;
  if (!data.items.length) return <EmptyState title="Aún no tienes reservas" action={<ButtonLink to="/tours">Ver tours</ButtonLink>}>Las reservas hechas con tu correo aparecen aquí.</EmptyState>;
  return (
    <div className="space-y-4">
      {data.items.map((b) => (
        <article key={b.id} className="grid gap-4 rounded-[var(--radius-card)] border border-ink/10 bg-white p-4 sm:grid-cols-[160px_1fr]">
          <TourImage src={b.tour.image?.url} alt={b.tour.image?.alt ?? b.tour.name} className="aspect-[4/3] rounded-xl sm:aspect-auto sm:h-full" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link to={`/tours/${b.tour.slug}`} className="text-lg font-bold hover:text-brand-600">{b.tour.name}</Link>
                <p className="text-sm text-ink/60">{day(b.startDate)}{b.departureTime ? ` · ${b.departureTime}` : ''} · {b.adults + b.children} persona(s) · <span className="font-mono">{b.code}</span></p>
              </div>
              <Badge tone={STATUS_TONE[b.status]}>{BOOKING_STATUS[b.status]}</Badge>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-ink/50">Total</dt><dd className="font-bold">{formatMoney(b.total)}</dd></div>
              <div><dt className="text-ink/50">Pagado</dt><dd className="font-bold text-jungle-600">{formatMoney(b.amountPaid)}</dd></div>
              <div><dt className="text-ink/50">Pendiente</dt><dd className={`font-bold ${b.balance ? 'text-brand-600' : ''}`}>{formatMoney(b.balance)}</dd></div>
            </dl>
            {b.payments.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-semibold text-ink/70">Pagos registrados ({b.payments.length})</summary>
                <ul className="mt-2 space-y-1 text-ink/65">
                  {b.payments.map((p, i) => (
                    <li key={i}>{formatDate(p.receivedAt, { day: 'numeric', month: 'short', year: 'numeric' })} · {PAYMENT_METHODS[p.method]?.label ?? p.method} · {formatMoney(p.amount)}{p.status === 'REFUNDED' ? ' (devuelto)' : ''}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {b.balance > 0 && b.status !== 'CANCELLED' && <span className="text-ink/60">Para pagar el pendiente, escríbenos por WhatsApp con tu código.</span>}
              {b.canReview && <Button size="sm" variant="outline" onClick={() => setReviewing(b)}><Star className="size-4" />Dejar opinión</Button>}
              {b.review && <span className="text-ink/60">Tu opinión ({b.review.rating}★): {b.review.status === 'PENDING' ? 'en revisión' : b.review.status === 'APPROVED' ? 'publicada' : 'no publicada'}</span>}
            </div>
          </div>
        </article>
      ))}
      <ReviewModal booking={reviewing} onClose={() => setReviewing(null)} onSaved={() => { setReviewing(null); reload(); }} />
    </div>
  );
}

function ReviewModal({ booking, onClose, onSaved }: { booking: MyBooking | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const f = useForm({ rating: 0, comment: '' });
  const save = f.submit(async (v) => {
    await authApi('/account/reviews', { method: 'POST', json: { bookingId: booking!.id, rating: v.rating, comment: v.comment } });
    toast('¡Gracias! Publicaremos tu opinión cuando la revisemos.');
    f.setValues({ rating: 0, comment: '' });
    onSaved();
  });
  return (
    <Modal open={!!booking} onClose={onClose} title={`Tu opinión: ${booking?.tour.name ?? ''}`} footer={<><Button variant="ghost" size="sm" onClick={onClose}>Cancelar</Button><Button size="sm" onClick={() => save()} loading={f.saving}>Enviar opinión</Button></>}>
      <FormError message={f.formError} />
      <fieldset className="mb-4">
        <legend className="mb-2 text-sm font-semibold text-ink/80">Calificación</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} estrella${n > 1 ? 's' : ''}`} aria-pressed={f.values.rating === n} onClick={() => f.set('rating', n)} className="rounded-lg p-1 hover:bg-ink/5">
              <Star className={`size-8 ${n <= f.values.rating ? 'fill-brand-500 text-brand-500' : 'text-ink/25'}`} />
            </button>
          ))}
        </div>
        {f.errors.rating && <p className="mt-1 text-sm text-red-600" role="alert">{f.errors.rating}</p>}
      </fieldset>
      <TextArea label="Comentario" className="min-h-28" hint="Se publica con tu nombre y la inicial de tu apellido." {...f.field('comment')} />
    </Modal>
  );
}

function PointsTab() {
  const { data, error, reload } = useAsync(() => authApi<{ balance: number; items: { id: string; points: number; reason: string; createdAt: string }[] }>('/account/loyalty'), []);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-48" />;
  return (
    <Panel title={`Saldo: ${data.balance.toLocaleString('es-DO')} puntos`}>
      <p className="mb-4 text-sm text-ink/60">Ganas 1 punto por cada RD$100 pagados al completar un viaje. Las condiciones de canje las anunciará EntoursRD.</p>
      {data.items.length ? (
        <ul className="divide-y divide-ink/8">
          {data.items.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span>{t.reason}<span className="block text-ink/50">{formatDate(t.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
              <strong className={t.points >= 0 ? 'text-jungle-600' : 'text-red-600'}>{t.points > 0 ? '+' : ''}{t.points}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink/60">Aún no tienes movimientos. Sumarás puntos al completar tu primer viaje.</p>
      )}
    </Panel>
  );
}

interface Fav { id: string; slug: string; name: string; summary: string; priceAdult: number; image: { url: string; alt: string } | null }
function FavoritesTab() {
  const { data, error, reload } = useAsync(() => authApi<{ items: Fav[] }>('/account/favorites'), []);
  const toast = useToast();
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-48" />;
  if (!data.items.length) return <EmptyState icon={<Heart className="size-8" />} title="Sin favoritos" action={<ButtonLink to="/tours">Ver tours</ButtonLink>}>Guarda tours desde su página con el botón "Guardar en favoritos".</EmptyState>;
  const remove = async (id: string) => {
    try { await authApi(`/account/favorites/${id}`, { method: 'DELETE' }); reload(); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.items.map((t) => (
        <article key={t.id} className="overflow-hidden rounded-[var(--radius-card)] border border-ink/10 bg-white">
          <TourImage src={t.image?.url} alt={t.image?.alt ?? t.name} className="aspect-[16/10]" />
          <div className="p-4">
            <Link to={`/tours/${t.slug}`} className="text-lg font-bold hover:text-brand-600">{t.name}</Link>
            <p className="mt-1 line-clamp-2 text-sm text-ink/60">{t.summary}</p>
            <div className="mt-3 flex items-center justify-between">
              <span className="font-bold">Desde {formatMoney(t.priceAdult)}</span>
              <Button size="sm" variant="ghost" onClick={() => remove(t.id)}>Quitar</Button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function ProfileTab() {
  const { data, error, reload } = useAsync(() => authApi<Summary>('/account'), []);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-48" />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ProfileForm profile={data.profile} onSaved={reload} />
      <div className="space-y-6">
        <ConsentForm initial={data.profile.marketingConsent} />
        <PasswordForm />
      </div>
    </div>
  );
}

function ProfileForm({ profile, onSaved }: { profile: Summary['profile']; onSaved: () => void }) {
  const toast = useToast();
  const f = useForm({ firstName: profile.firstName, lastName: profile.lastName, phone: profile.phone, birthDate: profile.birthDate });
  const save = f.submit(async (v) => { await authApi('/account/profile', { method: 'PUT', json: v }); toast('Datos guardados.'); onSaved(); });
  return (
    <Panel title="Tus datos">
      <form onSubmit={save} className="space-y-4" noValidate>
        <FormError message={f.formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Nombre" autoComplete="given-name" {...f.field('firstName')} />
          <TextInput label="Apellido" autoComplete="family-name" {...f.field('lastName')} />
        </div>
        <TextInput label="Correo" value={profile.email} disabled hint="Para cambiar el correo, escríbenos por WhatsApp." />
        <TextInput label="Teléfono / WhatsApp" type="tel" autoComplete="tel" {...f.field('phone')} />
        <TextInput label="Fecha de nacimiento" type="date" optional {...f.field('birthDate')} />
        <Button type="submit" loading={f.saving}>Guardar datos</Button>
      </form>
    </Panel>
  );
}

function ConsentForm({ initial }: { initial: boolean }) {
  const toast = useToast();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const change = async (v: boolean) => {
    setBusy(true);
    setOn(v);
    try {
      await authApi('/account/consent', { method: 'PATCH', json: { marketingConsent: v } });
      toast(v ? 'Te avisaremos de ofertas y novedades.' : 'Listo: no te enviaremos promociones.');
    } catch (e) { setOn(!v); toast((e as Error).message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <Panel title="Comunicaciones">
      <Checkbox label="Quiero recibir ofertas y novedades de EntoursRD por correo o WhatsApp." checked={on} disabled={busy} onChange={(e) => change(e.target.checked)} />
      <p className="mt-3 text-sm text-ink/55">Esta opción solo afecta a las promociones. Los avisos sobre tus reservas no dependen de ella.</p>
    </Panel>
  );
}

function PasswordForm() {
  const toast = useToast();
  const f = useForm({ currentPassword: '', newPassword: '' });
  const save = f.submit(async (v) => {
    const r = await authApi<{ message: string }>('/auth/password', { method: 'POST', json: v });
    toast(r.message);
    f.setValues({ currentPassword: '', newPassword: '' });
  });
  return (
    <Panel title="Contraseña">
      <form onSubmit={save} className="space-y-4" noValidate>
        <FormError message={f.formError} />
        <TextInput label="Contraseña actual" type="password" autoComplete="current-password" {...f.field('currentPassword')} />
        <TextInput label="Nueva contraseña" type="password" autoComplete="new-password" hint="Mínimo 10 caracteres, con letras y números." {...f.field('newPassword')} />
        <Button type="submit" variant="outline" loading={f.saving}>Cambiar contraseña</Button>
      </form>
    </Panel>
  );
}
