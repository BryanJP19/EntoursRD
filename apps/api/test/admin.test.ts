import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, bookingPayload, futureDate, makeStaff, makeTour, resetDb } from './helpers';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const iso = (d: Date) => d.toISOString().slice(0, 10);

const tourBody = (destinationId: string, over: Record<string, unknown> = {}) => ({
  name: 'Tour a Barahona',
  slug: 'tour-barahona-test',
  summary: 'Miradores, ríos y playas del sur.',
  description: 'Un viaje de un día con todo incluido saliendo desde Santo Domingo.',
  destinationId,
  category: 'BEACH',
  durationDays: 1,
  durationLabel: '1 día',
  priceAdult: 2500,
  priceChild: '',
  priceGroup: '',
  groupMinSize: '',
  pricePrivate: '',
  depositPerPerson: 1000,
  defaultCapacity: 30,
  meetingPoint: 'Plaza Sambil',
  highlights: ['Los Patos'],
  includes: ['Transporte'],
  excludes: [],
  recommendations: [],
  whatToBring: [],
  cancellationPolicy: 'Política de cancelación de prueba.',
  itinerary: [],
  ...over,
});

beforeEach(resetDb);

describe('ERP: permisos', () => {
  it('cada rol solo accede a sus módulos', async () => {
    const sales = await makeStaff('SALES');
    const ops = await makeStaff('OPERATIONS');
    expect((await api().get('/api/admin/finance/expenses').set(auth(sales))).status).toBe(403);
    expect((await api().get('/api/admin/users').set(auth(ops))).status).toBe(403);
    expect((await api().get('/api/admin/vehicles').set(auth(ops))).status).toBe(200);
    expect((await api().get('/api/admin/vehicles')).status).toBe(401);
    // Ventas ve el panel pero sin el bloque financiero.
    const dash = await api().get('/api/admin/dashboard').set(auth(sales));
    expect(dash.status).toBe(200);
    expect(dash.body.finance).toBeUndefined();
  });

  it('los costos del tour solo los ve quien tiene acceso a finanzas', async () => {
    const { tour } = await makeTour();
    await prisma.tourCostItem.create({ data: { tourId: tour.id, category: 'Transporte', amount: 18000, basis: 'PER_TRIP' } });
    const sales = await makeStaff('SALES');
    const acc = await makeStaff('ACCOUNTING');
    expect((await api().get(`/api/admin/tours/${tour.id}`).set(auth(sales))).body.tour.costItems).toBeUndefined();
    expect((await api().get(`/api/admin/tours/${tour.id}`).set(auth(acc))).body.tour.costItems).toHaveLength(1);
    expect((await api().get(`/api/admin/tours/${tour.id}/profitability`).set(auth(sales))).status).toBe(403);
  });
});

describe('ERP: tours', () => {
  it('crea en borrador, exige foto para publicar, archiva y valida capacidad', async () => {
    const admin = await makeStaff('ADMIN');
    const dest = await prisma.destination.create({ data: { slug: 'barahona', name: 'Barahona' } });
    const bad = await api().post('/api/admin/tours').set(auth(admin)).send(tourBody(dest.id, { slug: 'Con Espacios', priceAdult: -5 }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['slug', 'priceAdult']));

    const created = await api().post('/api/admin/tours').set(auth(admin)).send(tourBody(dest.id));
    expect(created.status).toBe(201);
    const id = created.body.tour.id;
    expect(created.body.tour.status).toBe('DRAFT');
    expect((await api().get('/api/tours/tour-barahona-test')).status).toBe(404);

    expect((await api().patch(`/api/admin/tours/${id}/status`).set(auth(admin)).send({ status: 'PUBLISHED' })).status).toBe(400);
    await api().put(`/api/admin/tours/${id}/images`).set(auth(admin)).send({ images: [{ url: '/images/tours/flyers/barahona.webp', alt: 'Barahona' }] }).expect(200);
    expect((await api().put(`/api/admin/tours/${id}/images`).set(auth(admin)).send({ images: [{ url: 'javascript:alert(1)', alt: 'x' }] })).status).toBe(400);
    await api().patch(`/api/admin/tours/${id}/status`).set(auth(admin)).send({ status: 'PUBLISHED' }).expect(200);

    const date = await api().post(`/api/admin/tours/${id}/dates`).set(auth(admin)).send({ startDate: iso(futureDate(20)), capacity: 3 });
    expect(date.status).toBe(201);
    await api().post('/api/bookings').send(bookingPayload(date.body.item.id, { adults: 2 })).expect(201);
    const shrink = await api().put(`/api/admin/tours/dates/${date.body.item.id}`).set(auth(admin)).send({ startDate: iso(futureDate(20)), capacity: 1 });
    expect(shrink.status).toBe(400);

    await api().patch(`/api/admin/tours/${id}/status`).set(auth(admin)).send({ status: 'ARCHIVED' }).expect(200);
    expect((await api().get('/api/tours/tour-barahona-test')).status).toBe(404);
    expect(await prisma.auditLog.count({ where: { entity: 'tour', entityId: id } })).toBeGreaterThanOrEqual(4);
  });

  it('un extra ya vendido se desactiva en lugar de borrarse', async () => {
    const admin = await makeStaff('ADMIN');
    const { tour, date, addon } = await makeTour();
    await api().post('/api/bookings').send(bookingPayload(date.id, { addons: [{ addonId: addon.id, quantity: 1 }] })).expect(201);
    await api().put(`/api/admin/tours/${tour.id}/addons`).set(auth(admin)).send({ addons: [] }).expect(200);
    expect((await prisma.addon.findUniqueOrThrow({ where: { id: addon.id } })).isActive).toBe(false);
  });
});

