/**
 * Seed de EntoursRD.
 * - Siempre: roles, permisos, categorías de gastos, plantillas de mensajes y el usuario administrador inicial.
 * - Si SEED_DEMO_DATA=true: destinos y tours de enero tomados de las publicaciones reales de @entoursrd
 *   (precios e inclusiones reales), con FECHAS DE EJEMPLO. Todo queda marcado `isDemo = true`.
 *   No se crean opiniones ni clientes ficticios.
 */
import { PrismaClient, type Prisma, type TourCategory } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PERMISSIONS, ROLE_KEYS, ROLE_LABELS, ROLE_PERMISSIONS } from '@entours/shared';

const prisma = new PrismaClient();

const EXPENSE_CATEGORIES: [string, string][] = [
  ['TRANSPORT', 'Transporte'],
  ['FUEL', 'Combustible'],
  ['FOOD', 'Alimentación'],
  ['LODGING', 'Hospedaje'],
  ['ADVERTISING', 'Publicidad'],
  ['STAFF', 'Personal'],
  ['RENT', 'Alquileres'],
  ['MATERIALS', 'Materiales'],
  ['COMMISSIONS', 'Comisiones'],
  ['TICKETS', 'Entradas y permisos'],
  ['OTHER', 'Otros gastos'],
];

const TEMPLATES: Prisma.MessageTemplateCreateInput[] = [
  { key: 'booking_received', channel: 'EMAIL', subject: 'Recibimos tu reserva {{code}}', body: 'Hola {{name}}, recibimos tu reserva {{code}} para {{tour}}. Total: {{total}}. Te contactaremos para confirmar el pago.' },
  { key: 'booking_confirmed', channel: 'WHATSAPP', body: '¡Hola {{name}}! Tu reserva {{code}} para {{tour}} está confirmada. Salida: {{meetingPoint}} a las {{time}}.' },
  { key: 'payment_reminder', channel: 'WHATSAPP', body: 'Hola {{name}}, te recordamos que tu reserva {{code}} tiene un balance pendiente de {{balance}}.' },
  { key: 'trip_reminder', channel: 'WHATSAPP', body: '¡Mañana es la aventura, {{name}}! Recuerda: {{meetingPoint}} a las {{time}}.' },
  { key: 'review_request', channel: 'EMAIL', subject: '¿Cómo te fue en {{tour}}?', body: 'Hola {{name}}, gracias por viajar con EntoursRD. ¿Nos cuentas tu experiencia? {{link}}' },
  { key: 'waitlist_available', channel: 'WHATSAPP', body: '¡Hola {{name}}! Se liberaron cupos para {{tour}} el {{date}}. Si todavía te interesa, reserva aquí: {{link}}' },
  { key: 'password_reset', channel: 'EMAIL', subject: 'Restablece tu contraseña', body: 'Hola {{name}}, usa este enlace para crear una nueva contraseña (vence en 1 hora): {{link}}' },
];

async function seedSecurity() {
  for (const key of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key }, update: {}, create: { key } });
  }
  const perms = await prisma.permission.findMany();
  for (const key of ROLE_KEYS) {
    const role = await prisma.role.upsert({ where: { key }, update: { name: ROLE_LABELS[key] }, create: { key, name: ROLE_LABELS[key] } });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const wanted = perms.filter((p) => (ROLE_PERMISSIONS[key] as readonly string[]).includes(p.key));
    if (wanted.length) await prisma.rolePermission.createMany({ data: wanted.map((p) => ({ roleId: role.id, permissionId: p.id })) });
  }
  for (const [key, name] of EXPENSE_CATEGORIES) {
    await prisma.expenseCategory.upsert({ where: { key }, update: { name }, create: { key, name } });
  }
  for (const t of TEMPLATES) {
    await prisma.messageTemplate.upsert({ where: { key: t.key }, update: {}, create: t });
  }

  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (email && password) {
    if (process.env.NODE_ENV === 'production' && (password === 'CambiaEsta2027' || password.length < 12)) {
      throw new Error('SEED_ADMIN_PASSWORD es la de ejemplo o tiene menos de 12 caracteres. Usa una contraseña real en producción.');
    }
    const admin = await prisma.role.findUniqueOrThrow({ where: { key: 'ADMIN' } });
    const exists = await prisma.user.findUnique({ where: { email } });
    if (!exists) {
      await prisma.user.create({
        data: { email, passwordHash: await bcrypt.hash(password, 12), firstName: 'Administrador', lastName: 'EntoursRD', roleId: admin.id },
      });
      console.log(`Usuario administrador creado: ${email} (cambia la contraseña al entrar)`);
    }
  }
}

