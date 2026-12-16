import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { unsubscribeToken } from '../src/lib/unsubscribe';
import { api, bookingPayload, makeStaff, makeTour, resetDb } from './helpers';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeEach(resetDb);

async function customer(over: Record<string, unknown> = {}) {
  return prisma.customer.create({
    data: { firstName: 'Luis', lastName: 'Gómez', email: `luis${Math.random().toString(36).slice(2, 7)}@example.com`, phone: '809-555-0000', referralCode: `REF-${Math.random().toString(36).slice(2, 8)}`, ...over },
  });
}

describe('CRM: permisos', () => {
  it('ventas usa el CRM pero no exporta audiencias; operaciones no entra', async () => {
    const sales = await makeStaff('SALES');
    const ops = await makeStaff('OPERATIONS');
    expect((await api().get('/api/admin/crm/pipeline').set(auth(sales))).status).toBe(200);
    expect((await api().get('/api/admin/customers').set(auth(sales))).status).toBe(200);
    expect((await api().get('/api/admin/campaigns').set(auth(sales))).status).toBe(200);
    expect((await api().post('/api/admin/campaigns').set(auth(sales)).send({ name: 'x', type: 'SEASON', channel: 'EMAIL' })).status).toBe(403);
    expect((await api().get('/api/admin/crm/pipeline').set(auth(ops))).status).toBe(403);
    expect((await api().get('/api/admin/customers').set(auth(ops))).status).toBe(403);
  });
});

describe('CRM: clientes', () => {
  it('historial separa vendido de cobrado y sugiere segmento', async () => {
    const sales = await makeStaff('SALES');
    const { date } = await makeTour({ price: 2000 });
    const b = await api().post('/api/bookings').send(bookingPayload(date.id, { customer: { firstName: 'Ana', lastName: 'Pérez', email: 'ana-crm@example.com', phone: '809-555-1234', marketingConsent: true } }));
    expect(b.status).toBe(201);
    const c = await prisma.customer.findUniqueOrThrow({ where: { email: 'ana-crm@example.com' } });
    expect(c.consentSource).toMatch(/reservar/);

    const detail = await api().get(`/api/admin/customers/${c.id}`).set(auth(sales));
    expect(detail.status).toBe(200);
    expect(detail.body.stats.gross).toBe(4000);
    expect(detail.body.stats.collected).toBe(0);
    expect(detail.body.customer.bookings).toHaveLength(1);
    expect(detail.body.customer.interactions).toEqual([]);

    const list = await api().get('/api/admin/customers?q=ana-crm').set(auth(sales));
    expect(list.body.items[0].stats.gross).toBe(4000);
  });

  it('alta manual sin consentimiento; dar consentimiento exige evidencia y la baja no', async () => {
    const sales = await makeStaff('SALES');
    const bad = await api().post('/api/admin/customers').set(auth(sales)).send({ firstName: 'J', lastName: 'Pérez', email: 'no-es-correo', phone: '12' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['firstName', 'email', 'phone']));
    const ok = await api().post('/api/admin/customers').set(auth(sales)).send({ firstName: 'José', lastName: 'Pérez', email: 'jose@example.com', phone: '809-555-2222', preferences: 'Prefiere playas' });
    expect(ok.status).toBe(201);
    expect(ok.body.item.marketingConsent).toBe(false);
    expect(ok.body.item.preferences).toEqual({ text: 'Prefiere playas' });
    const id = ok.body.item.id;

    expect((await api().patch(`/api/admin/customers/${id}/consent`).set(auth(sales)).send({ marketingConsent: true })).status).toBe(400);
    const grant = await api().patch(`/api/admin/customers/${id}/consent`).set(auth(sales)).send({ marketingConsent: true, source: 'Lo pidió por WhatsApp el 12/01' });
    expect(grant.body.item.consentSource).toMatch(/WhatsApp/);
    const revoke = await api().patch(`/api/admin/customers/${id}/consent`).set(auth(sales)).send({ marketingConsent: false });
    expect(revoke.body.item.marketingConsent).toBe(false);
    expect(revoke.body.item.unsubscribedAt).toBeTruthy();
    expect(await prisma.auditLog.count({ where: { entity: 'Customer', entityId: id, action: { startsWith: 'consent.' } } })).toBe(2);
  });

  it('el enlace de baja funciona solo con un token válido', async () => {
    const c = await customer({ marketingConsent: true, consentAt: new Date() });
    expect((await api().post('/api/unsubscribe').send({ token: `${c.id}.falsificado12345` })).status).toBe(400);
    const r = await api().post('/api/unsubscribe').send({ token: unsubscribeToken(c.id) });
    expect(r.status).toBe(200);
    const after = await prisma.customer.findUniqueOrThrow({ where: { id: c.id } });
    expect(after.marketingConsent).toBe(false);
    expect(after.unsubscribedAt).toBeTruthy();
  });
});

