import { Seo } from '../components/layout/Seo';
import { ButtonLink } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <section className="container-page flex flex-col items-center py-24 text-center">
      <Seo title="Página no encontrada" />
      <img src="/images/brand/mascota.png" alt="" className="size-32 rounded-full" />
      <h1 className="mt-8 text-5xl font-black">¡Nos perdimos en el camino!</h1>
      <p className="mt-4 max-w-md text-lg text-ink/60">La página que buscas no existe o cambió de lugar. Mejor volvamos a la ruta.</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/">Ir al inicio</ButtonLink>
        <ButtonLink to="/tours" variant="outline">Ver excursiones</ButtonLink>
      </div>
    </section>
  );
}
