import { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, PlayCircle } from 'lucide-react';
import { Instagram } from '../components/ui/BrandIcons';
import { BRAND } from '@entours/shared/constants';
import { Seo } from '../components/layout/Seo';
import { PageHeader } from '../components/layout/PageHeader';

const PHOTOS = [
  { src: '/images/brand/comunidad.webp', alt: 'Viajeros de EntoursRD en un río' },
  { src: '/images/tours/punta-rucia-cayo-arena.webp', alt: 'Cayo Arena, Punta Rucia' },
  { src: '/images/tours/jarabacoa.webp', alt: 'Montañas de Jarabacoa' },
  { src: '/images/tours/fiesta-playa.webp', alt: 'Fiesta en la playa' },
  { src: '/images/tours/isla-saona.webp', alt: 'Isla Saona' },
  { src: '/images/tours/punta-cana-buggies.webp', alt: 'Buggies en Punta Cana' },
  { src: '/images/tours/samana-cayo-levantado.webp', alt: 'Cayo Levantado, Samaná' },
  { src: '/images/tours/samana-los-haitises.webp', alt: 'Parque Nacional Los Haitises' },
  { src: '/images/tours/punta-cana-macao.webp', alt: 'Playa Macao' },
  { src: '/images/tours/grupales.webp', alt: 'Viaje en grupo' },
  { src: '/images/tours/corporativo.webp', alt: 'Evento corporativo' },
  // Fotos de los flyers de enero publicados en @entoursrd.
  ...([
    ['barahona-1', 'Mirador Playa San Rafael, Barahona'], ['barahona-2', 'Los Pocitos, Barahona'], ['samana-3', 'Playa Rincón, Samaná'],
    ['samana-4', 'Caño Frío, Samaná'], ['punta-rucia-2', 'Cayo Arena'], ['punta-rucia-4', 'Manglares de Punta Rucia'],
    ['punta-cana-4', 'Cueva taína, Punta Cana'], ['isla-saona-1', 'Catamarán a Isla Saona'], ['constanza-1', 'Salto de Aguas Blancas, Constanza'],
    ['constanza-3', 'Valle Nuevo (La Pirámide)'], ['ecoaldea-3', 'Fogata en la Ecoaldea'], ['playa-ermitano-4', 'Playa Ermitaño'],
  ] as const).map(([f, alt]) => ({ src: `/images/tours/flyers/${f}.webp`, alt })),
];

export function GalleryPage() {
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => ((i ?? 0) + 1) % PHOTOS.length);
      if (e.key === 'ArrowLeft') setOpen((i) => ((i ?? 0) - 1 + PHOTOS.length) % PHOTOS.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <Seo title="Galería" description="Fotos y videos de las aventuras de EntoursRD por República Dominicana." />
      <PageHeader eyebrow="Galería" title="Momentos que se quedan">Una muestra de lo que se vive en cada salida. Los videos y las fotos más recientes están en nuestro Instagram.</PageHeader>
      <section className="container-page py-12">
        <div className="columns-2 gap-3 md:columns-3 lg:columns-4 [&>*]:mb-3">
          {PHOTOS.map((p, i) => (
            <button key={p.src} onClick={() => setOpen(i)} className="reveal group block w-full overflow-hidden rounded-2xl" aria-label={`Ampliar: ${p.alt}`}>
              <img src={p.src} alt={p.alt} loading="lazy" className="w-full transition duration-500 group-hover:scale-105" />
            </button>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center gap-4 rounded-[var(--radius-card)] bg-gradient-to-br from-brand-500 to-brand-700 p-10 text-center text-white">
          <PlayCircle className="size-10" />
          <h2 className="text-3xl font-black">Mira los reels de cada aventura</h2>
          <p className="max-w-md text-white/85">Publicamos videos de cada salida en {BRAND.instagramHandle}.</p>
          <a href={BRAND.instagram} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-bold text-ink transition hover:-translate-y-0.5"><Instagram className="size-5" />Abrir Instagram</a>
        </div>
      </section>
      {open !== null && (
        <div className="animate-fade fixed inset-0 z-[70] flex items-center justify-center bg-ink/95 p-4" role="dialog" aria-modal="true" aria-label={PHOTOS[open].alt} onClick={() => setOpen(null)}>
          <img src={PHOTOS[open].src} alt={PHOTOS[open].alt} className="max-h-[85dvh] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
          <button className="absolute right-4 top-4 grid size-12 place-items-center rounded-full bg-white/10 text-white" aria-label="Cerrar" onClick={() => setOpen(null)}><X /></button>
          <button className="absolute left-4 grid size-12 place-items-center rounded-full bg-white/10 text-white" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); setOpen((open - 1 + PHOTOS.length) % PHOTOS.length); }}><ChevronLeft /></button>
          <button className="absolute right-4 grid size-12 place-items-center rounded-full bg-white/10 text-white" aria-label="Siguiente" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % PHOTOS.length); }}><ChevronRight /></button>
        </div>
      )}
    </>
  );
}
