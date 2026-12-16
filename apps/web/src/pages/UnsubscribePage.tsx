import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { MailX } from 'lucide-react';
import { BRAND } from '@entours/shared/constants';
import { api, ApiError } from '../lib/api';
import { whatsappLink } from '../lib/format';
import { Seo } from '../components/layout/Seo';
import { Button, ButtonLink } from '../components/ui/Button';

/**
 * Baja de promociones desde el enlace de una campaña.
 * Pide confirmar con un clic (los antivirus de correo abren los enlaces solos).
 */
export function UnsubscribePage() {
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const [state, setState] = useState<{ status: 'idle' | 'sending' | 'done' | 'error'; message?: string }>({ status: 'idle' });
  const confirm = async () => {
    setState({ status: 'sending' });
    try {
      const r = await api<{ message: string }>('/unsubscribe', { method: 'POST', json: { token } });
      setState({ status: 'done', message: r.message });
    } catch (e) {
      setState({ status: 'error', message: e instanceof ApiError ? e.message : 'No pudimos procesar la baja. Intenta de nuevo.' });
    }
  };
  return (
    <section className="container-page flex flex-col items-center py-24 text-center">
      <Seo title="Darse de baja de promociones" noindex />
      <span className="grid size-16 place-items-center rounded-full bg-brand-50 text-brand-600"><MailX className="size-8" /></span>
      <h1 className="mt-6 text-3xl font-black sm:text-4xl">Promociones de {BRAND.name}</h1>
      {state.status === 'done' ? (
        <>
          <p role="status" className="mt-4 max-w-md text-lg text-ink/70">{state.message}</p>
          <ButtonLink to="/" className="mt-8">Ir al inicio</ButtonLink>
        </>
      ) : !token ? (
        <p className="mt-4 max-w-md text-lg text-ink/70">Este enlace está incompleto. Escríbenos por WhatsApp y te damos de baja.</p>
      ) : (
        <>
          <p className="mt-4 max-w-md text-lg text-ink/70">¿Quieres dejar de recibir ofertas y novedades? Seguirás recibiendo los mensajes de tus reservas.</p>
          {state.status === 'error' && <p role="alert" className="mt-4 text-red-600">{state.message}</p>}
          <Button className="mt-8" loading={state.status === 'sending'} onClick={confirm}>Sí, darme de baja</Button>
        </>
      )}
      <a className="mt-6 text-sm text-ink/55 underline" href={whatsappLink(BRAND.whatsapp, 'Hola, quiero darme de baja de las promociones.')} target="_blank" rel="noreferrer">¿Problemas? Escríbenos por WhatsApp</a>
    </section>
  );
}