const COMMON_INCLUDES = [
  'Transporte ida y vuelta',
  'Café y chocolate por la mañana',
  'Desayuno fuerte',
  'Almuerzo',
  'Snacks',
  'Animación del equipo EntoursRD',
];
const COMMON_EXCLUDES = ['Bebidas alcohólicas (salvo que se indique)', 'Gastos personales', 'Propinas'];
const COMMON_BRING = ['Traje de baño y toalla', 'Protector solar', 'Ropa cómoda y cambio de ropa', 'Gorra o sombrero', 'Cédula o pasaporte'];
const COMMON_RECS = ['Llega 15 minutos antes de la hora de salida', 'Usa calzado que se pueda mojar', 'Hidrátate bien el día anterior'];
const CANCELLATION =
  'Cancelaciones con 7 días o más de anticipación: reembolso del 100% del monto pagado o cambio de fecha sin costo. Entre 6 y 3 días: se puede reprogramar a otra salida del mismo tour sujeto a disponibilidad. Con menos de 72 horas o no presentarse: no hay reembolso. Si EntoursRD cancela por clima o seguridad, se reprograma o se devuelve el 100%.';

interface DemoTour {
  slug: string;
  name: string;
  destination: { slug: string; name: string; province: string; region: string; lat: number; lng: number };
  category: TourCategory;
  price: number;
  durationDays?: number;
  durationLabel?: string;
  highlights: string[];
  extraIncludes?: string[];
  summary: string;
  image?: string;
  featured?: boolean;
  dates: string[];
}

// Precios, fechas, paradas, inclusiones y fotos: flyers de enero 2027 en Instagram @entoursrd.
// Capacidad, tarifas grupales/privadas, depósito, costos y política de cancelación: SUPUESTOS (isDemo) hasta que EntoursRD los confirme.
const TOURS: DemoTour[] = [
  {
    slug: 'barahona', name: 'Barahona: playas y ríos del sur',
    destination: { slug: 'barahona', name: 'Barahona', province: 'Barahona', region: 'Sur', lat: 18.2085, lng: -71.1008 },
    category: 'BEACH', price: 2500, highlights: ['Mirador Playa San Rafael', 'Los Pocitos', 'Los Patos', 'Balneario San Rafael'],
    summary: 'Miradores, ríos de agua fría que llegan al mar y el azul intenso del Caribe del sur.', image: 'barahona', featured: true, dates: ['2027-01-10', '2027-01-31'],
  },
  {
    slug: 'samana', name: 'Samaná: Rincón y Caño Frío',
    destination: { slug: 'samana', name: 'Samaná', province: 'Samaná', region: 'Nordeste', lat: 19.2056, lng: -69.3369 },
    category: 'BEACH', price: 2500, highlights: ['Casita de Colores', 'Puente de los Cayos', 'Playa Rincón', 'Caño Frío'],
    summary: 'Una de las playas más bonitas del país y el río Caño Frío desembocando en ella.', image: 'samana', featured: true, dates: ['2027-01-10', '2027-01-31'],
  },
  {
    slug: 'punta-cana-macao', name: 'Punta Cana: Macao en buggy',
    destination: { slug: 'punta-cana', name: 'Punta Cana', province: 'La Altagracia', region: 'Este', lat: 18.6807, lng: -68.4111 },
    category: 'ADVENTURE', price: 3600, highlights: ['Playa Macao', 'Recorrido en buggy', 'Casita típica', 'Cueva taína'],
    summary: 'Adrenalina en buggy por caminos de tierra, cultura taína y cierre en Playa Macao.', image: 'punta-cana', featured: true, dates: ['2027-01-17'],
  },
  {
    slug: 'constanza', name: 'Constanza y Valle Nuevo',
    destination: { slug: 'constanza', name: 'Constanza', province: 'La Vega', region: 'Cordillera Central', lat: 18.9093, lng: -70.7458 },
    category: 'MOUNTAIN', price: 3000, highlights: ['Salto de Aguas Blancas', 'La casita abandonada', 'Valle Nuevo (La Pirámide)'],
    summary: 'El frío de la montaña, el salto más alto del Caribe y paisajes de pinos en Valle Nuevo.', image: 'constanza', dates: ['2027-01-17'],
  },
  {
    slug: 'punta-rucia-cayo-arena', name: 'Punta Rucia y Cayo Arena',
    destination: { slug: 'punta-rucia', name: 'Punta Rucia', province: 'Puerto Plata', region: 'Norte', lat: 19.8706, lng: -71.2154 },
    category: 'BEACH', price: 3500, highlights: ['Punta Rucia', 'Cayo Arena', 'Piscina natural', 'Manglares'],
    summary: 'Un cayo de arena blanca en medio del mar, snorkel en piscina natural y manglares.', image: 'punta-rucia', featured: true, dates: ['2027-01-24'],
  },
  {
    slug: 'isla-saona', name: 'Isla Saona en catamarán',
    destination: { slug: 'isla-saona', name: 'Isla Saona', province: 'La Altagracia', region: 'Este', lat: 18.1561, lng: -68.6966 },
    category: 'BEACH', price: 3500, highlights: ['Catamarán', 'Piscina natural', 'Isla Saona'], extraIncludes: ['Open bar'],
    summary: 'Catamarán, música, open bar y la famosa piscina natural de la Saona.', image: 'isla-saona', featured: true, dates: ['2027-01-24'],
  },
  {
    slug: 'camping-ecoaldea', name: 'Camping Ecoaldea (2 días)',
    destination: { slug: 'jarabacoa', name: 'Jarabacoa', province: 'La Vega', region: 'Cordillera Central', lat: 19.1167, lng: -70.6333 },
    category: 'CAMPING', price: 4900, durationDays: 2, durationLabel: '2 días / 1 noche',
    highlights: ['Cascada', 'Ecoaldea', 'Fogata', 'Juegos y dinámicas'],
    extraIncludes: ['Tienda de acampar', 'Cena la primera noche', 'Desayuno y almuerzo ambos días'],
    summary: 'Dos días de naturaleza: cascada, fogata bajo las estrellas y dinámicas para conectar.', image: 'ecoaldea', dates: ['2027-01-30'],
  },
  {
    slug: 'playa-ermitano', name: 'Playa Ermitaño',
    destination: { slug: 'samana', name: 'Samaná', province: 'Samaná', region: 'Nordeste', lat: 19.2056, lng: -69.3369 },
    category: 'BEACH', price: 3500, highlights: ['Casita de Colores', 'Puente de los Cayos', 'Playa El Valle', 'Playa Ermitaño'],
    summary: 'Una playa escondida y poco visitada para desconectarte del mundo.', image: 'playa-ermitano', dates: ['2027-01-31'],
  },
];

