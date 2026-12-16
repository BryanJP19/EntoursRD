import { Compass, Heart, ShieldCheck, Users, Leaf, Smile } from 'lucide-react';
import { Instagram } from '../components/ui/BrandIcons';
import { BRAND } from '@entours/shared/constants';
import { Seo } from '../components/layout/Seo';
import { PageHeader } from '../components/layout/PageHeader';
import { ButtonLink } from '../components/ui/Button';

const VALUES = [
  { icon: Heart, title: 'Cercanía', text: 'Tratamos a cada viajero como parte de la familia.' },
  { icon: ShieldCheck, title: 'Confianza', text: 'Empresa registrada, precios claros y reglas transparentes.' },
  { icon: Compass, title: 'Aventura', text: 'Buscamos rincones que valgan la pena el madrugón.' },
  { icon: Smile, title: 'Diversión', text: 'La animación es parte del viaje, no un extra.' },
  { icon: Leaf, title: 'Respeto por la naturaleza', text: 'Dejamos cada playa, río y montaña mejor de como la encontramos.' },
  { icon: Users, title: 'Comunidad', text: 'Viajar en grupo es la forma más bonita de conocer gente.' },
];

export function AboutPage() {
  return (
    <>
      <Seo title="Nosotros" description="EntoursRD es una empresa dominicana de turismo interno: tours todo incluido por toda la República Dominicana desde Santo Domingo." />
      <PageHeader eyebrow="Nosotros" title={<>Más que tours, <span className="text-brand-500">somos una vibra</span></>}>Turismo interno hecho por dominicanos, para que conozcas tu país con gente que lo ama.</PageHeader>

      <section className="container-page grid items-center gap-12 py-20 lg:grid-cols-2">
        <div className="reveal">
          <h2 className="text-3xl font-black sm:text-4xl">Nuestra historia</h2>
          <div className="mt-6 space-y-4 text-lg text-ink/70">
            <p>EntoursRD nació en Santo Domingo con una idea sencilla: que cualquier persona pueda salir a conocer su país sin preocuparse por nada. Tú llegas al punto de encuentro; nosotros ponemos el transporte, la comida y la vibra.</p>
            <p>Hoy organizamos tours a playas, montañas, ríos y campamentos en toda la República Dominicana, y más de 56 mil personas siguen nuestras aventuras en Instagram.</p>
          </div>
        </div>
        <div className="reveal relative">
          <img src="/images/brand/comunidad.webp" alt="Viajeros de EntoursRD en un río" className="aspect-[4/5] w-full max-w-md rounded-[2rem] object-cover shadow-2xl lg:ml-auto" />
          <img src="/images/brand/mascota.png" alt="" className="absolute -bottom-6 left-0 size-28 rounded-full ring-8 ring-white lg:left-10" />
        </div>
      </section>

      <section className="bg-sand py-20">
        <div className="container-page grid gap-6 md:grid-cols-3">
          {[
            { t: 'Misión', d: 'Crear experiencias de viaje seguras, divertidas y accesibles que conecten a las personas con la belleza de la República Dominicana.' },
            { t: 'Visión', d: 'Ser la comunidad de turismo interno más querida y confiable del país, y llevar esa forma de viajar a más destinos.' },
            { t: 'Filosofía', d: 'Todo incluido, sin letras pequeñas. Si algo no lo incluimos, te lo decimos antes de reservar.' },
          ].map((b) => (
            <div key={b.t} className="reveal rounded-[var(--radius-card)] bg-white p-8">
              <h3 className="text-2xl font-black text-brand-600">{b.t}</h3>
              <p className="mt-3 text-ink/70">{b.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="container-page py-20">
        <h2 className="reveal mb-10 text-3xl font-black sm:text-4xl">Nuestros valores</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {VALUES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="reveal flex gap-4 rounded-[var(--radius-card)] border border-ink/10 p-6">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="size-6" /></span>
              <div><h3 className="font-sans text-lg font-bold">{title}</h3><p className="mt-1 text-ink/60">{text}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-ink py-20 text-white">
        <div className="container-page grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-black sm:text-4xl">El equipo</h2>
            <p className="mt-4 text-lg text-white/65">Detrás de cada salida hay coordinadores, guías y conductores que se aseguran de que todo salga bien. EntoursRD está dirigida por sus fundadores:</p>
            <ul className="mt-6 space-y-2 text-lg">
              <li><a className="font-semibold text-brand-400 hover:underline" href="https://www.instagram.com/anyerfeliz/" target="_blank" rel="noreferrer">@anyerfeliz</a></li>
              <li><a className="font-semibold text-brand-400 hover:underline" href="https://www.instagram.com/juniormperezn/" target="_blank" rel="noreferrer">@juniormperezn</a></li>
            </ul>
          </div>
          <div className="rounded-[var(--radius-card)] bg-white/5 p-8 ring-1 ring-white/10">
            <ShieldCheck className="size-8 text-brand-400" />
            <p className="mt-4 text-xl font-bold">Empresa registrada (RNC) y certificada por @adavitrd.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink to="/tours">Ver excursiones</ButtonLink>
              <a href={BRAND.instagram} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-5 font-semibold hover:bg-white/20"><Instagram className="size-5" />Síguenos</a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
