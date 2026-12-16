import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { runAutomations } from '../src/automations/runner';
import { rdToday } from '../src/automations/rules';
import { send } from '../src/integrations/messaging';
import { notifyRole } from '../src/lib/notify';
import { api, bookingPayload, makeStaff, makeTour, resetDb } from './helpers';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const DAY = 86_400_000;

beforeEach(resetDb);

async function bookingOn(daysFromToday: number, status?: 'CONFIRMED' | 'PENDING') {
  const { date, tour } = await makeTour({ price: 2000 });
  const start = new Date(rdToday(new Date()).getTime() + daysFromToday * DAY);
  await prisma.tourDate.update({ where: { id: date.id }, data: { startDate: start, endDate: start } });
  const r = await api().post('/api/bookings').send(bookingPayload(date.id));
  expect(r.status).toBe(201);
  const id = r.body.booking.id as string;
  if (status) await prisma.booking.update({ where: { id }, data: { status } });
  return { id, date, tour };
}

describe('Mensajería', () => {
  it('nunca simula un envío: registra el texto como no enviado; marketing sin consentimiento se omite; contraseñas sin texto', async () => {
    await prisma.messageLog.deleteMany();
    const r = await send({ channel: 'WHATSAPP', to: '8095551234', templateKey: 'trip_reminder', variables: { name: 'Ana', meetingPoint: 'Plaza Sambil', time: '5:00 AM' } });
    expect(r.status).toBe('not_configured');
    const m = await send({ channel: 'EMAIL', to: 'a@example.com', templateKey: 'booking_received', marketing: true, variables: {} }, { marketingConsent: false, unsubscribedAt: null });
    expect(m.status).toBe('skipped');
    const logs = await prisma.messageLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(logs.map((l) => l.status)).toEqual(['NOT_CONFIGURED', 'SKIPPED']);
    expect(logs[0]!.body).toContain('Plaza Sambil a las 5:00 AM');

    await makeStaff('SALES', 'reset@entoursrd.test');
    await api().post('/api/auth/forgot-password').send({ email: 'reset@entoursrd.test' }).expect(200);
    const reset = await prisma.messageLog.findFirstOrThrow({ where: { templateKey: 'password_reset' } });
    expect(reset.body).toBeNull();
  });
});

