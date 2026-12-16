import { Outlet, ScrollRestoration } from 'react-router';
import { MessageCircle } from 'lucide-react';
import { BRAND } from '@entours/shared/constants';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { whatsappLink } from '../../lib/format';
import { useReveal } from '../../hooks/useReveal';

export function Layout() {
  useReveal();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
        Saltar al contenido
      </a>
      <Navbar />
      <main id="contenido" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <a
        href={whatsappLink(BRAND.whatsapp, 'Hola EntoursRD, quiero información sobre sus tours.')}
        target="_blank"
        rel="noreferrer"
        aria-label="Escríbenos por WhatsApp"
        className="fixed bottom-5 right-5 z-40 grid size-14 place-items-center rounded-full bg-jungle-500 text-white shadow-[0_12px_30px_-10px_rgb(35_131_75/0.8)] transition hover:-translate-y-1 hover:bg-jungle-600"
      >
        <MessageCircle className="size-7" />
      </a>
      <ScrollRestoration />
    </div>
  );
}