const itineraryFor = (t: DemoTour) =>
  t.durationDays && t.durationDays > 1
    ? [
        { time: 'Día 1 · 6:00 AM', title: 'Salida desde Santo Domingo', description: 'Encuentro en Plaza Sambil (puerta Kennedy). Café y chocolate.' },
        { time: 'Día 1 · Mediodía', title: 'Llegada, almuerzo y cascada', description: 'Instalación del campamento y caminata a la cascada.' },
        { time: 'Día 1 · Noche', title: 'Cena y fogata', description: 'Dinámicas de grupo alrededor de la fogata.' },
        { time: 'Día 2 · Mañana', title: 'Desayuno y actividades', description: 'Desayuno y última actividad en la naturaleza.' },
        { time: 'Día 2 · Tarde', title: 'Regreso', description: 'Retorno a Santo Domingo.' },
      ]
    : [
        { time: '5:00 AM', title: 'Salida desde Santo Domingo', description: 'Encuentro en Plaza Sambil (puerta Kennedy). Café y chocolate a bordo.' },
        { time: 'Mañana', title: 'Desayuno fuerte', description: 'Parada para desayunar antes de llegar al destino.' },
        { time: 'Día', title: t.highlights.slice(0, 3).join(' · '), description: `Recorrido por ${t.highlights.join(', ')}.` },
        { time: 'Tarde', title: 'Almuerzo y tiempo libre', description: 'Almuerzo incluido y tiempo para disfrutar.' },
        { time: 'Noche', title: 'Regreso', description: 'Retorno a Santo Domingo.' },
      ];

