import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { AUTOMATIONS, MESSAGE_STATUS, type AutomationKey } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { config } from '../../config';
import { channelConfigured } from '../../integrations/messaging';
import { runAutomations } from '../../automations/runner';
import { effectiveParams } from '../../automations/rules';
import { listQuery } from './crud';

/* ───────────── Automatizaciones (configuración) ───────────── */
export const automationsRouter = Router();
const manage = requirePermission('automations.manage');
const KEYS = Object.keys(AUTOMATIONS) as [AutomationKey, ...AutomationKey[]];

automationsRouter.get('/', manage, async (_req, res) => {
  const [stored, runs] = await Promise.all([prisma.automationRule.findMany(), prisma.automationRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 })]);
  const byKey = new Map(stored.map((r) => [r.key, r]));
  res.json(
    serialize({
      scheduler: { enabled: config.AUTOMATIONS_ENABLED, intervalMin: config.AUTOMATIONS_INTERVAL_MIN },
      channels: { EMAIL: channelConfigured('EMAIL'), WHATSAPP: channelConfigured('WHATSAPP') },
      rules: KEYS.map((key) => {
        const r = byKey.get(key);
        return { key, enabled: r ? r.enabled : AUTOMATIONS[key].defaultEnabled, params: effectiveParams(key, r?.params), lastRunAt: r?.lastRunAt ?? null };
      }),
      runs,
    }),
  );
});

automationsRouter.put('/:key', manage, async (req, res) => {
  const key = z.enum(KEYS).parse(req.params.key);
  const input = z.object({ enabled: z.boolean(), params: z.record(z.string(), z.coerce.number()).default({}) }).parse(req.body);
  const defs = AUTOMATIONS[key].params as Record<string, { label: string; min: number; max: number }>;
  for (const [k, v] of Object.entries(input.params)) {
    const d = defs[k];
    if (!d) throw badRequest(`Parámetro desconocido: ${k}`);
    if (!Number.isInteger(v) || v < d.min || v > d.max) throw badRequest(`${d.label}: entre ${d.min} y ${d.max}.`, { field: k });
  }
  const before = await prisma.automationRule.findUnique({ where: { key } });
  const item = await prisma.automationRule.upsert({ where: { key }, update: { enabled: input.enabled, params: input.params }, create: { key, enabled: input.enabled, params: input.params } });
  await audit(req, { action: 'update', entity: 'AutomationRule', entityId: key, before, after: input });
  res.json({ item: serialize({ ...item, params: effectiveParams(key, item.params) }) });
});

automationsRouter.post('/run', manage, async (req, res) => {
  const { key } = z.object({ key: z.enum(KEYS).optional() }).parse(req.body ?? {});
  const result = await runAutomations('manual', { only: key, userId: req.user!.id });
  if ('skipped' in result && result.skipped) throw conflict('RUNNING', result.skipped);
  await audit(req, { action: 'run', entity: 'Automation', entityId: key ?? 'all', after: result.summary });
  res.json(serialize(result));
});

// Plantillas de mensajes
automationsRouter.get('/templates', manage, async (_req, res) => {
  res.json({ items: serialize(await prisma.messageTemplate.findMany({ orderBy: { key: 'asc' } })) });
});

automationsRouter.put('/templates/:key', manage, async (req, res) => {
  const key = String(req.params.key);
  const before = await prisma.messageTemplate.findUnique({ where: { key } });
  if (!before) throw notFound('Plantilla no encontrada.');
  const input = z.object({ subject: z.string().trim().max(200).optional().or(z.literal('')).transform((v) => v || null), body: z.string().trim().min(10).max(2000), isActive: z.boolean() }).parse(req.body);
  // Las variables usadas deben existir en la plantilla original: evita mensajes con {{huecos}}.
  const vars = (t: string) => new Set([...t.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!));
  const allowed = new Set([...vars(before.body), ...vars(before.subject ?? '')]);
  const unknown = [...vars(input.body), ...vars(input.subject ?? '')].filter((v) => !allowed.has(v));
  if (unknown.length) throw badRequest(`Variables no disponibles: ${unknown.map((v) => `{{${v}}}`).join(', ')}`, { field: 'body' });
  if (before.key === 'password_reset' && !input.body.includes('{{link}}')) throw badRequest('Este mensaje debe incluir {{link}}.', { field: 'body' });
  const item = await prisma.messageTemplate.update({ where: { key }, data: input });
  await audit(req, { action: 'update', entity: 'MessageTemplate', entityId: key, before, after: input });
  res.json({ item: serialize(item) });
});

