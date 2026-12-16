import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, bookingPayload, makeStaff, makeTour, resetDb } from './helpers';

beforeEach(resetDb);

describe('Motor de reservas', () => {
  it('crea una reserva pendiente con código único, total correcto y cupos ocupados', async () => {
    const { date, addon } = await makeTour();
    const res = await api()
      .post('/api/bookings')
      .send(bookingPayload(date.id, { adults: 2, children: 1, addons: [{ addonId: addon.id, quantity: 1 }] }));
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.code).toMatch(/^ENT-[A-Z0-9]{6}$/);
    expect(b.status).toBe('PENDING');
    expect(b.total).toBe(2500 * 2 + 1500 + 500);
    expect(b.amountPaid).toBe(0);
    expect((await prisma.tourDate.findUniqueOrThrow({ where: { id: date.id } })).seatsBooked).toBe(3);
  });

  it('no permite sobreventa aunque lleguen muchas reservas al mismo tiempo', async () => {
    const { date } = await makeTour({ capacity: 5 });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => api().post('/api/bookings').send(bookingPayload(date.id, { adults: 1 }))),
    );
    const ok = results.filter((r) => r.status === 201).length;
    const soldOut = results.filter((r) => r.status === 409 && r.body.error.code === 'SOLD_OUT').length;
    expect(ok).toBe(5);
    expect(soldOut).toBe(3);
    const fresh = await prisma.tourDate.findUniqueOrThrow({ where: { id: date.id } });
    expect(fresh.seatsBooked).toBe(5);
  });

  it('rechaza una segunda reserva activa del mismo cliente para la misma salida', async () => {
    const { date } = await makeTour();
    const first = bookingPayload(date.id);
    expect((await api().post('/api/bookings').send(first)).status).toBe(201);
    const second = bookingPayload(date.id, { customer: first.customer });
    const res = await api().post('/api/bookings').send(second);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_BOOKING');
  });

  it('es idempotente: reenviar el mismo formulario no duplica la reserva', async () => {
    const { date } = await makeTour();
    const payload = bookingPayload(date.id);
    const [a, b] = await Promise.all([api().post('/api/bookings').send(payload), api().post('/api/bookings').send(payload)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.booking.code).toBe(b.body.booking.code);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('aplica cupones válidos y rechaza los agotados', async () => {
    const { date } = await makeTour();
    await prisma.coupon.create({ data: { code: 'VIBRA10', type: 'PERCENT', value: 10, maxUses: 1 } });
    const ok = await api().post('/api/bookings').send(bookingPayload(date.id, { couponCode: 'vibra10' }));
    expect(ok.status).toBe(201);
    expect(ok.body.booking.discount).toBe(500);
    expect(ok.body.booking.total).toBe(4500);
    const again = await api().post('/api/bookings').send(bookingPayload(date.id, { couponCode: 'VIBRA10' }));
    expect(again.status).toBe(400);
  });

  it('valida datos: participantes deben coincidir con adultos y niños', async () => {
    const { date } = await makeTour();
    const res = await api().post('/api/bookings').send({ ...bookingPayload(date.id, { adults: 3 }), participants: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('no acepta métodos de pago que no están conectados (Azul / CardNET)', async () => {
    const { date } = await makeTour();
    const res = await api().post('/api/bookings').send(bookingPayload(date.id, { paymentMethod: 'CARD_AZUL' }));
    expect(res.status).toBe(400);
  });

  it('un tour privado bloquea la salida completa', async () => {
    const { date } = await makeTour({ capacity: 20 });
    const res = await api().post('/api/bookings').send(bookingPayload(date.id, { type: 'PRIVATE', adults: 4 }));
    expect(res.status).toBe(201);
    expect(res.body.booking.total).toBe(40000);
    const other = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 1 }));
    expect(other.status).toBe(409);
  });

  it('la consulta pública exige código y correo correctos', async () => {
    const { date } = await makeTour();
    const p = bookingPayload(date.id);
    const created = await api().post('/api/bookings').send(p);
    const code = created.body.booking.code;
    expect((await api().post('/api/bookings/lookup').send({ code, email: p.customer.email })).status).toBe(200);
    expect((await api().post('/api/bookings/lookup').send({ code, email: 'otro@example.com' })).status).toBe(404);
  });

  it('cotiza abonos: el monto inicial es el abono por persona', async () => {
    const { date } = await makeTour();
    const res = await api().post('/api/bookings/quote').send({ tourDateId: date.id, type: 'INDIVIDUAL', adults: 3, children: 0, paymentPlan: 'DEPOSIT' });
    expect(res.status).toBe(200);
    expect(res.body.pricing.total).toBe(7500);
    expect(res.body.pricing.amountDueNow).toBe(3000);
  });
});

describe('Pagos y estados (panel interno)', () => {
  it('abono → Abonada, pago del resto → Pagada; nunca cuenta dinero no recibido', async () => {
    const { date } = await makeTour();
    const token = await makeStaff('ACCOUNTING');
    const created = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 2, paymentPlan: 'DEPOSIT' }));
    const id = created.body.booking.id;

    const p1 = await api().post(`/api/admin/bookings/${id}/payments`).set('Authorization', `Bearer ${token}`).send({ amount: 2000, method: 'TRANSFER', reference: 'BHD-001' });
    expect(p1.status).toBe(201);
    expect(p1.body.booking.status).toBe('PARTIALLY_PAID');
    expect(p1.body.booking.balance).toBe(3000);

    const over = await api().post(`/api/admin/bookings/${id}/payments`).set('Authorization', `Bearer ${token}`).send({ amount: 3500, method: 'CASH' });
    expect(over.status).toBe(400);

    const p2 = await api().post(`/api/admin/bookings/${id}/payments`).set('Authorization', `Bearer ${token}`).send({ amount: 3000, method: 'CASH' });
    expect(p2.body.booking.status).toBe('PAID');
    expect(p2.body.booking.amountPaid).toBe(5000);
    expect(await prisma.auditLog.count({ where: { action: 'payment.record' } })).toBe(2);
  });

  it('cancelar libera cupos; reprogramar mueve cupos y verifica capacidad', async () => {
    const { tour, date } = await makeTour({ capacity: 5 });
    const other = await prisma.tourDate.create({ data: { tourId: tour.id, startDate: new Date(date.startDate.getTime() + 7 * 86_400_000), endDate: new Date(date.startDate.getTime() + 7 * 86_400_000), capacity: 2 } });
    const token = await makeStaff('SALES');
    const auth = { Authorization: `Bearer ${token}` };

    const b1 = (await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 3 }))).body.booking;
    const tooBig = await api().post(`/api/admin/bookings/${b1.id}/reschedule`).set(auth).send({ tourDateId: other.id });
    expect(tooBig.status).toBe(409);

    const b2 = (await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 2 }))).body.booking;
    const moved = await api().post(`/api/admin/bookings/${b2.id}/reschedule`).set(auth).send({ tourDateId: other.id });
    expect(moved.status).toBe(200);
    expect((await prisma.tourDate.findUniqueOrThrow({ where: { id: date.id } })).seatsBooked).toBe(3);
    expect((await prisma.tourDate.findUniqueOrThrow({ where: { id: other.id } })).seatsBooked).toBe(2);

    const cancelled = await api().post(`/api/admin/bookings/${b1.id}/cancel`).set(auth).send({ reason: 'Cliente no puede asistir' });
    expect(cancelled.body.booking.status).toBe('CANCELLED');
    expect((await prisma.tourDate.findUniqueOrThrow({ where: { id: date.id } })).seatsBooked).toBe(0);
  });

  it('respeta permisos: Ventas no puede registrar pagos, un cliente no ve el panel', async () => {
    const { date } = await makeTour();
    const b = (await api().post('/api/bookings').send(bookingPayload(date.id))).body.booking;
    const sales = await makeStaff('SALES');
    const res = await api().post(`/api/admin/bookings/${b.id}/payments`).set('Authorization', `Bearer ${sales}`).send({ amount: 100, method: 'CASH' });
    expect(res.status).toBe(403);
    const reg = await api().post('/api/auth/register').send({ firstName: 'Luis', lastName: 'Díaz', email: 'luis@example.com', password: 'MiClave-12345' });
    const customer = await api().get('/api/admin/bookings').set('Authorization', `Bearer ${reg.body.accessToken}`);
    expect(customer.status).toBe(403);
    expect((await api().get('/api/admin/bookings')).status).toBe(401);
  });
});
