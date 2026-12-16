import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, CalendarDays, Clock, MapPin, Tag, Users, Building2, Lock, User, BellRing, CheckCircle2 } from 'lucide-react';
import { BOOKING_TYPES, PAYMENT_PLANS, type BookingType } from '@entours/shared/constants';
import { bookingCreateSchema, emailSchema, phoneSchema, waitlistSchema } from '@entours/shared/schemas';
import { api, ApiError } from '../lib/api';
import type { Booking, PricingResult, TourDetail } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { formatLongDate, formatMoney } from '../lib/format';
import { Seo } from '../components/layout/Seo';
import { Stepper, STEPS } from '../components/booking/Stepper';
import { Counter } from '../components/booking/Counter';
import { clearDraft, emptyDraft, loadDraft, saveDraft, syncParticipants, type BookingDraft } from '../components/booking/draft';
import { Button } from '../components/ui/Button';
import { Checkbox, TextInput, TextArea } from '../components/ui/Field';
import { ErrorState, Skeleton, TourImage } from '../components/ui/misc';
import { NotFoundPage } from './NotFoundPage';

type Errors = Record<string, string>;
const TYPE_ICONS: Record<BookingType, typeof User> = { INDIVIDUAL: User, GROUP: Users, PRIVATE: Lock, CORPORATE: Building2 };
const TYPE_HINTS: Record<BookingType, string> = {
  INDIVIDUAL: 'Tú solo o con amigos y familia',
  GROUP: 'Tarifa especial a partir de cierto número de personas',
  PRIVATE: 'La salida completa solo para tu grupo',
  CORPORATE: 'Para equipos de trabajo y empresas',
};

