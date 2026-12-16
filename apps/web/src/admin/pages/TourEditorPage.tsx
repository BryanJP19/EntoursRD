import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Archive, Eye, EyeOff, Plus, Trash2, ExternalLink } from 'lucide-react';
import { TOUR_CATEGORIES, TOUR_STATUS, TOUR_DATE_STATUS } from '@entours/shared/constants';
import { authApi, useAuth } from '../../lib/auth';
import { useAsync } from '../../hooks/useAsync';
import { formatDate, formatMoney } from '../../lib/format';
import { Badge, DemoNotice, TourImage } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { Checkbox, SelectInput, TextArea, TextInput } from '../../components/ui/Field';
import { Card, DataTable, FormError, Modal, PageTitle, Spinner, Tabs, useForm, useToast } from '../ui';
import { tourStatusTone } from './ToursPage';

interface Destination { id: string; name: string }
interface TourDate { id: string; startDate: string; endDate: string; departureTime: string | null; capacity: number; seatsBooked: number; priceOverride: number | null; status: keyof typeof TOUR_DATE_STATUS; notes: string | null }
interface Addon { id?: string; name: string; description: string | null; price: number; perPerson: boolean; isActive: boolean }
interface CostItem { category: string; description: string | null; amount: number; basis: 'PER_TRIP' | 'PER_PERSON' }
interface Tour {
  id: string; name: string; slug: string; summary: string; description: string; destinationId: string; category: string; status: keyof typeof TOUR_STATUS;
  isFeatured: boolean; isDemo: boolean; durationDays: number; durationLabel: string; currency: 'DOP' | 'USD';
  priceAdult: number; priceChild: number | null; priceGroup: number | null; groupMinSize: number | null; pricePrivate: number | null; depositPerPerson: number | null; defaultCapacity: number;
  meetingPoint: string; departureTime: string | null; latitude: number | null; longitude: number | null; videoUrl: string | null;
  highlights: string[]; includes: string[]; excludes: string[]; recommendations: string[]; whatToBring: string[]; cancellationPolicy: string;
  itinerary: { time: string; title: string; description: string }[]; seoTitle: string | null; seoDescription: string | null;
  images: { id: string; url: string; alt: string }[]; addons: Addon[]; costItems?: CostItem[]; dates: TourDate[];
}

type TabKey = 'general' | 'prices' | 'content' | 'photos' | 'dates' | 'addons' | 'costs';

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const s = (v: unknown) => (v == null ? '' : String(v));

