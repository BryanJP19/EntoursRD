import { useLocation, useParams } from 'react-router';
import { PartyPopper } from 'lucide-react';
import type { Booking } from '../lib/types';
import { Seo } from '../components/layout/Seo';
import { Stepper } from '../components/booking/Stepper';
import { BookingSummary } from '../components/booking/BookingSummary';
import { LookupForm } from './LookupPage';
import { ButtonLink } from '../components/ui/Button';

export function ConfirmationPage() {
  const { code = '' } = useParams();
  const booking = (useLocation().state as { booking?: Booking } | null)?.booking;
  return (
    <>
      <Seo title={`Reserva ${code}`} />
      <div className="border-b border-ink/5 bg-sand/60"><div className="container-page py-6"><Stepper current={7} /></div></div>
      <div className="container-page max-w-3xl py-12">
        {booking ? (
          <>
            <div className="animate-rise mb-10 text-center">
              <span className="mx-auto grid size-20 place-items-center rounded-full bg-jungle-50 text-jungle-500"><PartyPopper className="size-10" /></span>
              <h1 className="mt-6 text-4xl font-black sm:text-5xl">¡Reserva recibida, {booking.customer.firstName}!</h1>
              <p className="mt-3 text-lg text-ink/60">Guarda tu código. Con él y tu correo puedes consultar tu reserva cuando quieras.</p>
            </div>
            <BookingSummary booking={booking} />
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <ButtonLink to="/tours" variant="outline">Ver más excursiones</ButtonLink>
              <ButtonLink to="/">Volver al inicio</ButtonLink>
            </div>
          </>
        ) : (
          <>
            <h1 className="mb-6 text-3xl font-black">Consulta tu reserva {code}</h1>
            <LookupForm initialCode={code} />
          </>
        )}
      </div>
    </>
  );
}
