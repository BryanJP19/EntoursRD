import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import type { Booking } from '../lib/types';
import { Seo } from '../components/layout/Seo';
import { PageHeader } from '../components/layout/PageHeader';
import { TextInput } from '../components/ui/Field';
import { Button } from '../components/ui/Button';
import { BookingSummary } from '../components/booking/BookingSummary';

export function LookupForm({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [email, setEmail] = useState('');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ booking: Booking }>('/bookings/lookup', { method: 'POST', json: { code, email } });
      setBooking(r.booking);
    } catch (err) {
      setBooking(null);
      setError(err instanceof ApiError ? (err.fields?.code?.[0] ?? err.fields?.email?.[0] ?? err.message) : 'No se pudo consultar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={submit} className="grid gap-4 rounded-[var(--radius-card)] border border-ink/10 bg-white p-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <TextInput label="Código" placeholder="ENT-XXXXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required />
        <TextInput label="Correo de la reserva" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Button type="submit" loading={loading} className="h-[50px]">Consultar</Button>
        {error && <p className="text-sm font-semibold text-red-600 sm:col-span-3" role="alert">{error}</p>}
      </form>
      {booking && <BookingSummary booking={booking} />}
    </div>
  );
}

export function LookupPage() {
  return (
    <>
      <Seo title="Consultar mi reserva" />
      <PageHeader eyebrow="Mi reserva" title="Consulta tu reserva">Escribe el código que recibiste y el correo con el que reservaste.</PageHeader>
      <div className="container-page max-w-3xl py-12"><LookupForm /></div>
    </>
  );
}
