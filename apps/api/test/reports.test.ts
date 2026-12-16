import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, bookingPayload, makeStaff, makeTour, resetDb } from './helpers';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const today = () => new Date().toISOString().slice(0, 10);

beforeEach(resetDb);

/** Tour a RD$2,000 con costo fijo 10,000 y variable 500/persona; 2 reservas (2 y 3 personas), un pago y un gasto. */
async function scenario() {
  const { tour, date } = await makeTour({ price: 2000, capacity: 20 });
  await prisma.tourCostItem.createMany({ data: [{ tourId: tour.id, category: 'Transporte', amount: 10000, basis: 'PER_TRIP' }, { tourId: tour.id, category: 'Comida', amount: 500, basis: 'PER_PERSON' }] });
  const acc = await makeStaff('ACCOUNTING');
  const b1 = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 2 }));
  const b2 = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 3 }));
  const b3 = await api().post('/api/bookings').send(bookingPayload(date.id, { adults: 1 }));
  await api().post(`/api/admin/bookings/${b1.body.booking.id}/payments`).set(auth(acc)).send({ amount: 4000, method: 'TRANSFER' }).expect(201);
  await api().post(`/api/admin/bookings/${b2.body.booking.id}/payments`).set(auth(acc)).send({ amount: 1000, method: 'CASH' }).expect(201);
  await prisma.booking.update({ where: { id: b3.body.booking.id }, data: { status: 'CANCELLED' } });
  await prisma.booking.update({ where: { id: b2.body.booking.id }, data: { source: 'WHATSAPP' } });
  const cat = await prisma.expenseCategory.findFirstOrThrow({ where: { key: 'FUEL' } });
  await api().post('/api/admin/finance/expenses').set(auth(acc)).send({ categoryId: cat.id, description: 'Combustible salida', amount: 3000, date: today(), responsible: 'Chofer', paymentMethod: 'CASH', tourDateId: date.id }).expect(201);
  return { acc, date, tour };
}

describe('Reportes', () => {
  it('ventas brutas excluyen canceladas y separan lo cobrado', async () => {
    const { acc } = await scenario();
    const r = await api().get(`/api/admin/reports/sales?by=tour&from=${today()}&to=${today()}`).set(auth(acc));
    expect(r.status).toBe(200);
    expect(r.body.totals).toMatchObject({ bookings: 2, pax: 5, gross: 10000, paid: 5000, pending: 5000 });
    expect(r.body.cancelled).toEqual({ count: 1, value: 2000 });
    const bySource = await api().get(`/api/admin/reports/sales?by=source&from=${today()}&to=${today()}`).set(auth(acc));
    expect(bySource.body.rows.map((x: { key: string }) => x.key)).toEqual(expect.arrayContaining(['WhatsApp', 'Web']));
  });

  it('cobros por método', async () => {
    const { acc } = await scenario();
    const r = await api().get(`/api/admin/reports/collections?from=${today()}&to=${today()}`).set(auth(acc));
    expect(r.body.totals).toMatchObject({ payments: 2, collected: 5000, net: 5000 });
    expect(r.body.rows.find((x: { key: string }) => x.key === 'Transferencia bancaria').collected).toBe(4000);
  });

  it('rentabilidad por salida: estimado vs. real y punto de equilibrio', async () => {
    const { acc, date } = await scenario();
    const d = date.startDate.toISOString().slice(0, 10);
    const r = await api().get(`/api/admin/reports/departures?from=${d}&to=${d}`).set(auth(acc));
    expect(r.status).toBe(200);
    // 5 personas: esperado 10,000; costo 10,000 + 5×500 = 12,500; real = 5,000 cobrado − 3,000 gastos.
    expect(r.body.rows[0]).toMatchObject({ participants: 5, expected: 10000, estimatedCost: 12500, estimatedProfit: -2500, collected: 5000, expenses: 3000, realProfit: 2000, breakEven: 7 });
    expect(r.body.rows[0].occupancy).toBeCloseTo(0.25);
    const tours = await api().get(`/api/admin/reports/tours?from=${d}&to=${d}`).set(auth(acc));
    expect(tours.body.rows[0]).toMatchObject({ departures: 1, expected: 10000, realProfit: 2000 });
  });

  it('CSV con totales, sin fórmulas y registrado en la bitácora; permisos por rol', async () => {
    const { acc } = await scenario();
    const csv = await api().get(`/api/admin/reports/sales?by=day&from=${today()}&to=${today()}&format=csv`).set(auth(acc));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    const lines = csv.text.replace(/^﻿/, '').split('\r\n');
    expect(lines[0]).toContain('"Ventas brutas"');
    expect(lines.at(-1)).toMatch(/^"TOTAL",2,5,10000/);
    expect(await prisma.auditLog.count({ where: { action: 'report.export', entityId: 'ventas' } })).toBe(1);

    const sales = await makeStaff('SALES');
    expect((await api().get('/api/admin/reports/sales').set(auth(sales))).status).toBe(403);
    const manager = await makeStaff('MANAGER');
    expect((await api().get('/api/admin/reports/departures').set(auth(manager))).status).toBe(200);
    const bad = await api().get('/api/admin/reports/sales?from=2027-02-01&to=2027-01-01').set(auth(acc));
    expect(bad.status).toBe(400);
  });

  it('clientes y gastos', async () => {
    const { acc } = await scenario();
    const c = await api().get(`/api/admin/reports/customers?from=${today()}&to=${today()}`).set(auth(acc));
    expect(c.body.summary).toMatchObject({ buyers: 2, repeaters: 0 });
    const e = await api().get(`/api/admin/reports/expenses?from=${today()}&to=${today()}`).set(auth(acc));
    expect(e.body.summary).toMatchObject({ collected: 5000, expenses: 3000, cashResult: 2000 });
  });
});