describe('ERP: finanzas', () => {
  it('distingue ventas brutas, cobros y beneficio; rentabilidad por salida', async () => {
    const acc = await makeStaff('ACCOUNTING');
    const { tour, date } = await makeTour({ capacity: 20 });
    await prisma.tourCostItem.createMany({
      data: [
        { tourId: tour.id, category: 'Transporte', amount: 10000, basis: 'PER_TRIP' },
        { tourId: tour.id, category: 'Comida', amount: 500, basis: 'PER_PERSON' },
      ],
    });
    const b = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 2 })).expect(201);

    let dash = await api().get('/api/admin/dashboard').set(auth(acc));
    expect(dash.body.sales.period).toBe(5000);
    expect(dash.body.collected.period).toBe(0); // reserva pendiente ≠ dinero recibido
    expect(dash.body.receivables).toBe(5000);

    await api().post(`/api/admin/bookings/${b.body.booking.id}/payments`).set(auth(acc)).send({ amount: 2000, method: 'TRANSFER' }).expect(201);
    const cat = await prisma.expenseCategory.findUniqueOrThrow({ where: { key: 'FUEL' } });
    const exp = await api().post('/api/admin/finance/expenses').set(auth(acc)).send({
      categoryId: cat.id, description: 'Combustible salida', amount: 1500, date: iso(new Date()), responsible: 'Junior', paymentMethod: 'CASH', tourDateId: date.id,
    });
    expect(exp.status).toBe(201);

    dash = await api().get('/api/admin/dashboard').set(auth(acc));
    expect(dash.body.collected.period).toBe(2000);
    expect(dash.body.receivables).toBe(3000);
    expect(dash.body.finance.expenses).toBe(1500);
    expect(dash.body.finance.realProfit).toBe(500);

    const prof = await api().get(`/api/admin/tours/${tour.id}/profitability`).set(auth(acc));
    const row = prof.body.items[0];
    expect(row.participants).toBe(2);
    expect(row.expectedRevenue).toBe(5000);
    expect(row.estimatedTotalCost).toBe(11000);
    expect(row.realRevenue).toBe(2000);
    expect(row.realProfit).toBe(500);
    expect(row.breakEvenParticipants).toBe(5); // 10000 / (2500 - 500)

    // Anular un gasto lo saca de los totales y queda en la bitácora.
    await api().post(`/api/admin/finance/expenses/${exp.body.item.id}/void`).set(auth(acc)).send({ reason: 'Duplicado' }).expect(200);
    dash = await api().get('/api/admin/dashboard').set(auth(acc));
    expect(dash.body.finance.expenses).toBe(0);
    expect(await prisma.auditLog.count({ where: { entity: 'expense', action: 'void' } })).toBe(1);
  });

  it('cuentas por pagar: pagos parciales, sin sobrepago y con gasto automático', async () => {
    const acc = await makeStaff('ACCOUNTING');
    const sup = await api().post('/api/admin/suppliers').set(auth(acc)).send({ name: 'Transporte Pérez', type: 'TRANSPORT', rating: 5 });
    expect(sup.status).toBe(201);
    const inv = await api().post('/api/admin/finance/payables').set(auth(acc)).send({
      supplierId: sup.body.item.id, concept: 'Guagua Barahona', amount: 18000, issueDate: iso(new Date()), dueDate: iso(futureDate(15)),
    });
    expect(inv.status).toBe(201);
    const id = inv.body.item.id;
    expect((await api().post(`/api/admin/finance/payables/${id}/payments`).set(auth(acc)).send({ amount: 20000, method: 'TRANSFER' })).status).toBe(400);
    await api().post(`/api/admin/finance/payables/${id}/payments`).set(auth(acc)).send({ amount: 8000, method: 'TRANSFER' }).expect(201);
    let open = await api().get('/api/admin/finance/payables').set(auth(acc));
    expect(open.body.sum).toBe(10000);
    expect(open.body.items[0].status).toBe('PARTIAL');
    await api().post(`/api/admin/finance/payables/${id}/payments`).set(auth(acc)).send({ amount: 10000, method: 'CASH' }).expect(201);
    open = await api().get('/api/admin/finance/payables').set(auth(acc));
    expect(open.body.total).toBe(0);
    const expenses = await prisma.expense.findMany({ include: { category: true } });
    expect(expenses).toHaveLength(2);
    expect(expenses.every((e) => e.category.key === 'TRANSPORT')).toBe(true);
    expect((await api().post(`/api/admin/finance/payables/${id}/void`).set(auth(acc)).send({ reason: 'Error' })).status).toBe(409);
  });
});