/* ───────────── Registro de mensajes ───────────── */
export const messagesRouter = Router();

messagesRouter.get('/', requirePermission('crm.read'), async (req, res) => {
  const q = listQuery.extend({ status: z.enum(Object.keys(MESSAGE_STATUS) as [string, ...string[]]).optional(), pending: z.enum(['true']).optional() }).parse(req.query);
  const where: Prisma.MessageLogWhereInput = {
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.pending ? { status: 'NOT_CONFIGURED', handledAt: null } : {}),
    ...(q.q ? { OR: [{ to: { contains: q.q, mode: 'insensitive' } }, { booking: { code: { contains: q.q.toUpperCase() } } }, { customer: { OR: [{ firstName: { contains: q.q, mode: 'insensitive' } }, { lastName: { contains: q.q, mode: 'insensitive' } }] } }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.messageLog.count({ where }),
    prisma.messageLog.findMany({
      where,
      include: { customer: { select: { id: true, firstName: true, lastName: true } }, booking: { select: { id: true, code: true } }, handledBy: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

/** El equipo envió a mano un mensaje que el sistema no pudo enviar. No lo marca como "enviado por el sistema". */
messagesRouter.patch('/:id/handled', requirePermission('crm.write'), async (req, res) => {
  const id = String(req.params.id);
  const { handled } = z.object({ handled: z.boolean() }).parse(req.body);
  const before = await prisma.messageLog.findUnique({ where: { id }, select: { status: true, handledAt: true } });
  if (!before) throw notFound('Mensaje no encontrado.');
  if (before.status !== 'NOT_CONFIGURED') throw conflict('NOT_PENDING', 'Solo se marcan los mensajes que quedaron sin enviar.');
  const item = await prisma.messageLog.update({ where: { id }, data: handled ? { handledAt: new Date(), handledById: req.user!.id } : { handledAt: null, handledById: null } });
  await audit(req, { action: handled ? 'message.handled' : 'message.unhandled', entity: 'MessageLog', entityId: id });
  res.json({ item: serialize(item) });
});

/* ───────────── Notificaciones internas ───────────── */
export const notificationsRouter = Router();

/** Las notificaciones van a una persona o a un rol. Administración y gerencia ven las de todos los roles. */
function visibleTo(user: { id: string; role: string }): Prisma.NotificationWhereInput {
  const seesAll = user.role === 'ADMIN' || user.role === 'MANAGER';
  return { OR: [{ userId: user.id }, seesAll ? { userId: null, roleKey: { not: null } } : { userId: null, roleKey: user.role }] };
}
const unreadFor = (userId: string): Prisma.NotificationWhereInput => ({ OR: [{ userId, readAt: null }, { userId: null, reads: { none: { userId } } }] });

notificationsRouter.get('/', async (req, res) => {
  const u = req.user!;
  const { unread } = z.object({ unread: z.enum(['true']).optional() }).parse(req.query);
  const base = visibleTo(u);
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: unread ? { AND: [base, unreadFor(u.id)] } : base,
      include: { reads: { where: { userId: u.id }, select: { readAt: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    prisma.notification.count({ where: { AND: [base, unreadFor(u.id)] } }),
  ]);
  res.json(
    serialize({
      unreadCount,
      items: items.map(({ reads, ...n }) => ({ ...n, read: n.userId ? !!n.readAt : reads.length > 0 })),
    }),
  );
});

async function markRead(userId: string, ids: string[]) {
  if (!ids.length) return;
  await prisma.notification.updateMany({ where: { id: { in: ids }, userId, readAt: null }, data: { readAt: new Date() } });
  const roleOnes = await prisma.notification.findMany({ where: { id: { in: ids }, userId: null }, select: { id: true } });
  if (roleOnes.length) await prisma.notificationRead.createMany({ data: roleOnes.map((n) => ({ notificationId: n.id, userId })), skipDuplicates: true });
}

notificationsRouter.post('/:id/read', async (req, res) => {
  const u = req.user!;
  const n = await prisma.notification.findFirst({ where: { AND: [{ id: String(req.params.id) }, visibleTo(u)] }, select: { id: true } });
  if (!n) throw notFound();
  await markRead(u.id, [n.id]);
  res.status(204).end();
});

notificationsRouter.post('/read-all', async (req, res) => {
  const u = req.user!;
  const ids = await prisma.notification.findMany({ where: { AND: [visibleTo(u), unreadFor(u.id)] }, select: { id: true }, take: 1000 });
  await markRead(u.id, ids.map((n) => n.id));
  res.status(204).end();
});
