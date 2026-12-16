import { useState } from 'react';
import { Plus } from 'lucide-react';
import { BRAND } from '@entours/shared/constants';

export const FAQS = [
  { q: '¿Desde dónde salen las excursiones?', a: `Todas las salidas son desde ${BRAND.meetingPoint}. La hora exacta aparece en cada excursión y en tu confirmación.` },
  { q: '¿Qué incluye un viaje todo incluido?', a: 'Normalmente: transporte ida y vuelta, café y chocolate por la mañana, desayuno fuerte, almuerzo, snacks y la animación del equipo. Algunos tours suman extras (por ejemplo, open bar en Saona o tienda y cena en camping). Cada ficha detalla qué incluye y qué no.' },
  { q: '¿Cómo reservo y cómo pago?', a: 'Elige tu excursión, fecha y cantidad de personas y completa la reserva en línea. Recibes un código único (por ejemplo ENT-7KQ2MX). Puedes pagar por transferencia bancaria o en efectivo, completo o con un abono para separar tu cupo.' },
  { q: '¿Puedo pagar con tarjeta en la web?', a: 'Todavía no. Estamos preparando la conexión con Azul y CardNET. Mientras tanto, aceptamos transferencia y efectivo.' },
  { q: '¿Qué pasa si necesito cancelar o cambiar la fecha?', a: 'Depende de cuántos días falten para el viaje. La política completa está en cada excursión. Escríbenos por WhatsApp con tu código y te ayudamos a reprogramar.' },
  { q: '¿Organizan viajes para grupos o empresas?', a: 'Sí. Tenemos tarifas grupales, tours privados y paquetes para empresas. Elige "Grupal", "Privada" o "Empresa" al reservar, o escríbenos para una cotización.' },
  { q: '¿EntoursRD es una empresa formal?', a: 'Sí. Somos una empresa registrada (RNC) y certificada por @adavitrd.' },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-ink/10 rounded-[var(--radius-card)] border border-ink/10 bg-white">
      {FAQS.map((f, i) => {
        const isOpen = open === i;
        return (
          <div key={f.q}>
            <h3>
              <button
                className="flex w-full items-center justify-between gap-6 px-6 py-5 text-left font-sans text-lg font-bold transition hover:text-brand-600"
                aria-expanded={isOpen}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
              >
                {f.q}
                <Plus className={`size-5 shrink-0 text-brand-500 transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`} />
              </button>
            </h3>
            <div id={`faq-${i}`} role="region" className={`grid transition-all duration-300 ease-out ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
              <p className="overflow-hidden px-6 text-ink/65"><span className="block pb-6">{f.a}</span></p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