export function BookingPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tourQ = useAsync(() => api<TourDetail>(`/tours/${slug}`), [slug]);
  const methodsQ = useAsync(() => api<{ items: { key: string; label: string; available: boolean }[] }>('/payment-methods'), []);

  const [step, setStep] = useState(1); // el paso 0 (Tour) ya está elegido al llegar aquí
  const [draft, setDraft] = useState<BookingDraft>(() => {
    const saved = loadDraft(slug);
    const fecha = params.get('fecha');
    if (saved) return fecha ? { ...saved, tourDateId: fecha } : saved;
    return emptyDraft(fecha ?? '');
  });
  const [errors, setErrors] = useState<Errors>({});
  const [quote, setQuote] = useState<PricingResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    saveDraft(slug, draft);
  }, [slug, draft]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  const tour = tourQ.data;
  const openDates = useMemo(() => tour?.dates.filter((d) => d.status === 'OPEN') ?? [], [tour]);
  const date = openDates.find((d) => d.id === draft.tourDateId) ?? null;
  const people = draft.adults + draft.children;

  const update = (patch: Partial<BookingDraft>) => setDraft((d) => ({ ...d, ...patch }));

  // Cotización: se recalcula en el resumen y el pago.
  useEffect(() => {
    if (!date || step < 5) return;
    let alive = true;
    setQuoting(true);
    api<{ pricing: PricingResult }>('/bookings/quote', {
      method: 'POST',
      json: {
        tourDateId: date.id,
        type: draft.type,
        adults: draft.adults,
        children: draft.children,
        addons: Object.entries(draft.addons).filter(([, q]) => q > 0).map(([addonId, quantity]) => ({ addonId, quantity })),
        couponCode: draft.couponCode || undefined,
        paymentPlan: draft.paymentPlan,
      },
    })
      .then((r) => alive && (setQuote(r.pricing), setErrors((e) => ({ ...e, couponCode: r.pricing.couponError ?? '' }))))
      .catch((e: ApiError) => {
        if (!alive) return;
        setQuote(null);
        setErrors((er) => ({ ...er, ...(e.details && (e.details as { field?: string }).field === 'couponCode' ? { couponCode: e.message } : { quote: e.message }) }));
      })
      .finally(() => alive && setQuoting(false));
    return () => {
      alive = false;
    };
  }, [date, step, draft.type, draft.adults, draft.children, draft.addons, draft.couponCode, draft.paymentPlan]);

  if (tourQ.error instanceof ApiError && tourQ.error.status === 404) return <NotFoundPage />;
  if (tourQ.error) return <div className="container-page py-16"><ErrorState message={tourQ.error.message} onRetry={tourQ.reload} /></div>;
  if (!tour) return <div className="container-page space-y-4 py-16"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-96" /></div>;

  const maxPeople = draft.type === 'PRIVATE' ? date?.capacity ?? 30 : Math.max(1, date?.seatsLeft ?? 1);
  const soldOut = date ? date.seatsLeft === 0 || (draft.type !== 'PRIVATE' && people > date.seatsLeft) : false;
  const privateBlocked = draft.type === 'PRIVATE' && date && date.seatsLeft < date.capacity;

  // ── Validación por paso ──
  const validate = (s: number): Errors => {
    const e: Errors = {};
    if (s === 1) {
      if (!date) e.date = 'Elige una fecha de salida.';
      else if (date.seatsLeft === 0) e.date = 'Esta fecha está agotada. Únete a la lista de espera o elige otra.';
    }
    if (s === 2) {
      if (draft.type === 'PRIVATE' && tour.pricePrivate == null) e.type = 'Este tour no ofrece modalidad privada.';
      if (privateBlocked) e.type = 'Esta salida ya tiene otras reservas. Para un tour privado elige otra fecha o escríbenos.';
      if (draft.type !== 'PRIVATE' && date && people > date.seatsLeft) e.people = `Solo quedan ${date.seatsLeft} cupos para esta fecha.`;
      if (draft.type === 'CORPORATE' && draft.companyName.trim().length < 2) e.companyName = 'Escribe el nombre de la empresa.';
    }
    if (s === 3) {
      const c = draft.customer;
      if (c.firstName.trim().length < 2) e.firstName = 'Escribe tu nombre.';
      if (c.lastName.trim().length < 2) e.lastName = 'Escribe tu apellido.';
      const em = emailSchema.safeParse(c.email);
      if (!em.success) e.email = em.error.issues[0].message;
      const ph = phoneSchema.safeParse(c.phone);
      if (!ph.success) e.phone = ph.error.issues[0].message;
      draft.participants.forEach((p, i) => {
        if (p.fullName.trim().length < 3) e[`p${i}`] = 'Escribe el nombre completo.';
        if (p.emergencyPhone && !phoneSchema.safeParse(p.emergencyPhone).success) e[`pe${i}`] = 'Teléfono inválido.';
      });
    }
    if (s === 6) {
      if (!draft.paymentMethod) e.paymentMethod = 'Elige cómo vas a pagar.';
      if (!draft.acceptTerms) e.acceptTerms = 'Debes aceptar las políticas de reserva y cancelación.';
    }
    return e;
  };

  const next = () => {
    // El titular viaja por defecto como primer adulto si no se escribió otro nombre.
    if (step === 3 && draft.participants[0] && !draft.participants[0].fullName.trim()) {
      const holder = `${draft.customer.firstName} ${draft.customer.lastName}`.trim();
      if (holder.length >= 3) {
        const participants = draft.participants.map((p, i) => (i === 0 ? { ...p, fullName: holder } : p));
        draft.participants = participants;
        update({ participants });
      }
    }
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) {
      document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (step === 2) update({ participants: syncParticipants(draft) });
    setStep((s) => s + 1);
  };
  const back = () => (step <= 1 ? navigate(`/tours/${slug}`) : setStep((s) => s - 1));

  const submit = async () => {
    const e = validate(6);
    setErrors(e);
    if (Object.keys(e).length) return;
    const payload = {
      tourDateId: draft.tourDateId,
      type: draft.type,
      adults: draft.adults,
      children: draft.children,
      companyName: draft.type === 'CORPORATE' ? draft.companyName : undefined,
      customer: draft.customer,
      participants: draft.participants,
      addons: Object.entries(draft.addons).filter(([, q]) => q > 0).map(([addonId, quantity]) => ({ addonId, quantity })),
      couponCode: draft.couponCode || undefined,
      paymentPlan: draft.paymentPlan,
      paymentMethod: draft.paymentMethod,
      notes: draft.notes || undefined,
      acceptTerms: draft.acceptTerms,
      idempotencyKey: draft.idempotencyKey,
    };
    const parsed = bookingCreateSchema.safeParse(payload);
    if (!parsed.success) {
      setSubmitError(parsed.error.issues[0].message);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { booking } = await api<{ booking: Booking }>('/bookings', { method: 'POST', json: payload });
      clearDraft(slug);
      navigate(`/reserva/${booking.code}`, { state: { booking }, replace: true });
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'No se pudo completar la reserva.');
      if (err instanceof ApiError && err.code === 'SOLD_OUT') tourQ.reload();
    } finally {
      setSubmitting(false);
    }
  };

  const section = 'animate-rise space-y-6';
  const card = (active: boolean) => `flex w-full items-start gap-4 rounded-2xl border-2 p-4 text-left transition ${active ? 'border-brand-500 bg-brand-50' : 'border-ink/10 hover:border-brand-300'}`;

  return (
    <>
      <Seo title={`Reservar ${tour.name}`} />
      <div className="border-b border-ink/5 bg-sand/60">
        <div className="container-page py-6"><Stepper current={step} /></div>
      </div>
      <div className="container-page grid gap-10 py-10 lg:grid-cols-[1fr_22rem]">
        <div>
          {step === 1 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">¿Cuándo te vas de aventura?</h1>
              {openDates.length === 0 && <p className="rounded-2xl bg-sand p-5">No hay fechas abiertas para esta excursión. <Link to="/contacto" className="font-semibold text-brand-600 underline">Escríbenos</Link> y te avisamos.</p>}
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Fecha de salida">
                {openDates.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={draft.tourDateId === d.id} onClick={() => (update({ tourDateId: d.id }), setErrors({}))} className={card(draft.tourDateId === d.id)}>
                    <CalendarDays className="mt-0.5 size-5 shrink-0 text-brand-500" />
                    <span className="flex-1">
                      <span className="block font-bold">{formatLongDate(d.startDate)}</span>
                      <span className="text-sm text-ink/55">{d.departureTime ?? tour.departureTime} · {formatMoney(d.priceOverride ?? tour.priceAdult)} p/p</span>
                    </span>
                    <span className={`text-sm font-bold ${d.seatsLeft === 0 ? 'text-ink/40' : d.seatsLeft <= 8 ? 'text-brand-600' : 'text-jungle-500'}`}>{d.seatsLeft === 0 ? 'Agotado' : `${d.seatsLeft} cupos`}</span>
                  </button>
                ))}
              </div>
              {errors.date && <p className="text-sm font-semibold text-red-600" role="alert">{errors.date}</p>}
              {date && date.seatsLeft === 0 && <Waitlist tourDateId={date.id} />}
            </section>
          )}

          {step === 2 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">¿Quiénes viajan?</h1>
              <fieldset>
                <legend className="mb-3 font-bold">Tipo de reserva</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(BOOKING_TYPES) as BookingType[]).filter((t) => t !== 'PRIVATE' || tour.pricePrivate != null).map((t) => {
                    const Icon = TYPE_ICONS[t];
                    return (
                      <button key={t} type="button" aria-pressed={draft.type === t} onClick={() => update({ type: t })} className={card(draft.type === t)}>
                        <Icon className="mt-0.5 size-5 shrink-0 text-brand-500" />
                        <span><span className="block font-bold">{BOOKING_TYPES[t]}</span><span className="text-sm text-ink/55">{TYPE_HINTS[t]}</span></span>
                      </button>
                    );
                  })}
                </div>
                {errors.type && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{errors.type}</p>}
              </fieldset>
              {draft.type === 'CORPORATE' && <TextInput label="Nombre de la empresa" value={draft.companyName} onChange={(e) => update({ companyName: e.target.value })} error={errors.companyName} />}
              <div className="space-y-3">
                <Counter label="Adultos" hint={`${formatMoney(date?.priceOverride ?? tour.priceAdult)} c/u`} value={draft.adults} min={1} max={Math.max(1, maxPeople - draft.children)} onChange={(n) => update({ adults: n })} />
                <Counter label="Niños" hint={tour.priceChild != null ? `${formatMoney(tour.priceChild)} c/u` : 'Mismo precio que adultos'} value={draft.children} min={0} max={Math.max(0, maxPeople - draft.adults)} onChange={(n) => update({ children: n })} />
              </div>
              {draft.type === 'GROUP' && tour.groupMinSize && tour.priceGroup != null && (
                <p className={`rounded-2xl p-4 text-sm ${people >= tour.groupMinSize ? 'bg-jungle-50 text-jungle-600' : 'bg-sand text-ink/65'}`}>
                  {people >= tour.groupMinSize ? `¡Tarifa grupal aplicada! ${formatMoney(tour.priceGroup)} por adulto.` : `La tarifa grupal (${formatMoney(tour.priceGroup)} por adulto) aplica desde ${tour.groupMinSize} personas. Te faltan ${tour.groupMinSize - people}.`}
                </p>
              )}
              {draft.type === 'PRIVATE' && tour.pricePrivate != null && <p className="rounded-2xl bg-sand p-4 text-sm text-ink/65">Tarifa privada desde {formatMoney(tour.pricePrivate)} por la salida completa (hasta {date?.capacity} personas).</p>}
              {errors.people && <p className="text-sm font-semibold text-red-600" role="alert">{errors.people}</p>}
              {soldOut && date && <Waitlist tourDateId={date.id} />}
            </section>
          )}

          {step === 3 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">Tus datos</h1>
              <div className="grid gap-5 sm:grid-cols-2">
                <TextInput label="Nombre" autoComplete="given-name" value={draft.customer.firstName} onChange={(e) => update({ customer: { ...draft.customer, firstName: e.target.value } })} error={errors.firstName} />
                <TextInput label="Apellido" autoComplete="family-name" value={draft.customer.lastName} onChange={(e) => update({ customer: { ...draft.customer, lastName: e.target.value } })} error={errors.lastName} />
                <TextInput label="Correo" type="email" autoComplete="email" value={draft.customer.email} onChange={(e) => update({ customer: { ...draft.customer, email: e.target.value } })} error={errors.email} hint="Aquí te enviaremos la confirmación." />
                <TextInput label="Teléfono / WhatsApp" type="tel" autoComplete="tel" value={draft.customer.phone} onChange={(e) => update({ customer: { ...draft.customer, phone: e.target.value } })} error={errors.phone} placeholder="809-555-1234" />
              </div>
              <div>
                <h2 className="mb-1 text-xl font-black">Participantes ({people})</h2>
                <p className="mb-4 text-sm text-ink/55">El contacto de emergencia es opcional y solo lo verá el equipo del viaje.</p>
                <div className="space-y-4">
                  {draft.participants.map((p, i) => (
                    <details key={i} open={i === 0 || Boolean(errors[`p${i}`])} className="group rounded-2xl border border-ink/10 p-4 open:bg-sand/40">
                      <summary className="flex cursor-pointer list-none items-center justify-between font-bold">
                        <span>{p.type === 'ADULT' ? 'Adulto' : 'Niño/a'} {i + 1}{p.fullName && <span className="font-normal text-ink/55"> · {p.fullName}</span>}</span>
                        {errors[`p${i}`] && <span className="text-sm font-semibold text-red-600">Falta el nombre</span>}
                      </summary>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        {(['fullName', 'documentId', 'emergencyContact', 'emergencyPhone'] as const).map((f) => (
                          <TextInput key={f}
                            label={{ fullName: 'Nombre completo', documentId: 'Cédula o pasaporte', emergencyContact: 'Contacto de emergencia', emergencyPhone: 'Teléfono de emergencia' }[f]}
                            optional={f !== 'fullName'}
                            value={p[f]}
                            error={f === 'fullName' ? errors[`p${i}`] : f === 'emergencyPhone' ? errors[`pe${i}`] : undefined}
                            onChange={(e) => update({ participants: draft.participants.map((x, j) => (j === i ? { ...x, [f]: e.target.value } : x)) })}
                          />
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">¿Quieres agregar algo más?</h1>
              {tour.addons.length === 0 ? (
                <p className="rounded-2xl bg-sand p-5 text-ink/65">Esta excursión no tiene servicios adicionales. ¡Ya lo tienes todo incluido!</p>
              ) : (
                <div className="space-y-3">
                  {tour.addons.map((a) => {
                    const qty = draft.addons[a.id] ?? 0;
                    return (
                      <label key={a.id} className={`${card(qty > 0)} cursor-pointer`}>
                        <input type="checkbox" className="mt-1 size-5 accent-brand-500" checked={qty > 0} onChange={(e) => update({ addons: { ...draft.addons, [a.id]: e.target.checked ? 1 : 0 } })} />
                        <span className="flex-1">
                          <span className="block font-bold">{a.name}</span>
                          {a.description && <span className="block text-sm text-ink/55">{a.description}</span>}
                        </span>
                        <span className="text-right font-bold">{formatMoney(a.price)}<span className="block text-xs font-normal text-ink/50">{a.perPerson ? `por persona (×${people})` : 'por reserva'}</span></span>
                      </label>
                    );
                  })}
                </div>
              )}
              <TextArea label="Notas para el equipo" optional value={draft.notes} onChange={(e) => update({ notes: e.target.value })} placeholder="Alergias, celebraciones, preferencias de asiento…" className="min-h-24" />
            </section>
          )}

          {step === 5 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">Revisa tu reserva</h1>
              <dl className="grid gap-4 rounded-2xl border border-ink/10 p-5 sm:grid-cols-2">
                <div><dt className="text-sm text-ink/55">Excursión</dt><dd className="font-bold">{tour.name}</dd></div>
                <div><dt className="text-sm text-ink/55">Fecha</dt><dd className="font-bold">{date && formatLongDate(date.startDate)}</dd></div>
                <div><dt className="text-sm text-ink/55">Tipo</dt><dd className="font-bold">{BOOKING_TYPES[draft.type]}{draft.companyName && draft.type === 'CORPORATE' ? ` · ${draft.companyName}` : ''}</dd></div>
                <div><dt className="text-sm text-ink/55">Titular</dt><dd className="font-bold">{draft.customer.firstName} {draft.customer.lastName}</dd></div>
                <div className="sm:col-span-2"><dt className="text-sm text-ink/55">Participantes</dt><dd>{draft.participants.map((p) => p.fullName).join(', ')}</dd></div>
              </dl>
              <PriceTable quote={quote} loading={quoting} />
              {errors.quote && <p className="text-sm font-semibold text-red-600" role="alert">{errors.quote}</p>}
              <div className="flex items-end gap-3">
                <div className="flex-1"><TextInput label="Código promocional" optional value={draft.couponCode} onChange={(e) => update({ couponCode: e.target.value.toUpperCase() })} error={errors.couponCode || undefined} /></div>
              </div>
              {quote?.couponApplied && <p className="flex items-center gap-2 text-sm font-semibold text-jungle-600"><Tag className="size-4" />Cupón {quote.couponApplied} aplicado.</p>}
            </section>
          )}

          {step === 6 && (
            <section className={section}>
              <h1 className="text-3xl font-black sm:text-4xl">¿Cómo quieres pagar?</h1>
              <fieldset>
                <legend className="mb-3 font-bold">Plan de pago</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(Object.keys(PAYMENT_PLANS) as (keyof typeof PAYMENT_PLANS)[]).filter((p) => p === 'FULL' || tour.depositPerPerson != null).map((p) => (
                    <button key={p} type="button" aria-pressed={draft.paymentPlan === p} onClick={() => update({ paymentPlan: p })} className={card(draft.paymentPlan === p)}>
                      <span>
                        <span className="block font-bold">{PAYMENT_PLANS[p]}</span>
                        <span className="text-sm text-ink/55">{p === 'FULL' ? 'Pagas el total y listo.' : `Separa tu cupo con ${formatMoney(tour.depositPerPerson ?? 0)} por persona y paga el resto antes del viaje.`}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-3 font-bold">Método de pago</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(methodsQ.data?.items ?? []).map((m) => (
                    <button key={m.key} type="button" disabled={!m.available} aria-pressed={draft.paymentMethod === m.key} onClick={() => (update({ paymentMethod: m.key as BookingDraft['paymentMethod'] }), setErrors((e) => ({ ...e, paymentMethod: '' })))}
                      className={`${card(draft.paymentMethod === m.key)} disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-ink/10`}>
                      <span className="flex-1">
                        <span className="block font-bold">{m.label}</span>
                        <span className="text-sm text-ink/55">{m.available ? (m.key === 'TRANSFER' ? 'Te enviamos los datos bancarios por WhatsApp.' : 'Coordinamos contigo dónde y cuándo pagar.') : 'Próximamente'}</span>
                      </span>
                    </button>
                  ))}
                </div>
                {errors.paymentMethod && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{errors.paymentMethod}</p>}
              </fieldset>
              <PriceTable quote={quote} loading={quoting} showDue />
              <details className="rounded-2xl bg-sand p-4 text-sm text-ink/70"><summary className="cursor-pointer font-semibold text-ink">Política de cancelación</summary><p className="mt-3">{tour.cancellationPolicy}</p></details>
              <Checkbox label="Acepto las políticas de reserva y cancelación de EntoursRD." checked={draft.acceptTerms} onChange={(e) => (update({ acceptTerms: e.target.checked }), setErrors((er) => ({ ...er, acceptTerms: '' })))} error={errors.acceptTerms || undefined} />
              <Checkbox label="Quiero recibir promociones y nuevas salidas (puedo darme de baja cuando quiera)." checked={draft.customer.marketingConsent} onChange={(e) => update({ customer: { ...draft.customer, marketingConsent: e.target.checked } })} />
              {submitError && <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700" role="alert">{submitError}</p>}
            </section>
          )}

          <div className="mt-10 flex items-center justify-between gap-3 border-t border-ink/10 pt-6">
            <Button variant="ghost" onClick={back}><ArrowLeft className="size-4" />{step <= 1 ? 'Volver al tour' : 'Atrás'}</Button>
            {step < 6 ? (
              <Button size="lg" onClick={next} disabled={(step === 1 && !date) || (step === 5 && (quoting || !quote))}>Continuar <ArrowRight className="size-4" /></Button>
            ) : (
              <Button size="lg" onClick={submit} loading={submitting}>Confirmar reserva</Button>
            )}
          </div>
          <p className="mt-3 text-right text-xs text-ink/45">Paso {step + 1} de {STEPS.length}</p>
        </div>

        <aside className="order-first lg:order-none">
          <div className="sticky top-24 overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-card)] ring-1 ring-ink/5">
            <TourImage src={tour.images[0]?.url} alt={tour.name} className="hidden aspect-[16/9] w-full lg:block" />
            <div className="space-y-3 p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-brand-600">Tu excursión</p>
              <h2 className="text-xl font-black leading-tight">{tour.name}</h2>
              <ul className="space-y-1.5 text-sm text-ink/65">
                <li className="flex items-center gap-2"><MapPin className="size-4 text-brand-500" />{tour.meetingPoint}</li>
                <li className="flex items-center gap-2"><Clock className="size-4 text-brand-500" />{tour.durationLabel}</li>
                {date && <li className="flex items-center gap-2"><CalendarDays className="size-4 text-brand-500" />{formatLongDate(date.startDate)}</li>}
                <li className="flex items-center gap-2"><Users className="size-4 text-brand-500" />{people} {people === 1 ? 'persona' : 'personas'}</li>
              </ul>
              {quote && step >= 5 && (
                <p className="flex items-baseline justify-between border-t border-ink/10 pt-3"><span className="font-semibold">Total</span><span className="font-display text-2xl font-black text-brand-600">{formatMoney(quote.total)}</span></p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}

function PriceTable({ quote, loading, showDue }: { quote: PricingResult | null; loading: boolean; showDue?: boolean }) {
  if (loading && !quote) return <Skeleton className="h-40" />;
  if (!quote) return null;
  return (
    <div className={`rounded-2xl border border-ink/10 p-5 transition ${loading ? 'opacity-60' : ''}`}>
      <table className="w-full text-sm">
        <tbody>
          {quote.lines.map((l, i) => (
            <tr key={i}><td className="py-1.5 text-ink/70">{l.label} {l.quantity > 1 && `× ${l.quantity}`}</td><td className="py-1.5 text-right font-semibold">{formatMoney(l.total)}</td></tr>
          ))}
          {quote.discount > 0 && <tr className="text-jungle-600"><td className="py-1.5">Descuento</td><td className="py-1.5 text-right font-semibold">−{formatMoney(quote.discount)}</td></tr>}
        </tbody>
        <tfoot>
          <tr className="border-t border-ink/10"><td className="pt-3 text-base font-bold">Total</td><td className="pt-3 text-right font-display text-2xl font-black">{formatMoney(quote.total)}</td></tr>
          {showDue && quote.amountDueNow < quote.total && (
            <tr><td className="pt-1 text-brand-700">Abono para separar</td><td className="pt-1 text-right font-bold text-brand-700">{formatMoney(quote.amountDueNow)}</td></tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

function Waitlist({ tourDateId }: { tourDateId: string }) {
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', participants: 1 });
  const [state, setState] = useState<{ status: 'idle' | 'sending' | 'done'; error?: string }>({ status: 'idle' });
  const join = async () => {
    const parsed = waitlistSchema.safeParse({ ...form, tourDateId });
    if (!parsed.success) return setState({ status: 'idle', error: parsed.error.issues[0].message });
    setState({ status: 'sending' });
    try {
      await api('/waitlist', { method: 'POST', json: parsed.data });
      setState({ status: 'done' });
    } catch (e) {
      setState({ status: 'idle', error: e instanceof ApiError ? e.message : 'No se pudo registrar.' });
    }
  };
  if (state.status === 'done') return <p className="flex items-center gap-2 rounded-2xl bg-jungle-50 p-5 font-semibold text-jungle-600"><CheckCircle2 className="size-5" />¡Listo! Te avisaremos si se libera un cupo.</p>;
  return (
    <div className="space-y-4 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/50 p-5">
      <p className="flex items-center gap-2 font-bold"><BellRing className="size-5 text-brand-500" />Únete a la lista de espera</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput label="Nombre completo" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <TextInput label="Correo" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <TextInput label="WhatsApp" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <TextInput label="Personas" type="number" min={1} max={50} value={form.participants} onChange={(e) => setForm({ ...form, participants: Number(e.target.value) || 1 })} />
      </div>
      {state.error && <p className="text-sm font-semibold text-red-600" role="alert">{state.error}</p>}
      <Button variant="dark" onClick={join} loading={state.status === 'sending'}>Avisarme si hay cupo</Button>
    </div>
  );
}
