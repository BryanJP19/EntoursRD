import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ButtonLink } from '../components/ui/Button';

/** Pantalla amable si algo falla al cargar una página (p. ej. tras una actualización del sitio). */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error) ? error.statusText : 'Algo salió mal al cargar esta página.';
  return (
    <section className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <img src="/images/brand/mascota.png" alt="" className="size-28 rounded-full" />
      <h1 className="mt-6 font-display text-4xl font-black">Ups, un desvío inesperado</h1>
      <p className="mt-3 max-w-md text-ink/60">{message} Recarga la página o vuelve al inicio.</p>
      <div className="mt-8 flex gap-3">
        <button onClick={() => window.location.reload()} className="h-11 rounded-full border-2 border-ink/15 px-5 font-semibold">Recargar</button>
        <ButtonLink to="/">Ir al inicio</ButtonLink>
      </div>
    </section>
  );
}
