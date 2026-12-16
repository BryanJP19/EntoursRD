import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, bookingPayload, makeStaff, makeTour, resetDb } from './helpers';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
beforeEach(resetDb);

/** Cliente que reservó como invitado y luego creó su cuenta con el mismo correo. */
async function customerWithBooking(email = 'cliente@example.com') {
  const { tour, date } = await makeTour({ price: 2000 });
  const booked = await api().post('/api/bookings').send(bookingPayload(date.id, { customer: { firstName: 'Laura', lastName: 'Díaz', email, phone: '809-555-1234', marketingConsent: false } }));
  expect(booked.status).toBe(201);
  const reg = await api().post('/api/auth/register').send({ firstName: 'Laura', lastName: 'Díaz', email, password: 'Aventura-2027' });
  expect(reg.status).toBe(201);
  const booking = await prisma.booking.findFirstOrThrow({ where: { customer: { email } } });
  return { token: reg.body.accessToken as string, cookie: reg.headers['set-cookie'] as unknown as string[], tour, date, booking };
}

describe('portal del cliente', () => {
  it('muestra solo las reservas propias con lo pagado y lo pendiente', async () => {
    const a = await customerWithBooking('a@example.com');
    await customerWithBooking('b@example.com');
    await prisma.payment.create({ data: { bookingId: a.booking.id, amount: 1000, method: 'CASH' } });
    await prisma.booking.update({ where: { id: a.booking.id }, data: { amountPaid: 1000, status: 'PARTIALLY_PAID' } });

    const res = await api().get('/api/account/bookings').set(auth(a.token));
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ code: a.booking.code, total: 4000, amountPaid: 1000, balance: 3000, canReview: false });
    expect(res.body.items[0].payments).toHaveLength(1);

    const summary = await api().get('/api/account').set(auth(a.token));
    expect(summary.body.profile.email).toBe('a@example.com');
    expect(summary.body.nextTrip.code).toBe(a.booking.code);
  });

  it('exige sesión y una ficha de cliente', async () => {
    expect((await api().get('/api/account')).status).toBe(401);
    const staff = await makeStaff('SALES');
    expect((await api().get('/api/account').set(auth(staff))).status).toBe(403);
  });

  it('actualiza el perfil con validación', async () => {
    const { token } = await customerWithBooking();
    const bad = await api().put('/api/account/profile').set(auth(token)).send({ firstName: 'L', lastName: 'Díaz', phone: 'abc' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['firstName', 'phone']));
    const ok = await api().put('/api/account/profile').set(auth(token)).send({ firstName: 'Laura', lastName: 'Díaz Peña', phone: '829-555-0000', birthDate: '1990-05-01' });
    expect(ok.status).toBe(200);
    const c = await prisma.customer.findFirstOrThrow({ where: { email: 'cliente@example.com' } });
    expect(c).toMatchObject({ lastName: 'Díaz Peña', phone: '829-555-0000' });
  });

  it('el cliente da y retira su consentimiento con evidencia', async () => {
    const { token } = await customerWithBooking();
    await api().patch('/api/account/consent').set(auth(token)).send({ marketingConsent: true }).expect(200);
    let c = await prisma.customer.findFirstOrThrow({ where: { email: 'cliente@example.com' } });
    expect(c.marketingConsent).toBe(true);
    expect(c.consentSource).toMatch(/Mi cuenta/);
    await api().patch('/api/account/consent').set(auth(token)).send({ marketingConsent: false }).expect(200);
    c = await prisma.customer.findFirstOrThrow({ where: { email: 'cliente@example.com' } });
    expect(c.marketingConsent).toBe(false);
    expect(c.unsubscribedAt).not.toBeNull();
  });

  it('opinión solo de viajes completados, una por reserva, y pendiente hasta moderarla', async () => {
    const { token, booking, tour } = await customerWithBooking();
    const early = await api().post('/api/account/reviews').set(auth(token)).send({ bookingId: booking.id, rating: 5, comment: 'Excelente experiencia en Samaná.' });
    expect(early.status).toBe(409);

    await prisma.booking.update({ where: { id: booking.id }, data: { status: 'COMPLETED' } });
    const created = await api().post('/api/account/reviews').set(auth(token)).send({ bookingId: booking.id, rating: 5, comment: 'Excelente experiencia en Samaná.' });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('PENDING');
    const again = await api().post('/api/account/reviews').set(auth(token)).send({ bookingId: booking.id, rating: 4, comment: 'Otra opinión para el mismo viaje.' });
    expect(again.status).toBe(409);

    // No aparece en la web hasta que el equipo la aprueba.
    const before = await api().get(`/api/tours/${tour.slug}`);
    expect(before.body.reviewCount ?? before.body.tour?.reviewCount).toBe(0);
    const manager = await makeStaff('MANAGER');
    const list = await api().get('/api/admin/reviews').set(auth(manager));
    expect(list.body.pending).toBe(1);
    expect(list.body.items[0].authorName).toBe('Laura D.');
    await api().patch(`/api/admin/reviews/${created.body.id}`).set(auth(manager)).send({ status: 'APPROVED' }).expect(200);
    const after = await api().get(`/api/tours/${tour.slug}`);
    expect(after.body.reviewCount ?? after.body.tour?.reviewCount).toBe(1);
  });

  it('no permite opinar sobre la reserva de otra persona', async () => {
    const a = await customerWithBooking('a@example.com');
    const b = await customerWithBooking('b@example.com');
    await prisma.booking.update({ where: { id: b.booking.id }, data: { status: 'COMPLETED' } });
    const res = await api().post('/api/account/reviews').set(auth(a.token)).send({ bookingId: b.booking.id, rating: 1, comment: 'Intento de opinar ajeno.' });
    expect(res.status).toBe(404);
  });

  it('cambia la contraseña y cierra las otras sesiones', async () => {
    const { token, cookie } = await customerWithBooking();
    const other = await api().post('/api/auth/login').send({ email: 'cliente@example.com', password: 'Aventura-2027' });
    const wrong = await api().post('/api/auth/password').set(auth(token)).set('Cookie', cookie).send({ currentPassword: 'mala-123456', newPassword: 'NuevaClave-2028' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.fields.currentPassword).toBeDefined();
    await api().post('/api/auth/password').set(auth(token)).set('Cookie', cookie).send({ currentPassword: 'Aventura-2027', newPassword: 'NuevaClave-2028' }).expect(200);
    // La sesión actual sigue; la del otro dispositivo quedó cerrada.
    expect((await api().post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(200);
    expect((await api().post('/api/auth/refresh').set('Cookie', other.headers['set-cookie'] as unknown as string[])).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ email: 'cliente@example.com', password: 'NuevaClave-2028' })).status).toBe(200);
  });

  it('favoritos solo de tours publicados', async () => {
    const { token, tour } = await customerWithBooking();
    await api().put(`/api/account/favorites/${tour.id}`).set(auth(token)).expect(200);
    await api().put(`/api/account/favorites/${tour.id}`).set(auth(token)).expect(200);
    expect((await api().get('/api/account/favorites').set(auth(token))).body.items).toHaveLength(1);
    expect((await api().put('/api/account/favorites/no-existe').set(auth(token))).status).toBe(404);
    await api().delete(`/api/account/favorites/${tour.id}`).set(auth(token)).expect(200);
    expect((await api().get('/api/account/favorites').set(auth(token))).body.items).toHaveLength(0);
  });
});
