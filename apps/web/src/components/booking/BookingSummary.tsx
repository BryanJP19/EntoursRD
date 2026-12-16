import { CalendarDays, MapPin, Users, Copy, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { BOOKING_STATUS, BOOKING_TYPES, BRAND, PAYMENT_METHODS } from '@entours/shared/constants';
import type { Booking } from '../../lib/types';
import { formatLongDate, formatMoney, whatsappLink } from '../../lib/format';
import { Badge } from '../ui/misc';

const STATUS_TONE = { PENDING: 'brand', CONFIRMED: 'green', PARTIALLY_PAID: 'brand', PAID: 'green', CANCELLED: 'red', COMPLETED: 'dark' } as const;

export function BookingSummary({ booking }: { booking: Booking }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(booking.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const waText = `Hola EntoursRD, hice la reserva ${booking.code} (${booking.tour.name}). Quiero coordinar el pago de ${formatMoney(booking.balance)} por ${PAYMENT_METHODS[booking.paymentMethod].label.toLowerCase()}.`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] bg-ink p-6 text-white">
        <div>
          <p className="text-sm text-white/60">Código de reserva</p>
          <p className="font-display text-4xl font-black tracking-wider text-brand-400">{booking.code}</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={STATUS_TONE[booking.status]}>{BOOKING_STATUS[booking.status]}</Badge>
          <button onClick={copy} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20"><Copy className="size-4" />{copied ? '¡Copiado!' : 'Copiar'}</button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Info icon={CalendarDays} label="Fecha" value={formatLongDate(booking.tourDate.startDate)} />
        <Info icon={MapPin} label="Salida" value={`${booking.tour.meetingPoint}${booking.tourDate.departureTime ? ` · ${booking.tourDate.departureTime}` : ''}`} />
        <Info icon={Users} label={BOOKING_TYPES[booking.type]} value={`${booking.adults} adulto(s)${booking.children ? `, ${booking.children} niño(s)` : ''}`} />
      </div>
      <div className="rounded-[var(--radius-card)] border border-ink/10 p-6">
        <h3 className="font-sans text-lg font-bold">{booking.tour.name}</h3>
        <ul className="mt-2 text-sm text-ink/65">{booking.participants.map((p) => <li key={p.id}>· {p.fullName}</li>)}</ul>
        <dl className="mt-5 space-y-2 border-t border-ink/10 pt-4 text-sm">
          {booking.addons.map((a) => <Row key={a.name} label={`${a.name} × ${a.quantity}`} value={formatMoney(a.total)} />)}
          {booking.discount > 0 && <Row label={`Descuento${booking.coupon ? ` (${booking.coupon})` : ''}`} value={`−${formatMoney(booking.discount)}`} />}
          <Row label="Total" value={formatMoney(booking.total)} strong />
          <Row label="Pagado" value={formatMoney(booking.amountPaid)} />
          <Row label="Pendiente" value={formatMoney(booking.balance)} strong />
        </dl>
      </div>
      {booking.status !== 'CANCELLED' && booking.balance > 0 && (
        <div className="rounded-[var(--radius-card)] bg-brand-50 p-6">
          <h3 className="font-sans text-lg font-bold">Próximo paso: coordinar tu pago</h3>
          <p className="mt-2 text-ink/70">
            Elegiste <strong>{PAYMENT_METHODS[booking.paymentMethod].label.toLowerCase()}</strong>
            {booking.paymentPlan === 'DEPOSIT' ? ' con abono' : ''}. Escríbenos por WhatsApp con tu código y te enviamos los datos para pagar. Tu reserva queda confirmada cuando registremos el pago.
          </p>
          <a href={whatsappLink(BRAND.whatsapp, waText)} target="_blank" rel="noreferrer" className="mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-jungle-500 px-6 font-bold text-white transition hover:bg-jungle-600"><MessageCircle className="size-5" />Coordinar pago por WhatsApp</a>
        </div>
      )}
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-sand p-4">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/50"><Icon className="size-4 text-brand-500" />{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'font-bold text-ink' : 'text-ink/65'}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