describe('CRM: prospectos y embudo', () => {
  it('el formulario crea prospecto + oportunidad; se convierte en cliente y se mueve por el embudo', async () => {
    const sales = await makeStaff('SALES');
    await api().post('/api/contact').send({ name: 'María Reyes', email: 'maria@example.com', phone: '809-555-3333', subject: 'Grupo a Samaná', message: 'Somos 15 personas para enero.', consent: true }).expect(201);
    const leads = await api().get('/api/admin/crm/leads').set(auth(sales));
    expect(leads.body.total).toBe(1);
    const lead = leads.body.items[0];

    // Registrar una llamada pasa el prospecto a "contactado".
    await api().post('/api/admin/crm/interactions').set(auth(sales)).send({ type: 'CALL', summary: 'Llamada inicial, quieren cotización', leadId: lead.id }).expect(201);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONTACTED');
    expect((await api().post('/api/admin/crm/interactions').set(auth(sales)).send({ type: 'CALL', summary: 'Sin vínculo' })).status).toBe(400);

    const conv = await api().post(`/api/admin/crm/leads/${lead.id}/convert`).set(auth(sales)).send({ firstName: 'María', lastName: 'Reyes', email: 'maria@example.com', phone: '809-555-3333' });
    expect(conv.status).toBe(201);
    expect(conv.body.customer.marketingConsent).toBe(true);
    expect(conv.body.customer.segment).toBe('POTENTIAL');
    expect((await api().post(`/api/admin/crm/leads/${lead.id}/convert`).set(auth(sales)).send({ firstName: 'María', lastName: 'Reyes', email: 'maria@example.com', phone: '809-555-3333' })).status).toBe(409);

    const pipe = await api().get('/api/admin/crm/pipeline').set(auth(sales));
    const opp = pipe.body.columns.find((c: { stage: string }) => c.stage === 'NEW').items[0];
    expect(opp.customer.firstName).toBe('María');
    expect((await prisma.interaction.findFirstOrThrow({ where: { leadId: lead.id } })).customerId).toBe(conv.body.customer.id);

    // Perder exige motivo.
    expect((await api().patch(`/api/admin/crm/opportunities/${opp.id}/move`).set(auth(sales)).send({ stage: 'LOST', position: 0 })).status).toBe(400);
    const opp2 = await api().post('/api/admin/crm/opportunities').set(auth(sales)).send({ title: 'Pareja a Saona', customerId: conv.body.customer.id, value: 5000 });
    expect(opp2.status).toBe(201);
    await api().patch(`/api/admin/crm/opportunities/${opp.id}/move`).set(auth(sales)).send({ stage: 'QUOTE_SENT', position: 0 }).expect(200);
    await api().patch(`/api/admin/crm/opportunities/${opp2.body.item.id}/move`).set(auth(sales)).send({ stage: 'QUOTE_SENT', position: 0 }).expect(200);
    const col = (await api().get('/api/admin/crm/pipeline').set(auth(sales))).body.columns.find((c: { stage: string }) => c.stage === 'QUOTE_SENT');
    expect(col.items.map((o: { id: string }) => o.id)).toEqual([opp2.body.item.id, opp.id]);
    expect(col.value).toBe(5000);
    expect((await api().post('/api/admin/crm/opportunities').set(auth(sales)).send({ title: 'Sin cliente' })).status).toBe(400);
  });

  it('seguimientos: propios por defecto, vencidos y completar', async () => {
    const sales = await makeStaff('SALES');
    const c = await customer();
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const t = await api().post('/api/admin/crm/tasks').set(auth(sales)).send({ title: 'Llamar para confirmar', dueAt: yesterday, customerId: c.id });
    expect(t.status).toBe(201);
    const overdue = await api().get('/api/admin/crm/tasks?due=overdue').set(auth(sales));
    expect(overdue.body.total).toBe(1);
    expect((await api().get('/api/admin/crm/summary').set(auth(sales))).body.myOverdueTasks).toBe(1);
    await api().patch(`/api/admin/crm/tasks/${t.body.item.id}/status`).set(auth(sales)).send({ status: 'DONE' }).expect(200);
    expect((await api().get('/api/admin/crm/tasks').set(auth(sales))).body.total).toBe(0);
    expect((await api().post('/api/admin/crm/tasks').set(auth(sales)).send({ title: 'Asignar a nadie', assigneeId: 'no-existe' })).status).toBe(400);
  });
});