async function seedDemo() {
  for (const t of TOURS) {
    const d = t.destination;
    const destination = await prisma.destination.upsert({
      where: { slug: d.slug },
      update: {},
      create: { slug: d.slug, name: d.name, province: d.province, region: d.region, latitude: d.lat, longitude: d.lng, isDemo: true },
    });
    const data = {
      name: t.name,
      summary: t.summary,
      description: `${t.summary} Viaje todo incluido saliendo desde Santo Domingo con el equipo de EntoursRD: ${t.highlights.join(', ')}. Más que tours, somos una vibra.`,
      destinationId: destination.id,
      category: t.category,
      status: 'PUBLISHED' as const,
      isFeatured: Boolean(t.featured),
      durationDays: t.durationDays ?? 1,
      durationLabel: t.durationLabel ?? '1 día (full day)',
      priceAdult: t.price,
      priceChild: null,
      priceGroup: t.price - 200,
      groupMinSize: 10,
      pricePrivate: t.price * 20,
      depositPerPerson: 1000,
      defaultCapacity: 30,
      meetingPoint: 'Plaza Sambil, puerta Kennedy, Santo Domingo',
      departureTime: t.durationDays && t.durationDays > 1 ? '6:00 AM' : '5:00 AM',
      latitude: d.lat,
      longitude: d.lng,
      highlights: t.highlights,
      includes: [...COMMON_INCLUDES, ...(t.extraIncludes ?? [])],
      excludes: COMMON_EXCLUDES,
      recommendations: COMMON_RECS,
      whatToBring: t.category === 'CAMPING' ? ['Saco de dormir o manta', 'Abrigo para la noche', 'Linterna', ...COMMON_BRING] : COMMON_BRING,
      cancellationPolicy: CANCELLATION,
      itinerary: itineraryFor(t),
      seoTitle: `Excursión a ${d.name} todo incluido desde Santo Domingo | EntoursRD`,
      seoDescription: `${t.summary} Desde RD$${t.price.toLocaleString('es-DO')} con transporte, comidas y animación.`,
      isDemo: true,
    };
    const tour = await prisma.tour.upsert({ where: { slug: t.slug }, update: data, create: { slug: t.slug, ...data } });

    await prisma.tourImage.deleteMany({ where: { tourId: tour.id } });
    if (t.image) {
      // Portada: collage de las fotos del flyer. Luego cada parada con su nombre como texto alternativo.
      await prisma.tourImage.createMany({
        data: [
          { tourId: tour.id, url: `/images/tours/flyers/${t.image}.webp`, alt: `${t.name}: ${t.highlights.join(', ')}`, sortOrder: 0 },
          ...t.highlights.map((h, i) => ({ tourId: tour.id, url: `/images/tours/flyers/${t.image}-${i + 1}.webp`, alt: h, sortOrder: i + 1 })),
        ],
      });
    }

    for (const iso of t.dates) {
      const start = new Date(`${iso}T00:00:00Z`);
      const end = new Date(start.getTime() + ((t.durationDays ?? 1) - 1) * 86_400_000);
      await prisma.tourDate.upsert({
        where: { tourId_startDate: { tourId: tour.id, startDate: start } },
        update: {},
        create: { tourId: tour.id, startDate: start, endDate: end, capacity: 30, notes: 'Fecha publicada en Instagram; capacidad 30 es un supuesto por confirmar' },
      });
    }

    if (!(await prisma.addon.count({ where: { tourId: tour.id } }))) {
      await prisma.addon.createMany({
        data: [
          { tourId: tour.id, name: 'Fotos profesionales del viaje', price: 500, perPerson: false },
          { tourId: tour.id, name: 'Asiento delantero en el autobús', price: 300, perPerson: true },
        ],
      });
    }

    // Estructura de costos de referencia para el módulo de rentabilidad (valores de ejemplo editables).
    if (!(await prisma.tourCostItem.count({ where: { tourId: tour.id } }))) {
      await prisma.tourCostItem.createMany({
        data: [
          { tourId: tour.id, category: 'Transporte', amount: 18000, basis: 'PER_TRIP' },
          { tourId: tour.id, category: 'Combustible', amount: 6000, basis: 'PER_TRIP' },
          { tourId: tour.id, category: 'Alimentación', amount: 650, basis: 'PER_PERSON' },
          { tourId: tour.id, category: 'Guía', amount: 3000, basis: 'PER_TRIP' },
          { tourId: tour.id, category: 'Entradas', amount: 200, basis: 'PER_PERSON' },
        ],
      });
    }
  }
  console.log(`Datos de demostración: ${TOURS.length} tours (marcados isDemo).`);
}

async function main() {
  await seedSecurity();
  // Los datos iniciales solo se cargan en una base sin tours: así el seed se puede repetir en cada
  // despliegue sin pisar lo que el equipo haya editado en el panel.
  if (process.env.SEED_DEMO_DATA === 'true') {
    if (await prisma.tour.count()) console.log('Ya hay tours: no se cargan datos iniciales.');
    else await seedDemo();
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
