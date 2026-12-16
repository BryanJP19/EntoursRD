export { formatMoney } from '@entours/shared/money';

/** Las fechas de salida se guardan como fecha (sin hora) en UTC; se muestran sin desfase de zona horaria. */
export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('es-DO', { ...opts, timeZone: 'UTC' }).format(new Date(iso));
}

export const formatLongDate = (iso: string) => {
  const s = formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const whatsappLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