describe('Automatizaciones', () => {
  it('recordatorio del viaje: solo reservas confirmadas que salen mañana, una sola vez', async () => {
    const ok = await bookingOn(1, 'CONFIRMED');
    await bookingOn(1); // pendiente: no recibe recordatorio de viaje
    await bookingOn(3, 'CONFIRMED');
    await runAutomations('manual', { only: 'trip_reminder' });
    await runAutomations('manual', { only: 'trip_reminder' });
    const logs = await prisma.messageLog.findMany({ where: { templateKey: 'trip_reminder' } });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.bookingId).toBe(ok.id);
    expect(logs[0]!.status).toBe('NOT_CONFIGURED');
  });

  it('balance pendiente cerca de la salida; seguimiento de reservas sin pago crea tarea una vez', async () => {
    const near = await bookingOn(5);
    await bookingOn(20);
    await runAutomations('manual', { only: 'payment_reminder' });
    await runAutomations('manual', { only: 'payment_reminder' });
    const pr = await prisma.messageLog.findMany({ where: { templateKey: 'payment_reminder' } });
    expect(pr.map((l) => l.bookingId)).toEqual([near.id]);
    expect(pr[0]!.body).toContain('RD$4,000');

    await prisma.booking.update({ where: { id: near.id }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    await runAutomations('manual', { only: 'pending_booking_followup' });
    await runAutomations('manual', { only: 'pending_booking_followup' });
    const tasks = await prisma.task.findMany();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.title).toMatch(/sin pago/);
  });

  it('lista de espera: avisa a quien cabe, en orden, sin bloquear por un grupo grande', async () => {
    const { date } = await makeTour({ capacity: 10 });
    await prisma.tourDate.update({ where: { id: date.id }, data: { seatsBooked: 8 } });
    await prisma.waitlistEntry.create({ data: { tourDateId: date.id, fullName: 'Grupo Grande', email: 'g@example.com', phone: '8095550001', participants: 4 } });
    await prisma.waitlistEntry.create({ data: { tourDateId: date.id, fullName: 'Pareja Chica', email: 'p@example.com', phone: '8095550002', participants: 2 } });
    const r = await runAutomations('manual', { only: 'waitlist_seats' });
    expect(r).toHaveProperty('summary.waitlist_seats.actions', 1);
    const entries = await prisma.waitlistEntry.findMany({ orderBy: { createdAt: 'asc' } });
    expect(entries.map((e) => e.status)).toEqual(['WAITING', 'NOTIFIED']);
    expect(await prisma.notification.count({ where: { type: 'automation.waitlist' } })).toBe(1);
  });

  it('respeta reglas apagadas y la configuración; solo administración las gestiona', async () => {
    const admin = await makeStaff('ADMIN');
    const sales = await makeStaff('SALES');
    expect((await api().get('/api/admin/automations').set(auth(sales))).status).toBe(403);
    const list = await api().get('/api/admin/automations').set(auth(admin));
    expect(list.body.rules.find((r: { key: string }) => r.key === 'segment_refresh').enabled).toBe(false);
    expect(list.body.channels).toEqual({ EMAIL: false, WHATSAPP: false });

    expect((await api().put('/api/admin/automations/payment_reminder').set(auth(admin)).send({ enabled: true, params: { daysBefore: 999 } })).status).toBe(400);
    await api().put('/api/admin/automations/trip_reminder').set(auth(admin)).send({ enabled: false, params: {} }).expect(200);
    await bookingOn(1, 'CONFIRMED');
    const run = await api().post('/api/admin/automations/run').set(auth(admin)).send({});
    expect(run.status).toBe(200);
    expect(run.body.summary.trip_reminder).toEqual({ disabled: true });
    expect(run.body.summary.segment_refresh).toEqual({ disabled: true });
    expect(await prisma.messageLog.count({ where: { templateKey: 'trip_reminder' } })).toBe(0);

    // Plantillas: no se aceptan variables inventadas.
    const bad = await api().put('/api/admin/automations/templates/trip_reminder').set(auth(admin)).send({ body: 'Hola {{name}}, tu cupón {{cupon}}', isActive: true });
    expect(bad.status).toBe(400);
    // Las plantillas no se vacían entre pruebas: se restaura la original al final.
    const original = await prisma.messageTemplate.findUniqueOrThrow({ where: { key: 'trip_reminder' } });
    await api().put('/api/admin/automations/templates/trip_reminder').set(auth(admin)).send({ body: '¡Mañana salimos, {{name}}! {{meetingPoint}}, {{time}}.', isActive: true }).expect(200);
    await prisma.messageTemplate.update({ where: { key: 'trip_reminder' }, data: { body: original.body } });
  });

  it('mensajes pendientes se pueden marcar como enviados a mano', async () => {
    const sales = await makeStaff('SALES');
    await bookingOn(1, 'CONFIRMED');
    await runAutomations('manual', { only: 'trip_reminder' });
    // Pendientes: el aviso de reserva recibida y el recordatorio del viaje.
    const pending = await api().get('/api/admin/messages?pending=true').set(auth(sales));
    expect(pending.body.items.map((m: { templateKey: string }) => m.templateKey).sort()).toEqual(['booking_received', 'trip_reminder']);
    await api().patch(`/api/admin/messages/${pending.body.items[0].id}/handled`).set(auth(sales)).send({ handled: true }).expect(200);
    expect((await api().get('/api/admin/messages?pending=true').set(auth(sales))).body.total).toBe(1);
  });
});

describe('Notificaciones internas', () => {
  it('por rol, con lectura por persona; administración ve las de todos los roles', async () => {
    const sales = await makeStaff('SALES');
    const sales2 = await makeStaff('SALES', 'ventas2@entoursrd.test');
    const ops = await makeStaff('OPERATIONS');
    const admin = await makeStaff('ADMIN');
    await notifyRole('SALES', { type: 'x', title: 'Para ventas', body: '...' });
    expect((await api().get('/api/admin/notifications').set(auth(ops))).body.unreadCount).toBe(0);
    expect((await api().get('/api/admin/notifications').set(auth(admin))).body.unreadCount).toBe(1);
    const mine = await api().get('/api/admin/notifications').set(auth(sales));
    expect(mine.body.unreadCount).toBe(1);
    await api().post(`/api/admin/notifications/${mine.body.items[0].id}/read`).set(auth(sales)).expect(204);
    expect((await api().get('/api/admin/notifications').set(auth(sales))).body.unreadCount).toBe(0);
    expect((await api().get('/api/admin/notifications').set(auth(sales2))).body.unreadCount).toBe(1);
    expect((await api().post(`/api/admin/notifications/${mine.body.items[0].id}/read`).set(auth(ops))).status).toBe(404);
    await api().post('/api/admin/notifications/read-all').set(auth(sales2)).expect(204);
    expect((await api().get('/api/admin/notifications?unread=true').set(auth(sales2))).body.items).toHaveLength(0);
  });
});
