import { Link } from 'react-router';
import { MessageCircle, MapPin, ShieldCheck } from 'lucide-react';
import { Instagram, Facebook } from '../ui/BrandIcons';
import { BRAND, TOUR_CATEGORIES } from '@entours/shared/constants';
import { whatsappLink } from '../../lib/format';

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-ink text-white">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-brand-500/15 blur-3xl" />
      <div className="container-page relative grid gap-12 py-16 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <div className="flex items-center gap-3">
            <img src="/images/brand/mascota.png" alt="" className="size-12 rounded-full" />
            <span className="font-display text-2xl font-black uppercase text-brand-500">
              Entours<span className="text-white">RD</span>
            </span>
          </div>
          <p className="mt-5 max-w-xs text-white/65">{BRAND.slogan}. {BRAND.tagline}.</p>
          <p className="mt-5 inline-flex items-center gap-2 text-sm text-white/60">
            <ShieldCheck className="size-4 text-brand-400" /> Empresa registrada (RNC)
          </p>
          <div className="mt-6 flex gap-2">
            {[
              { href: BRAND.instagram, label: 'Instagram', icon: Instagram },
              { href: BRAND.facebook, label: 'Facebook', icon: Facebook },
              { href: whatsappLink(BRAND.whatsapp, 'Hola EntoursRD'), label: 'WhatsApp', icon: MessageCircle },
            ].map(({ href, label, icon: Icon }) => (
              <a key={label} href={href} target="_blank" rel="noreferrer" aria-label={label} className="grid size-11 place-items-center rounded-full bg-white/10 transition hover:-translate-y-0.5 hover:bg-brand-500">
                <Icon className="size-5" />
              </a>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-widest text-white/50">Explora</h3>
          <ul className="space-y-2.5 text-white/80">
            {[['/tours', 'Todas las excursiones'], ['/destinos', 'Destinos'], ['/galeria', 'Galería'], ['/nosotros', 'Nosotros'], ['/mi-reserva', 'Consultar mi reserva']].map(([to, label]) => (
              <li key={to}><Link to={to} className="transition hover:text-brand-400">{label}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-widest text-white/50">Experiencias</h3>
          <ul className="space-y-2.5 text-white/80">
            {(['BEACH', 'MOUNTAIN', 'RIVER', 'CAMPING', 'ADVENTURE'] as const).map((k) => (
              <li key={k}><Link to={`/tours?category=${k}`} className="transition hover:text-brand-400">{TOUR_CATEGORIES[k]}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-bold uppercase tracking-widest text-white/50">Contacto</h3>
          <ul className="space-y-3 text-white/80">
            <li>
              <a href={whatsappLink(BRAND.whatsapp, 'Hola EntoursRD')} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 transition hover:text-brand-400">
                <MessageCircle className="size-4" /> {BRAND.phoneDisplay}
              </a>
            </li>
            <li className="flex items-start gap-2"><MapPin className="mt-1 size-4 shrink-0" /> Salidas: {BRAND.meetingPoint}</li>
            <li><a href={BRAND.instagram} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 transition hover:text-brand-400"><Instagram className="size-4" /> {BRAND.instagramHandle}</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-6 text-sm text-white/45 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} EntoursRD. Todos los derechos reservados.</p>
          <p>Turismo interno · República Dominicana</p>
        </div>
      </div>
    </footer>
  );
}
