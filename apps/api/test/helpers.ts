import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app';
import { prisma } from '../src/db';

export const app = createApp();
export const api = () => request(app);

const KEEP = new Set(['roles', 'permissions', 'role_permissions', 'expense_categories', 'message_templates', '_prisma_migrations']);

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const list = tables.map((t) => t.tablename).filter((t) => !KEEP.has(t)).map((t) => `"${t}"`).join(', ');
  if (list) await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

export function futureDate(days: number) {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days));
}

export async function makeTour(opts: { capacity?: number; price?: number; slug?: string; deposit?: number | null; privatePrice?: number | null } = {}) {
  const destination = await prisma.destination.create({ data: { slug: `dest-${Math.random().toString(36).slice(2, 8)}`, name: 'Samaná' } });
  const tour = await prisma.tour.create({
    data: {
      slug: opts.slug ?? `tour-${Math.random().toString(36).slice(2, 8)}`,
      name: 'Tour de prueba',
      summary: 'Resumen',
      description: 'Descripción',
      destinationId: destination.id,
      category: 'BEACH',
      status: 'PUBLISHED',
      durationLabel: '1 día',
      priceAdult: opts.price ?? 2500,
      priceChild: 1500,
      priceGroup: 2300,
      groupMinSize: 10,
      pricePrivate: opts.privatePrice === undefined ? 40000 : opts.privatePrice,
      depositPerPerson: opts.deposit === undefined ? 1000 : opts.deposit,
      meetingPoint: 'Plaza Sambil',
      cancellationPolicy: 'Política',
      itinerary: [],
    },
  });
  const date = await prisma.tourDate.create({
    data: { tourId: tour.id, startDate: futureDate(10), endDate: futureDate(10), capacity: opts.capacity ?? 10 },
  });
  const addon = await prisma.addon.create({ data: { tourId: tour.id, name: 'Fotos', price: 500, perPerson: false } });
  return { tour, date, addon, destination };
}

let seq = 0;
export function bookingPayload(tourDateId: string, over: Record<string, unknown> = {}) {
  seq++;
  const adults = (over.adults as number) ?? 2;
  const children = (over.children as number) ?? 0;
  return {
    tourDateId,
    type: 'INDIVIDUAL',
    adults,
    children,
    customer: { firstName: 'Ana', lastName: 'Pérez', email: `ana${seq}@example.com`, phone: '809-555-1234', marketingConsent: false },
    participants: [
      ...Array.from({ length: adults }, (_, i) => ({ fullName: `Adulto Número ${i + 1}`, type: 'ADULT' })),
      ...Array.from({ length: children }, (_, i) => ({ fullName: `Niño Número ${i + 1}`, type: 'CHILD' })),
    ],
    addons: [],
    paymentPlan: 'FULL',
    paymentMethod: 'TRANSFER',
    acceptTerms: true,
    idempotencyKey: `key-${seq}-${Math.random().toString(36).slice(2)}`,
    ...over,
  };
}

export async function makeStaff(roleKey: string, email = `${roleKey.toLowerCase()}@entoursrd.test`, password = 'Clave-segura-123') {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash(password, 4), firstName: roleKey, lastName: 'Test', roleId: role.id } });
  const res = await api().post('/api/auth/login').send({ email, password });
  return res.body.accessToken as string;
}