describe('Campañas', () => {
  it('audiencia solo con consentimiento, sin demo, CSV con baja; cupón ligado a la campaña', async () => {
    const admin = await makeStaff('ADMIN');
    await customer({ segment: 'FREQUENT', marketingConsent: true, consentAt: new Date() });
    await customer({ segment: 'FREQUENT', marketingConsent: false });
    await customer({ segment: 'FREQUENT', marketingConsent: true, unsubscribedAt: new Date() });
    await customer({ segment: 'FREQUENT', marketingConsent: true, isDemo: true });
    await customer({ segment: 'NEW', marketingConsent: true, email: '=cmd@example.com' });

    const c = await api().post('/api/admin/campaigns').set(auth(admin)).send({ name: 'Frecuentes enero', type: 'FREQUENT', channel: 'EMAIL', targetSegment: 'FREQUENT', startsAt: '2027-01-01', endsAt: '2026-12-01' });
    expect(c.status).toBe(400);
    const ok = await api().post('/api/admin/campaigns').set(auth(admin)).send({ name: 'Frecuentes enero', type: 'FREQUENT', channel: 'EMAIL', targetSegment: 'FREQUENT' });
    expect(ok.status).toBe(201);
    const id = ok.body.item.id;
    const d = await api().get(`/api/admin/campaigns/${id}`).set(auth(admin));
    expect(d.body.audience).toEqual({ target: 3, eligible: 1, excluded: 2 });
    expect(d.body.channelConnected).toBe(false);

    const csv = await api().get(`/api/admin/campaigns/${id}/audience.csv`).set(auth(admin));
    expect(csv.status).toBe(200);
    const lines = csv.text.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('/baja?t=');

    // Inyección de fórmulas neutralizada.
    const all = await api().post('/api/admin/campaigns').set(auth(admin)).send({ name: 'Todos', type: 'OTHER', channel: 'EMAIL' });
    const csv2 = await api().get(`/api/admin/campaigns/${all.body.item.id}/audience.csv`).set(auth(admin));
    expect(csv2.text).toContain(`"'=cmd@example.com"`);

    // Cupón: no vale mientras la campaña está en borrador; sí cuando está activa.
    await api().post(`/api/admin/campaigns/${id}/coupons`).set(auth(admin)).send({ code: 'FRECUENTE10', type: 'PERCENT', value: 10 }).expect(201);
    expect((await api().post(`/api/admin/campaigns/${id}/coupons`).set(auth(admin)).send({ code: 'MAL', type: 'PERCENT', value: 150 })).status).toBe(400);
    const { date } = await makeTour({ price: 2000 });
    const draft = await api().post('/api/bookings').send(bookingPayload(date.id, { couponCode: 'FRECUENTE10' }));
    expect(draft.status).toBe(400);
    await api().patch(`/api/admin/campaigns/${id}/status`).set(auth(admin)).send({ status: 'ACTIVE' }).expect(200);
    const b = await api().post('/api/bookings').send(bookingPayload(date.id, { couponCode: 'FRECUENTE10' }));
    expect(b.status).toBe(201);
    const after = await api().get(`/api/admin/campaigns/${id}`).set(auth(admin));
    expect(after.body.results).toEqual({ bookings: 1, gross: 3600, collected: 0 });

    // Terminar la campaña desactiva sus cupones.
    await api().patch(`/api/admin/campaigns/${id}/status`).set(auth(admin)).send({ status: 'FINISHED' }).expect(200);
    expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'FRECUENTE10' } })).isActive).toBe(false);
  });
});