describe('ERP: operación y personal', () => {
  it('asigna guía y vehículo, evita doble uso del vehículo y marca asistencia', async () => {
    const ops = await makeStaff('OPERATIONS');
    const { date, tour } = await makeTour();
    const other = (await makeTour()).date; // otra salida el mismo día
    const emp = await api().post('/api/admin/employees').set(auth(ops)).send({ firstName: 'Anyer', lastName: 'Feliz', role: 'GUIDE', defaultFee: 2000 });
    const veh = await api().post('/api/admin/vehicles').set(auth(ops)).send({ plate: 'i123456', model: 'Toyota Coaster', capacity: 30, ownership: 'RENTED' });
    expect(veh.body.item.plate).toBe('I123456');
    expect((await api().post('/api/admin/vehicles').set(auth(ops)).send({ plate: 'I123456', model: 'Otro', capacity: 10, ownership: 'OWN' })).status).toBe(409);
    await api().post(`/api/admin/operations/departures/${date.id}/assignments`).set(auth(ops)).send({ employeeId: emp.body.item.id, role: 'Guía principal', fee: 2000 }).expect(201);
    await api().post(`/api/admin/operations/departures/${date.id}/assignments`).set(auth(ops)).send({ vehicleId: veh.body.item.id, role: 'Transporte' }).expect(201);
    expect((await api().post(`/api/admin/operations/departures/${other.id}/assignments`).set(auth(ops)).send({ vehicleId: veh.body.item.id, role: 'Transporte' })).status).toBe(400);

    await api().post('/api/bookings').send(bookingPayload(date.id)).expect(201);
    const manifest = await api().get(`/api/admin/operations/departures/${date.id}/manifest`).set(auth(ops));
    expect(manifest.body.departure.tour.name).toBe(tour.name);
    const pid = manifest.body.departure.bookings[0].participants[0].id;
    await api().patch(`/api/admin/operations/participants/${pid}/attendance`).set(auth(ops)).send({ attendance: 'PRESENT', seatNumber: 4 }).expect(200);

    const hist = await api().get(`/api/admin/employees/${emp.body.item.id}/assignments`).set(auth(ops));
    expect(hist.body.totals).toEqual({ fees: 2000, pending: 2000 });
  });
});

describe('ERP: documentos y usuarios', () => {
  it('acepta PDF/imágenes reales, rechaza otros formatos y protege la descarga', async () => {
    const acc = await makeStaff('ACCOUNTING');
    const sales = await makeStaff('SALES');
    const pdf = Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    const up = await api().post('/api/admin/documents').set(auth(acc)).field('title', 'Contrato guagua').field('category', 'Contrato').attach('file', pdf, 'contrato.pdf');
    expect(up.status).toBe(201);
    expect(up.body.item.storageKey).toBeUndefined();
    const fake = await api().post('/api/admin/documents').set(auth(acc)).field('title', 'Script').field('category', 'Otro').attach('file', Buffer.from('<script>alert(1)</script>'), 'x.pdf');
    expect(fake.status).toBe(400);
    const file = await api().get(`/api/admin/documents/${up.body.item.id}/file`).set(auth(acc));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect((await api().get(`/api/admin/documents/${up.body.item.id}/file`).set(auth(sales))).status).toBe(403);
    await api().delete(`/api/admin/documents/${up.body.item.id}`).set(auth(acc)).expect(204);
  });

  it('gestión de usuarios: crea personal, no permite auto-bloqueo ni quedarse sin admin', async () => {
    const admin = await makeStaff('ADMIN');
    const me = await api().get('/api/auth/me').set(auth(admin));
    expect((await api().patch(`/api/admin/users/${me.body.user.id}`).set(auth(admin)).send({ isActive: false })).status).toBe(400);
    const u = await api().post('/api/admin/users').set(auth(admin)).send({ firstName: 'Junior', lastName: 'Pérez', email: 'junior@entoursrd.test', role: 'SALES', password: 'Clave-segura-123' });
    expect(u.status).toBe(201);
    expect(u.body.item.passwordHash).toBeUndefined();
    await api().patch(`/api/admin/users/${u.body.item.id}`).set(auth(admin)).send({ role: 'OPERATIONS' }).expect(200);
    const login = await api().post('/api/auth/login').send({ email: 'junior@entoursrd.test', password: 'Clave-segura-123' });
    const perms = (await api().get('/api/auth/me').set(auth(login.body.accessToken))).body.user.permissions;
    expect(perms).toContain('logistics.write');
    expect(perms).not.toContain('crm.write');
  });
});
