import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { LEAD_STATUS, OPPORTUNITY_STAGES, interactionInputSchema, leadConvertSchema, leadStatusSchema, opportunityInputSchema, opportunityMoveSchema, taskInputSchema, taskStatusSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { referralCode } from '../../lib/codes';
import { listQuery } from './crud';
import { isoDay } from './metrics';

/**
 * CRM: prospectos, embudo comercial (Kanban), interacciones y seguimientos.
 * No envía mensajes: registra lo que el equipo hace por WhatsApp, llamada o correo.
 */
export const crmRouter = Router();
const read = requirePermission('crm.read');
const write = requirePermission('crm.write');

const person = { select: { id: true, firstName: true, lastName: true } } as const;
const STAGES = Object.keys(OPPORTUNITY_STAGES) as (keyof typeof OPPORTUNITY_STAGES)[];
const CLOSED = ['WON', 'LOST'] as const;

/** Comprueba que los ids enlazados existen antes de guardar (mensaje claro en vez de error de FK). */
async function checkRefs(r: { customerId?: string | null; leadId?: string | null; tourId?: string | null; ownerId?: string | null; assigneeId?: string | null; opportunityId?: string | null }) {
  const staff = (id: string) => prisma.user.findFirst({ where: { id, isActive: true, role: { key: { not: 'CUSTOMER' } } }, select: { id: true } });
  const checks: [string | null | undefined, () => Promise<unknown>, string][] = [
    [r.customerId, () => prisma.customer.findUnique({ where: { id: r.customerId! }, select: { id: true } }), 'customerId'],
    [r.leadId, () => prisma.lead.findUnique({ where: { id: r.leadId! }, select: { id: true } }), 'leadId'],
    [r.tourId, () => prisma.tour.findUnique({ where: { id: r.tourId! }, select: { id: true } }), 'tourId'],
    [r.opportunityId, () => prisma.salesOpportunity.findUnique({ where: { id: r.opportunityId! }, select: { id: true } }), 'opportunityId'],
    [r.ownerId, () => staff(r.ownerId!), 'ownerId'],
    [r.assigneeId, () => staff(r.assigneeId!), 'assigneeId'],
  ];
  for (const [id, find, field] of checks) {
    if (id && !(await find())) throw badRequest('El registro relacionado no existe.', { field });
  }
}

/** Personal activo que puede ser responsable de oportunidades o seguimientos. */
crmRouter.get('/staff', read, async (_req, res) => {
  const items = await prisma.user.findMany({
    where: { isActive: true, role: { key: { notIn: ['CUSTOMER', 'GUIDE'] } } },
    select: { id: true, firstName: true, lastName: true, role: { select: { key: true } } },
    orderBy: { firstName: 'asc' },
  });
  res.json({ items });
});

// ───────────── Resumen ─────────────
crmRouter.get('/summary', read, async (req, res) => {
  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const mine = { assigneeId: req.user!.id, status: 'OPEN' as const };
  const [byStage, newLeads, overdue, dueToday, wonMonth] = await Promise.all([
    prisma.salesOpportunity.groupBy({ by: ['stage'], _count: true, _sum: { value: true } }),
    prisma.lead.count({ where: { status: 'NEW' } }),
    prisma.task.count({ where: { ...mine, dueAt: { lt: now } } }),
    prisma.task.count({ where: { ...mine, dueAt: { gte: now, lte: endOfToday } } }),
    prisma.salesOpportunity.count({ where: { stage: 'WON', updatedAt: { gte: new Date(now.getFullYear(), now.getMonth(), 1) } } }),
  ]);
  const open = byStage.filter((s) => !CLOSED.includes(s.stage as never));
  res.json({
    openOpportunities: open.reduce((a, s) => a + s._count, 0),
    pipelineValue: open.reduce((a, s) => a + Number(s._sum.value ?? 0), 0),
    newLeads,
    myOverdueTasks: overdue,
    myTasksToday: dueToday,
    wonThisMonth: wonMonth,
  });
});

// ───────────── Prospectos ─────────────
crmRouter.get('/leads', read, async (req, res) => {
  const q = listQuery.extend({ status: z.enum(Object.keys(LEAD_STATUS) as [string, ...string[]]).optional() }).parse(req.query);
  const ci = { contains: q.q ?? '', mode: 'insensitive' as const };
  const where: Prisma.LeadWhereInput = {
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.q ? { OR: [{ name: ci }, { email: ci }, { phone: ci }, { subject: ci }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({ where, include: { opportunities: { select: { id: true, stage: true, customerId: true } } }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

crmRouter.get('/leads/:id', read, async (req, res) => {
  const lead = await prisma.lead.findUnique({
    where: { id: String(req.params.id) },
    include: { opportunities: { select: { id: true, title: true, stage: true, customerId: true } }, interactions: { include: { user: person }, orderBy: { occurredAt: 'desc' } } },
  });
  if (!lead) throw notFound('Prospecto no encontrado.');
  res.json({ lead: serialize(lead) });
});

crmRouter.patch('/leads/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.lead.findUnique({ where: { id } });
  if (!before) throw notFound('Prospecto no encontrado.');
  if (before.status === 'CONVERTED') throw conflict('CONVERTED', 'Este prospecto ya es cliente.');
  const { status } = leadStatusSchema.parse(req.body);
  const lead = await prisma.lead.update({ where: { id }, data: { status } });
  await audit(req, { action: 'status', entity: 'Lead', entityId: id, before: { status: before.status }, after: { status } });
  res.json({ lead: serialize(lead) });
});

/**
 * Convierte un prospecto en cliente. Si ya existe un cliente con ese correo se enlaza a él.
 * El consentimiento solo se traslada si el prospecto lo marcó en el formulario.
 */
crmRouter.post('/leads/:id/convert', write, requirePermission('customers.write'), async (req, res) => {
  const id = String(req.params.id);
  const input = leadConvertSchema.parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id } });
    if (!lead) throw notFound('Prospecto no encontrado.');
    if (lead.status === 'CONVERTED') throw conflict('CONVERTED', 'Este prospecto ya es cliente.');
    let customer = await tx.customer.findUnique({ where: { email: input.email } });
    const created = !customer;
    if (!customer) {
      customer = await tx.customer.create({
        data: {
          ...input,
          segment: 'POTENTIAL',
          referralCode: referralCode(),
          marketingConsent: lead.consent,
          consentAt: lead.consent ? lead.createdAt : null,
          consentSource: lead.consent ? 'Casilla marcada en el formulario de contacto' : null,
        },
      });
    }
    await tx.lead.update({ where: { id }, data: { status: 'CONVERTED' } });
    await tx.salesOpportunity.updateMany({ where: { leadId: id, customerId: null }, data: { customerId: customer.id } });
    await tx.interaction.updateMany({ where: { leadId: id, customerId: null }, data: { customerId: customer.id } });
    await audit(req, { action: 'convert', entity: 'Lead', entityId: id, after: { customerId: customer.id, created } }, tx);
    return { customer, created };
  });
  res.status(201).json(serialize(result));
});

// ───────────── Embudo (Kanban) ─────────────
/** Oportunidades abiertas + las cerradas en los últimos 60 días, agrupadas por etapa. */
crmRouter.get('/pipeline', read, async (req, res) => {
  const q = z.object({ ownerId: z.string().max(40).optional(), q: z.string().trim().max(100).optional() }).parse(req.query);
  const ci = { contains: q.q ?? '', mode: 'insensitive' as const };
  const since = new Date(Date.now() - 60 * 86_400_000);
  const items = await prisma.salesOpportunity.findMany({
    where: {
      OR: [{ stage: { notIn: [...CLOSED] } }, { updatedAt: { gte: since } }],
      ...(q.ownerId === 'none' ? { ownerId: null } : q.ownerId ? { ownerId: q.ownerId } : {}),
      ...(q.q ? { AND: [{ OR: [{ title: ci }, { customer: { OR: [{ firstName: ci }, { lastName: ci }] } }, { lead: { name: ci } }] }] } : {}),
    },
    include: {
      customer: person,
      lead: { select: { id: true, name: true, phone: true } },
      tour: { select: { id: true, name: true } },
      owner: person,
      tasks: { where: { status: 'OPEN' }, select: { id: true, dueAt: true }, orderBy: { dueAt: 'asc' } },
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    take: 1000,
  });
  const columns = STAGES.map((stage) => {
    const cards = items.filter((o) => o.stage === stage);
    return { stage, count: cards.length, value: cards.reduce((a, o) => a + Number(o.value ?? 0), 0), items: cards };
  });
  res.json(serialize({ columns }));
});

crmRouter.get('/opportunities/:id', read, async (req, res) => {
  const item = await prisma.salesOpportunity.findUnique({
    where: { id: String(req.params.id) },
    include: {
      customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, marketingConsent: true, unsubscribedAt: true } },
      lead: true,
      tour: { select: { id: true, name: true } },
      owner: person,
      interactions: { include: { user: person }, orderBy: { occurredAt: 'desc' } },
      tasks: { include: { assignee: person }, orderBy: [{ status: 'asc' }, { dueAt: 'asc' }] },
    },
  });
  if (!item) throw notFound('Oportunidad no encontrada.');
  res.json({ item: serialize(item) });
});

crmRouter.post('/opportunities', write, async (req, res) => {
  const input = opportunityInputSchema.parse(req.body);
  if (!input.customerId && !input.leadId) throw badRequest('Elige el cliente o prospecto de esta oportunidad.', { field: 'customerId' });
  await checkRefs(input);
  const item = await prisma.$transaction(async (tx) => {
    // Las nuevas van arriba de la columna.
    await tx.salesOpportunity.updateMany({ where: { stage: 'NEW' }, data: { position: { increment: 1 } } });
    return tx.salesOpportunity.create({ data: { ...input, expectedDate: input.expectedDate ? isoDay(input.expectedDate) : null, ownerId: input.ownerId ?? req.user!.id, stage: 'NEW', position: 0 } });
  });
  await audit(req, { action: 'create', entity: 'Opportunity', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

crmRouter.put('/opportunities/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.salesOpportunity.findUnique({ where: { id } });
  if (!before) throw notFound('Oportunidad no encontrada.');
  const input = opportunityInputSchema.parse(req.body);
  if (!input.customerId && !input.leadId) throw badRequest('Elige el cliente o prospecto de esta oportunidad.', { field: 'customerId' });
  await checkRefs(input);
  const item = await prisma.salesOpportunity.update({ where: { id }, data: { ...input, expectedDate: input.expectedDate ? isoDay(input.expectedDate) : null } });
  await audit(req, { action: 'update', entity: 'Opportunity', entityId: id, before, after: input });
  res.json({ item: serialize(item) });
});

/** Mover una tarjeta: cambia de etapa y/o posición y renumera la columna destino. */
crmRouter.patch('/opportunities/:id/move', write, async (req, res) => {
  const id = String(req.params.id);
  const input = opportunityMoveSchema.parse(req.body);
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.salesOpportunity.findUnique({ where: { id }, select: { stage: true, position: true, lostReason: true } });
    if (!before) throw notFound('Oportunidad no encontrada.');
    const siblings = await tx.salesOpportunity.findMany({ where: { stage: input.stage, id: { not: id } }, select: { id: true }, orderBy: [{ position: 'asc' }, { createdAt: 'desc' }] });
    const order = siblings.map((s) => s.id);
    order.splice(Math.min(input.position, order.length), 0, id);
    for (const [i, oid] of order.entries()) {
      if (oid !== id) await tx.salesOpportunity.update({ where: { id: oid }, data: { position: i } });
    }
    const item = await tx.salesOpportunity.update({
      where: { id },
      data: { stage: input.stage, position: order.indexOf(id), lostReason: input.stage === 'LOST' ? input.lostReason : null },
    });
    if (before.stage !== input.stage) {
      await audit(req, { action: 'stage', entity: 'Opportunity', entityId: id, before: { stage: before.stage }, after: { stage: input.stage, lostReason: item.lostReason } }, tx);
    }
    return item;
  });
  res.json({ item: serialize(result) });
});

// ───────────── Interacciones ─────────────
crmRouter.post('/interactions', write, async (req, res) => {
  const input = interactionInputSchema.parse(req.body);
  await checkRefs(input);
  // Si se registra sobre una oportunidad, también queda en el historial del cliente/prospecto.
  let { customerId, leadId } = input;
  if (input.opportunityId && !customerId && !leadId) {
    const o = await prisma.salesOpportunity.findUnique({ where: { id: input.opportunityId }, select: { customerId: true, leadId: true } });
    customerId = o?.customerId ?? null;
    leadId = o?.leadId ?? null;
  }
  if (input.occurredAt && input.occurredAt.getTime() > Date.now() + 5 * 60_000) throw badRequest('La fecha no puede estar en el futuro. Para algo pendiente crea un seguimiento.', { field: 'occurredAt' });
  const item = await prisma.interaction.create({
    data: { type: input.type, summary: input.summary, occurredAt: input.occurredAt ?? new Date(), customerId, leadId, opportunityId: input.opportunityId, userId: req.user!.id },
    include: { user: person },
  });
  if (leadId) await prisma.lead.updateMany({ where: { id: leadId, status: 'NEW' }, data: { status: 'CONTACTED' } });
  res.status(201).json({ item: serialize(item) });
});

// ───────────── Seguimientos (tareas) ─────────────
crmRouter.get('/tasks', read, async (req, res) => {
  const q = listQuery
    .extend({
      scope: z.enum(['mine', 'all']).default('mine'),
      status: z.enum(['OPEN', 'DONE', 'CANCELLED']).default('OPEN'),
      due: z.enum(['overdue', 'today', 'week', 'none']).optional(),
    })
    .parse(req.query);
  const now = new Date();
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  const endToday = new Date(startToday.getTime() + 86_400_000 - 1);
  const dueFilter: Prisma.TaskWhereInput =
    q.due === 'overdue' ? { dueAt: { lt: now } } : q.due === 'today' ? { dueAt: { gte: startToday, lte: endToday } } : q.due === 'week' ? { dueAt: { gte: startToday, lte: new Date(startToday.getTime() + 7 * 86_400_000) } } : q.due === 'none' ? { dueAt: null } : {};
  const where: Prisma.TaskWhereInput = {
    status: q.status,
    ...(q.scope === 'mine' ? { assigneeId: req.user!.id } : {}),
    ...dueFilter,
    ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      include: { assignee: person, customer: person, opportunity: { select: { id: true, title: true, stage: true } } },
      orderBy: q.status === 'OPEN' ? [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] : [{ completedAt: 'desc' }, { updatedAt: 'desc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

crmRouter.post('/tasks', write, async (req, res) => {
  const input = taskInputSchema.parse(req.body);
  await checkRefs(input);
  const item = await prisma.task.create({ data: { ...input, assigneeId: input.assigneeId ?? req.user!.id }, include: { assignee: person } });
  await audit(req, { action: 'create', entity: 'Task', entityId: item.id, after: input });
  res.status(201).json({ item: serialize(item) });
});

crmRouter.put('/tasks/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.task.findUnique({ where: { id } });
  if (!before) throw notFound('Seguimiento no encontrado.');
  const input = taskInputSchema.parse(req.body);
  await checkRefs(input);
  const item = await prisma.task.update({ where: { id }, data: input, include: { assignee: person } });
  await audit(req, { action: 'update', entity: 'Task', entityId: id, before, after: input });
  res.json({ item: serialize(item) });
});

crmRouter.patch('/tasks/:id/status', write, async (req, res) => {
  const id = String(req.params.id);
  const { status } = taskStatusSchema.parse(req.body);
  const before = await prisma.task.findUnique({ where: { id }, select: { status: true } });
  if (!before) throw notFound('Seguimiento no encontrado.');
  const item = await prisma.task.update({ where: { id }, data: { status, completedAt: status === 'DONE' ? new Date() : null } });
  await audit(req, { action: 'status', entity: 'Task', entityId: id, before, after: { status } });
  res.json({ item: serialize(item) });
});