export function TourEditorPage() {
  const { id } = useParams();
  const isNew = id === 'nuevo';
  const { can } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [tab, setTab] = useState<TabKey>('general');
  const tour = useAsync(() => (isNew ? Promise.resolve(null) : authApi<{ tour: Tour }>(`/admin/tours/${id}`).then((r) => r.tour)), [id]);
  const destinations = useAsync(() => authApi<{ items: Destination[] }>('/admin/tours/destinations').then((r) => r.items), []);
  const [current, setCurrent] = useState<Tour | null>(null);
  useEffect(() => setCurrent(tour.data), [tour.data]);
  const writable = can('tours.write');

  if (!isNew && !current) return tour.error ? <Card><p className="text-red-600">{tour.error.message}</p></Card> : <div className="grid place-items-center py-24"><Spinner /></div>;

  const setStatus = async (status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') => {
    try {
      const r = await authApi<{ tour: Tour }>(`/admin/tours/${current!.id}/status`, { method: 'PATCH', json: { status } });
      setCurrent(r.tour);
      toast(status === 'PUBLISHED' ? 'Tour publicado' : status === 'ARCHIVED' ? 'Tour archivado' : 'Tour despublicado');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cambiar el estado.', 'error');
    }
  };

  return (
    <>
      <Link to="/admin/tours" className="mb-3 inline-flex items-center gap-1 text-sm text-ink/55 hover:text-brand-600 dark:text-white/55"><ArrowLeft className="size-4" />Tours</Link>
      <PageTitle
        title={isNew ? 'Nuevo tour' : current!.name}
        subtitle={!isNew && <span className="flex flex-wrap items-center gap-2"><Badge tone={tourStatusTone[current!.status]}>{TOUR_STATUS[current!.status]}</Badge>{current!.isDemo && <DemoNotice />}</span>}
        actions={!isNew && writable && (
          <>
            {current!.status === 'PUBLISHED' && <a href={`/tours/${current!.slug}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 px-3 text-sm font-semibold text-brand-600">Ver en el sitio<ExternalLink className="size-3.5" /></a>}
            {current!.status !== 'PUBLISHED' && <Button size="sm" onClick={() => setStatus('PUBLISHED')}><Eye className="size-4" />Publicar</Button>}
            {current!.status === 'PUBLISHED' && <Button size="sm" variant="outline" onClick={() => setStatus('DRAFT')}><EyeOff className="size-4" />Despublicar</Button>}
            {current!.status !== 'ARCHIVED' && <Button size="sm" variant="ghost" onClick={() => setStatus('ARCHIVED')}><Archive className="size-4" />Archivar</Button>}
          </>
        )}
      />
      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'general', label: 'Datos generales' },
          { key: 'prices', label: 'Precios y cupos' },
          { key: 'content', label: 'Contenido' },
          { key: 'photos', label: 'Fotos', hidden: isNew },
          { key: 'dates', label: 'Salidas', hidden: isNew },
          { key: 'addons', label: 'Extras', hidden: isNew },
          { key: 'costs', label: 'Costos y rentabilidad', hidden: isNew || !can('finance.read') },
        ]}
      />
      {(tab === 'general' || tab === 'prices' || tab === 'content') && (
        <TourForm
          key={current?.id ?? 'new'}
          tab={tab}
          tour={current}
          destinations={destinations.data ?? []}
          readOnly={!writable}
          onSaved={(t) => { setCurrent(t); toast('Cambios guardados'); if (isNew) nav(`/admin/tours/${t.id}`, { replace: true }); }}
        />
      )}
      {tab === 'photos' && current && <PhotosTab tour={current} readOnly={!writable} onSaved={setCurrent} />}
      {tab === 'dates' && current && <DatesTab tour={current} readOnly={!writable} onChanged={tour.reload} />}
      {tab === 'addons' && current && <AddonsTab tour={current} readOnly={!writable} onSaved={setCurrent} />}
      {tab === 'costs' && current && <CostsTab tour={current} readOnly={!can('finance.write')} onSaved={setCurrent} />}
    </>
  );
}

/* ───────── Datos generales, precios y contenido (un solo formulario) ───────── */

function toForm(t: Tour | null) {
  return {
    name: s(t?.name), slug: s(t?.slug), summary: s(t?.summary), description: s(t?.description), destinationId: s(t?.destinationId), category: t?.category ?? 'BEACH',
    isFeatured: t?.isFeatured ?? false, durationDays: s(t?.durationDays ?? 1), durationLabel: s(t?.durationLabel ?? '1 día (full day)'), currency: t?.currency ?? 'DOP',
    priceAdult: s(t?.priceAdult), priceChild: s(t?.priceChild), priceGroup: s(t?.priceGroup), groupMinSize: s(t?.groupMinSize), pricePrivate: s(t?.pricePrivate), depositPerPerson: s(t?.depositPerPerson),
    defaultCapacity: s(t?.defaultCapacity ?? 30), meetingPoint: s(t?.meetingPoint ?? 'Plaza Sambil, puerta Kennedy, Santo Domingo'), departureTime: s(t?.departureTime), latitude: s(t?.latitude), longitude: s(t?.longitude), videoUrl: s(t?.videoUrl),
    highlights: (t?.highlights ?? []).join('\n'), includes: (t?.includes ?? []).join('\n'), excludes: (t?.excludes ?? []).join('\n'), recommendations: (t?.recommendations ?? []).join('\n'), whatToBring: (t?.whatToBring ?? []).join('\n'),
    cancellationPolicy: s(t?.cancellationPolicy), itinerary: t?.itinerary ?? [], seoTitle: s(t?.seoTitle), seoDescription: s(t?.seoDescription),
  };
}

function TourForm({ tab, tour, destinations, readOnly, onSaved }: { tab: TabKey; tour: Tour | null; destinations: Destination[]; readOnly: boolean; onSaved: (t: Tour) => void }) {
  const f = useForm(toForm(tour));
  const { values: v } = f;
  const save = f.submit(async (val) => {
    const body = { ...val, highlights: lines(val.highlights), includes: lines(val.includes), excludes: lines(val.excludes), recommendations: lines(val.recommendations), whatToBring: lines(val.whatToBring) };
    const r = await authApi<{ tour: Tour }>(tour ? `/admin/tours/${tour.id}` : '/admin/tours', { method: tour ? 'PUT' : 'POST', json: body });
    onSaved(r.tour);
  });
  const errorTabs = Object.keys(f.errors).filter((k) => f.errors[k]);
  const slugify = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

  return (
    <form onSubmit={save}>
      <fieldset disabled={readOnly} className="space-y-6">
        <FormError message={f.formError && `${f.formError}${errorTabs.length ? ` Campos: ${errorTabs.join(', ')}.` : ''}`} />
        {tab === 'general' && (
          <Card>
            <div className="grid gap-4 md:grid-cols-2">
              <TextInput label="Nombre" {...f.field('name')} onChange={(e) => { f.set('name', e.target.value); if (!tour) f.set('slug', slugify(e.target.value)); }} />
              <TextInput label="Dirección web (slug)" hint={`/tours/${v.slug || '...'}`} {...f.field('slug')} />
              <SelectInput label="Destino" {...f.field('destinationId')}>
                <option value="">Elige…</option>
                {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </SelectInput>
              <SelectInput label="Categoría" {...f.field('category')}>
                {Object.entries(TOUR_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </SelectInput>
              <TextInput label="Días de duración" type="number" min={1} {...f.field('durationDays')} />
              <TextInput label="Duración (texto)" placeholder="1 día (full day)" {...f.field('durationLabel')} />
              <TextInput label="Punto de encuentro" {...f.field('meetingPoint')} />
              <TextInput label="Hora de salida" optional placeholder="5:00 AM" {...f.field('departureTime')} />
              <TextInput label="Latitud" optional {...f.field('latitude')} />
              <TextInput label="Longitud" optional {...f.field('longitude')} />
              <TextInput label="Video (URL)" optional {...f.field('videoUrl')} />
              <div className="flex items-end pb-3"><Checkbox label="Destacar en la página de inicio" checked={v.isFeatured} onChange={(e) => f.set('isFeatured', e.target.checked)} /></div>
              <TextArea label="Resumen (tarjeta)" className="min-h-20 md:col-span-2" {...f.field('summary')} />
              <div className="md:col-span-2"><TextArea label="Descripción completa" {...f.field('description')} /></div>
              <TextInput label="Título SEO" optional {...f.field('seoTitle')} />
              <TextInput label="Descripción SEO" optional {...f.field('seoDescription')} />
            </div>
          </Card>
        )}
        {tab === 'prices' && (
          <Card>
            <div className="grid gap-4 md:grid-cols-3">
              <SelectInput label="Moneda" {...f.field('currency')}><option value="DOP">RD$ (pesos)</option><option value="USD">US$ (dólares)</option></SelectInput>
              <TextInput label="Precio adulto" type="number" min={0} step="0.01" {...f.field('priceAdult')} />
              <TextInput label="Precio niño" optional hint="Vacío = paga como adulto" type="number" min={0} step="0.01" {...f.field('priceChild')} />
              <TextInput label="Precio grupal por persona" optional type="number" min={0} step="0.01" {...f.field('priceGroup')} />
              <TextInput label="Mínimo de personas para tarifa grupal" optional type="number" min={2} {...f.field('groupMinSize')} />
              <TextInput label="Tarifa mínima de tour privado" optional hint="Bloquea toda la salida" type="number" min={0} step="0.01" {...f.field('pricePrivate')} />
              <TextInput label="Abono por persona" optional hint="Vacío = no admite abono" type="number" min={0} step="0.01" {...f.field('depositPerPerson')} />
              <TextInput label="Capacidad por defecto" type="number" min={1} {...f.field('defaultCapacity')} />
            </div>
            <p className="mt-4 text-xs text-ink/50 dark:text-white/50">Los precios para clientes especiales se manejan con cupones de descuento. El precio de una salida concreta se puede ajustar en la pestaña Salidas.</p>
          </Card>
        )}
        {tab === 'content' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Listas (una línea por elemento)">
              <div className="space-y-4">
                <TextArea label="Paradas y atractivos" className="min-h-24" {...f.field('highlights')} />
                <TextArea label="Incluye" className="min-h-24" {...f.field('includes')} />
                <TextArea label="No incluye" className="min-h-20" {...f.field('excludes')} />
                <TextArea label="Recomendaciones" className="min-h-20" {...f.field('recommendations')} />
                <TextArea label="Qué llevar" className="min-h-20" {...f.field('whatToBring')} />
              </div>
            </Card>
            <div className="space-y-6">
              <Card title="Itinerario" actions={!readOnly && <Button type="button" size="sm" variant="ghost" onClick={() => f.set('itinerary', [...v.itinerary, { time: '', title: '', description: '' }])}><Plus className="size-4" />Agregar</Button>}>
                {!v.itinerary.length && <p className="text-sm text-ink/50 dark:text-white/50">Sin pasos todavía.</p>}
                <ol className="space-y-3">
                  {v.itinerary.map((it, i) => {
                    const upd = (k: 'time' | 'title' | 'description', val: string) => f.set('itinerary', v.itinerary.map((x, j) => (j === i ? { ...x, [k]: val } : x)));
                    return (
                      <li key={i} className="grid gap-2 rounded-xl border border-ink/8 p-3 dark:border-white/10 sm:grid-cols-[7rem_1fr_auto]">
                        <input aria-label="Hora" placeholder="5:00 AM" value={it.time} onChange={(e) => upd('time', e.target.value)} className="rounded-lg border border-ink/15 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-neutral-900" />
                        <input aria-label="Título" placeholder="Título" value={it.title} onChange={(e) => upd('title', e.target.value)} className="rounded-lg border border-ink/15 px-2 py-1.5 text-sm dark:border-white/15 dark:bg-neutral-900" />
                        <button type="button" aria-label="Quitar paso" onClick={() => f.set('itinerary', v.itinerary.filter((_, j) => j !== i))} className="justify-self-end rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15"><Trash2 className="size-4" /></button>
                        <textarea aria-label="Descripción" placeholder="Descripción" value={it.description} onChange={(e) => upd('description', e.target.value)} className="rounded-lg border border-ink/15 px-2 py-1.5 text-sm sm:col-span-3 dark:border-white/15 dark:bg-neutral-900" />
                      </li>
                    );
                  })}
                </ol>
              </Card>
              <Card><TextArea label="Política de cancelación" {...f.field('cancellationPolicy')} /></Card>
            </div>
          </div>
        )}
        {!readOnly && <div className="flex justify-end"><Button type="submit" loading={f.saving}>{tour ? 'Guardar cambios' : 'Crear como borrador'}</Button></div>}
      </fieldset>
    </form>
  );
}

/* ───────── Fotos ───────── */

function PhotosTab({ tour, readOnly, onSaved }: { tour: Tour; readOnly: boolean; onSaved: (t: Tour) => void }) {
  const toast = useToast();
  const f = useForm({ images: tour.images.map(({ url, alt }) => ({ url, alt })) });
  const imgs = f.values.images;
  const move = (i: number, d: -1 | 1) => { const a = [...imgs]; [a[i], a[i + d]] = [a[i + d], a[i]]; f.set('images', a); };
  const save = f.submit(async (v) => { const r = await authApi<{ tour: Tour }>(`/admin/tours/${tour.id}/images`, { method: 'PUT', json: v }); onSaved(r.tour); toast('Fotos guardadas'); });
  return (
    <Card title="Fotos del tour" actions={!readOnly && <Button size="sm" variant="ghost" onClick={() => f.set('images', [...imgs, { url: '/images/tours/', alt: '' }])}><Plus className="size-4" />Agregar foto</Button>}>
      <FormError message={f.formError} />
      <p className="mb-4 text-sm text-ink/55 dark:text-white/55">La primera foto es la portada. Usa rutas del sitio (/images/…) o enlaces https. El texto alternativo describe la foto para accesibilidad y buscadores.</p>
      <ul className="space-y-3">
        {imgs.map((img, i) => (
          <li key={i} className="flex flex-col gap-3 rounded-xl border border-ink/8 p-3 dark:border-white/10 sm:flex-row sm:items-center">
            <TourImage src={img.url.length > 16 ? img.url : null} alt={img.alt} className="h-20 w-32 shrink-0 rounded-lg" />
            <div className="grid flex-1 gap-2 sm:grid-cols-2">
              <input aria-label="Ruta o URL" value={img.url} disabled={readOnly} onChange={(e) => f.set('images', imgs.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} className="rounded-lg border border-ink/15 px-3 py-2 text-sm dark:border-white/15 dark:bg-neutral-900" />
              <input aria-label="Texto alternativo" placeholder="Descripción de la foto" value={img.alt} disabled={readOnly} onChange={(e) => f.set('images', imgs.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} className="rounded-lg border border-ink/15 px-3 py-2 text-sm dark:border-white/15 dark:bg-neutral-900" />
            </div>
            {!readOnly && (
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">↑</Button>
                <Button size="sm" variant="ghost" disabled={i === imgs.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">↓</Button>
                <Button size="sm" variant="ghost" onClick={() => f.set('images', imgs.filter((_, j) => j !== i))} aria-label="Quitar foto"><Trash2 className="size-4 text-red-600" /></Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && <div className="mt-4 flex justify-end"><Button loading={f.saving} onClick={() => save()}>Guardar fotos</Button></div>}
    </Card>
  );
}

/* ───────── Salidas ───────── */

function DatesTab({ tour, readOnly, onChanged }: { tour: Tour; readOnly: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState<TourDate | 'new' | null>(null);
  return (
    <>
      <div className="mb-3 flex justify-end">{!readOnly && <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Nueva salida</Button>}</div>
      <DataTable
        rows={tour.dates}
        onRowClick={readOnly ? undefined : setEditing}
        empty="Este tour no tiene salidas programadas."
        columns={[
          { header: 'Fecha', cell: (d) => <span className="font-semibold">{formatDate(d.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span> },
          { header: 'Estado', cell: (d) => <Badge tone={d.status === 'OPEN' ? 'green' : d.status === 'CANCELLED' ? 'red' : 'muted'}>{TOUR_DATE_STATUS[d.status]}</Badge> },
          { header: 'Cupos', cell: (d) => `${d.seatsBooked}/${d.capacity}`, className: 'tabular-nums' },
          { header: 'Precio', cell: (d) => (d.priceOverride != null ? formatMoney(d.priceOverride) : <span className="text-ink/45 dark:text-white/45">Del tour</span>) },
          { header: 'Notas', cell: (d) => <span className="line-clamp-1 text-xs text-ink/55 dark:text-white/55">{d.notes}</span> },
        ]}
      />
      <DateModal tour={tour} date={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
    </>
  );
}

function DateModal({ tour, date, onClose, onSaved }: { tour: Tour; date: TourDate | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const d = date && date !== 'new' ? date : null;
  const init = () => ({ startDate: d?.startDate.slice(0, 10) ?? '', endDate: d?.endDate.slice(0, 10) ?? '', departureTime: s(d?.departureTime ?? tour.departureTime), capacity: s(d?.capacity ?? tour.defaultCapacity), priceOverride: s(d?.priceOverride), status: d?.status ?? 'OPEN', notes: s(d?.notes) });
  const f = useForm(init());
  useEffect(() => { if (date) f.setValues(init()); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = f.submit(async (v) => {
    await authApi(d ? `/admin/tours/dates/${d.id}` : `/admin/tours/${tour.id}/dates`, { method: d ? 'PUT' : 'POST', json: v });
    onSaved();
  });
  return (
    <Modal open={!!date} onClose={onClose} title={d ? 'Editar salida' : 'Nueva salida'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
      <FormError message={f.formError} />
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Fecha de salida" type="date" {...f.field('startDate')} />
        <TextInput label="Fecha de regreso" optional hint={`Por defecto: ${tour.durationDays} día(s)`} type="date" {...f.field('endDate')} />
        <TextInput label="Hora de salida" optional {...f.field('departureTime')} />
        <TextInput label="Capacidad" type="number" min={1} hint={d ? `${d.seatsBooked} cupos vendidos` : undefined} {...f.field('capacity')} />
        <TextInput label="Precio especial por persona" optional type="number" min={0} {...f.field('priceOverride')} />
        <SelectInput label="Estado" {...f.field('status')}>{Object.entries(TOUR_DATE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectInput>
        <div className="sm:col-span-2"><TextArea label="Notas internas" optional className="min-h-20" {...f.field('notes')} /></div>
      </form>
    </Modal>
  );
}

/* ───────── Extras ───────── */

function AddonsTab({ tour, readOnly, onSaved }: { tour: Tour; readOnly: boolean; onSaved: (t: Tour) => void }) {
  const toast = useToast();
  const f = useForm({ addons: tour.addons.filter((a) => a.isActive).map((a) => ({ ...a, price: String(a.price) })) });
  const list = f.values.addons;
  const upd = (i: number, patch: Partial<(typeof list)[number]>) => f.set('addons', list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = f.submit(async (v) => { const r = await authApi<{ tour: Tour }>(`/admin/tours/${tour.id}/addons`, { method: 'PUT', json: v }); onSaved(r.tour); toast('Extras guardados'); });
  const input = 'rounded-lg border border-ink/15 px-3 py-2 text-sm dark:border-white/15 dark:bg-neutral-900';
  return (
    <Card title="Extras opcionales" actions={!readOnly && <Button size="sm" variant="ghost" onClick={() => f.set('addons', [...list, { name: '', description: '', price: '', perPerson: true, isActive: true }])}><Plus className="size-4" />Agregar extra</Button>}>
      <FormError message={f.formError} />
      <p className="mb-4 text-sm text-ink/55 dark:text-white/55">Un extra que ya se vendió no se borra: al quitarlo se desactiva para conservar las reservas existentes.</p>
      {!list.length && <p className="text-sm text-ink/50 dark:text-white/50">Sin extras activos.</p>}
      <ul className="space-y-3">
        {list.map((a, i) => (
          <li key={a.id ?? `n${i}`} className="grid gap-2 rounded-xl border border-ink/8 p-3 dark:border-white/10 sm:grid-cols-[1fr_8rem_auto_auto] sm:items-center">
            <input aria-label="Nombre del extra" placeholder="Nombre" disabled={readOnly} value={a.name} onChange={(e) => upd(i, { name: e.target.value })} className={input} />
            <input aria-label="Precio" type="number" min={0} placeholder="Precio" disabled={readOnly} value={a.price} onChange={(e) => upd(i, { price: e.target.value })} className={input} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={readOnly} checked={a.perPerson} onChange={(e) => upd(i, { perPerson: e.target.checked })} className="accent-brand-500" />Por persona</label>
            {!readOnly && <Button size="sm" variant="ghost" aria-label="Quitar extra" onClick={() => f.set('addons', list.filter((_, j) => j !== i))}><Trash2 className="size-4 text-red-600" /></Button>}
          </li>
        ))}
      </ul>
      {!readOnly && <div className="mt-4 flex justify-end"><Button loading={f.saving} onClick={() => save()}>Guardar extras</Button></div>}
    </Card>
  );
}

/* ───────── Costos y rentabilidad ───────── */

interface ProfitRow {
  id: string; startDate: string; status: string; participants: number; capacity: number; fixedCost: number; variableCostPerPerson: number; estimatedTotalCost: number;
  costPerParticipant: number | null; expectedRevenue: number; realRevenue: number; estimatedProfit: number; estimatedMargin: number | null; realProfit: number;
  breakEvenParticipants: number | null; breakEvenReachable: boolean; fullCapacityProfit: number;
}

function CostsTab({ tour, readOnly, onSaved }: { tour: Tour; readOnly: boolean; onSaved: (t: Tour) => void }) {
  const toast = useToast();
  const prof = useAsync(() => authApi<{ items: ProfitRow[] }>(`/admin/tours/${tour.id}/profitability`).then((r) => r.items), [tour]);
  const f = useForm({ items: (tour.costItems ?? []).map((c) => ({ ...c, description: c.description ?? '', amount: String(c.amount) })) });
  const items = f.values.items;
  const upd = (i: number, patch: Partial<(typeof items)[number]>) => f.set('items', items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = f.submit(async (v) => { const r = await authApi<{ tour: Tour }>(`/admin/tours/${tour.id}/costs`, { method: 'PUT', json: v }); onSaved(r.tour); toast('Costos guardados'); });
  const fixed = items.filter((c) => c.basis === 'PER_TRIP').reduce((a, c) => a + Number(c.amount || 0), 0);
  const variable = items.filter((c) => c.basis === 'PER_PERSON').reduce((a, c) => a + Number(c.amount || 0), 0);
  const unit = tour.priceAdult - variable;
  const breakEven = unit > 0 ? Math.ceil(fixed / unit) : null;
  const input = 'rounded-lg border border-ink/15 px-3 py-2 text-sm dark:border-white/15 dark:bg-neutral-900';
  const pct = (n: number | null) => (n == null ? '—' : `${(n * 100).toFixed(0)}%`);
  return (
    <div className="space-y-6">
      <Card title="Estructura de costos" actions={!readOnly && <Button size="sm" variant="ghost" onClick={() => f.set('items', [...items, { category: '', description: '', amount: '', basis: 'PER_TRIP' }])}><Plus className="size-4" />Agregar costo</Button>}>
        <FormError message={f.formError} />
        {tour.isDemo && <p className="mb-3 text-sm text-brand-700 dark:text-brand-300">Estos costos son valores de referencia iniciales. Reemplázalos por los reales.</p>}
        <ul className="space-y-2">
          {items.map((c, i) => (
            <li key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr_8rem_9rem_auto] sm:items-center">
              <input aria-label="Categoría" placeholder="Transporte" disabled={readOnly} value={c.category} onChange={(e) => upd(i, { category: e.target.value })} className={input} />
              <input aria-label="Descripción" placeholder="Detalle (opcional)" disabled={readOnly} value={c.description} onChange={(e) => upd(i, { description: e.target.value })} className={input} />
              <input aria-label="Monto" type="number" min={0} disabled={readOnly} value={c.amount} onChange={(e) => upd(i, { amount: e.target.value })} className={input} />
              <select aria-label="Base" disabled={readOnly} value={c.basis} onChange={(e) => upd(i, { basis: e.target.value as CostItem['basis'] })} className={input}><option value="PER_TRIP">Por salida</option><option value="PER_PERSON">Por persona</option></select>
              {!readOnly && <Button size="sm" variant="ghost" aria-label="Quitar costo" onClick={() => f.set('items', items.filter((_, j) => j !== i))}><Trash2 className="size-4 text-red-600" /></Button>}
            </li>
          ))}
        </ul>
        <dl className="mt-5 grid gap-3 rounded-xl bg-sand p-4 text-sm dark:bg-white/5 sm:grid-cols-4">
          <div><dt className="text-ink/55 dark:text-white/55">Costo fijo por salida</dt><dd className="font-bold tabular-nums">{formatMoney(fixed)}</dd></div>
          <div><dt className="text-ink/55 dark:text-white/55">Costo variable por persona</dt><dd className="font-bold tabular-nums">{formatMoney(variable)}</dd></div>
          <div><dt className="text-ink/55 dark:text-white/55">Margen por persona</dt><dd className="font-bold tabular-nums">{formatMoney(unit)}</dd></div>
          <div><dt className="text-ink/55 dark:text-white/55">Punto de equilibrio</dt><dd className="font-bold">{breakEven != null ? `${breakEven} personas` : 'El precio no cubre el costo variable'}</dd></div>
        </dl>
        {!readOnly && <div className="mt-4 flex justify-end"><Button loading={f.saving} onClick={() => save()}>Guardar costos</Button></div>}
      </Card>
      <Card title="Rentabilidad por salida">
        <p className="mb-3 text-xs text-ink/55 dark:text-white/55">Estimado = reservas activas − costos planificados. Real = dinero cobrado − gastos registrados para esa salida.</p>
        <DataTable<ProfitRow>
          rows={prof.data ?? undefined}
          loading={prof.loading}
          error={prof.error}
          empty="Sin salidas."
          columns={[
            { header: 'Salida', cell: (r) => formatDate(r.startDate, { day: 'numeric', month: 'short', year: 'numeric' }) },
            { header: 'Personas', cell: (r) => `${r.participants}/${r.capacity}`, className: 'tabular-nums' },
            { header: 'Equilibrio', cell: (r) => (r.breakEvenParticipants == null ? '—' : <span className={r.participants >= r.breakEvenParticipants ? 'text-jungle-600 dark:text-jungle-100' : 'text-red-600 dark:text-red-300'}>{r.breakEvenParticipants} pers.</span>) },
            { header: 'Ingreso esperado', cell: (r) => formatMoney(r.expectedRevenue), className: 'tabular-nums' },
            { header: 'Costo estimado', cell: (r) => formatMoney(r.estimatedTotalCost), className: 'tabular-nums' },
            { header: 'Beneficio est.', cell: (r) => <span className="font-semibold">{formatMoney(r.estimatedProfit)} <span className="text-xs font-normal text-ink/50 dark:text-white/50">{pct(r.estimatedMargin)}</span></span>, className: 'tabular-nums' },
            { header: 'Cobrado', cell: (r) => formatMoney(r.realRevenue), className: 'tabular-nums' },
            { header: 'Beneficio real', cell: (r) => <span className={r.realProfit >= 0 ? '' : 'text-red-600 dark:text-red-300'}>{formatMoney(r.realProfit)}</span>, className: 'tabular-nums' },
          ]}
        />
      </Card>
    </div>
  );
}
