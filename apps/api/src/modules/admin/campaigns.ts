import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { CAMPAIGN_STATUS, campaignInputSchema, campaignStatusSchema, couponInputSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { notFound } from '../../lib/errors';
import { unsubscribeUrl } from '../../lib/unsubscribe';
import { channelConfigured } from '../../integrations/messaging';
import { listQuery } from './crud';
import { isoDay } from './metrics';

/**
 * Campañas de marketing.
 * - La audiencia solo incluye clientes con consentimiento vigente (sin baja) y nunca datos de demostración.
 * - El correo y WhatsApp aún no están conectados: el sistema no envía nada. Se puede exportar
 *   la audiencia (con su enlace de baja) para un envío manual, y el canje de cupones mide resultados.
 */
export const campaignsRouter = Router();
const read = requirePermission('marketing.read');
const write = requirePermission('marketing.write');

type CampaignTarget = { targetSegment: string | null; destinationId: string | null; channel: string };

/** Filtro de audiencia. `eligible` añade las reglas de consentimiento y canal. */
function audienceWhere(c: CampaignTarget, eligible: boolean): Prisma.CustomerWhereInput {
  return {
    isDemo: false,
    ...(c.targetSegment ? { segment: c.targetSegment as never } : {}),
    ...(c.destinationId ? { bookings: { some: { status: { not: 'CANCELLED' }, tourDate: { tour: { destinationId: c.destinationId } } } } } : {}),
    ...(eligible ? { marketingConsent: true, unsubscribedAt: null, ...(c.channel === 'WHATSAPP' ? { phone: { not: '' } } : {}) } : {}),
  };
}

async function audience(c: CampaignTarget) {
  const [target, eligible] = await Promise.all([prisma.customer.count({ where: audienceWhere(c, false) }), prisma.customer.count({ where: audienceWhere(c, true) })]);
  return { target, eligible, excluded: target - eligible };
}

/** Reservas hechas con cupones de la campaña (las canceladas no cuentan). */
async function results(campaignIds: string[]) {
  if (!campaignIds.length) return new Map<string, { bookings: number; gross: number; collected: number }>();
  const rows = await prisma.booking.findMany({
    where: { status: { not: 'CANCELLED' }, coupon: { campaignId: { in: campaignIds } } },
    select: { total: true, amountPaid: true, coupon: { select: { campaignId: true } } },
  });
  const m = new Map<string, { bookings: number; gross: number; collected: number }>();
  for (const r of rows) {
    const k = r.coupon!.campaignId!;
    const v = m.get(k) ?? { bookings: 0, gross: 0, collected: 0 };
    v.bookings += 1;
    v.gross += Number(r.total);
    v.collected += Number(r.amountPaid);
    m.set(k, v);
  }
  return m;
}

const toData = (i: z.infer<typeof campaignInputSchema>) => ({ ...i, startsAt: i.startsAt ? isoDay(i.startsAt) : null, endsAt: i.endsAt ? isoDay(i.endsAt) : null });

campaignsRouter.get('/', read, async (req, res) => {
  const q = listQuery.extend({ status: z.enum(Object.keys(CAMPAIGN_STATUS) as [string, ...string[]]).optional() }).parse(req.query);
  const where: Prisma.CampaignWhereInput = { ...(q.status ? { status: q.status as never } : {}), ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}) };
  const [total, items] = await Promise.all([
    prisma.campaign.count({ where }),
    prisma.campaign.findMany({ where, include: { destination: { select: { name: true } }, _count: { select: { coupons: true } } }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  const r = await results(items.map((c) => c.id));
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items.map((c) => ({ ...c, results: r.get(c.id) ?? { bookings: 0, gross: 0, collected: 0 } }))) });
});

campaignsRouter.get('/:id', read, async (req, res) => {
  const c = await prisma.campaign.findUnique({ where: { id: String(req.params.id) }, include: { destination: { select: { id: true, name: true } }, coupons: { include: { tour: { select: { name: true } } }, orderBy: { createdAt: 'desc' } } } });
  if (!c) throw notFound('Campaña no encontrada.');
  const [aud, r] = await Promise.all([audience(c), results([c.id])]);
  res.json(
    serialize({
      item: c,
      audience: aud,
      results: r.get(c.id) ?? { bookings: 0, gross: 0, collected: 0 },
      channelConnected: c.channel === 'EMAIL' || c.channel === 'WHATSAPP' ? channelConfigured(c.channel) : false,
    }),
  );
});

/** Vista previa de audiencia mientras se edita el formulario. */
campaignsRouter.get('/audience/preview', read, async (req, res) => {
  const q = z.object({ targetSegment: z.string().max(20).optional(), destinationId: z.string().max(40).optional(), channel: z.enum(['EMAIL', 'WHATSAPP']).default('EMAIL') }).parse(req.query);
  res.json(await audience({ targetSegment: q.targetSegment || null, destinationId: q.destinationId || null, channel: q.channel }));
});

campaignsRouter.post('/', write, async (req, res) => {
  const data = toData(campaignInputSchema.parse(req.body));
  const item = await prisma.campaign.create({ data });
  await audit(req, { action: 'create', entity: 'Campaign', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

campaignsRouter.put('/:id', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.campaign.findUnique({ where: { id } });
  if (!before) throw notFound('Campaña no encontrada.');
  const data = toData(campaignInputSchema.parse(req.body));
  const item = await prisma.campaign.update({ where: { id }, data });
  await audit(req, { action: 'update', entity: 'Campaign', entityId: id, before, after: data });
  res.json({ item: serialize(item) });
});

campaignsRouter.patch('/:id/status', write, async (req, res) => {
  const id = String(req.params.id);
  const before = await prisma.campaign.findUnique({ where: { id }, select: { status: true } });
  if (!before) throw notFound('Campaña no encontrada.');
  const { status } = campaignStatusSchema.parse(req.body);
  const item = await prisma.campaign.update({ where: { id }, data: { status } });
  // Al terminar o pausar la campaña, sus cupones dejan de aceptarse.
  if (status === 'FINISHED' || status === 'PAUSED') await prisma.coupon.updateMany({ where: { campaignId: id }, data: { isActive: false } });
  await audit(req, { action: 'status', entity: 'Campaign', entityId: id, before, after: { status } });
  res.json({ item: serialize(item) });
});

/** CSV con la audiencia elegible (solo con consentimiento) y el enlace de baja de cada persona. */
campaignsRouter.get('/:id/audience.csv', write, async (req, res) => {
  const c = await prisma.campaign.findUnique({ where: { id: String(req.params.id) } });
  if (!c) throw notFound('Campaña no encontrada.');
  const rows = await prisma.customer.findMany({ where: audienceWhere(c, true), select: { id: true, firstName: true, lastName: true, email: true, phone: true, segment: true, consentAt: true }, orderBy: { lastName: 'asc' }, take: 50_000 });
  // Evita inyección de fórmulas al abrir el CSV en Excel/Sheets.
  const cell = (v: unknown) => {
    let s = v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [['nombre', 'apellido', 'correo', 'telefono', 'segmento', 'consentimiento_desde', 'enlace_baja'].join(',')];
  for (const r of rows) lines.push([r.firstName, r.lastName, r.email, r.phone, r.segment, r.consentAt, unsubscribeUrl(r.id)].map(cell).join(','));
  await audit(req, { action: 'audience.export', entity: 'Campaign', entityId: c.id, after: { rows: rows.length } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="audiencia-${c.id}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send('﻿' + lines.join('\r\n'));
});

// ───────────── Cupones de la campaña ─────────────
campaignsRouter.post('/:id/coupons', write, async (req, res) => {
  const id = String(req.params.id);
  const c = await prisma.campaign.findUnique({ where: { id }, select: { id: true, endsAt: true, startsAt: true } });
  if (!c) throw notFound('Campaña no encontrada.');
  const input = couponInputSchema.parse(req.body);
  const item = await prisma.coupon.create({
    data: {
      ...input,
      campaignId: id,
      validFrom: input.validFrom ? isoDay(input.validFrom) : c.startsAt,
      // validTo inclusivo: hasta el final de ese día.
      validTo: input.validTo ? new Date(isoDay(input.validTo).getTime() + 86_399_999) : c.endsAt ? new Date(c.endsAt.getTime() + 86_399_999) : null,
    },
  });
  await audit(req, { action: 'create', entity: 'Coupon', entityId: item.id, after: item });
  res.status(201).json({ item: serialize(item) });
});

campaignsRouter.patch('/coupons/:couponId', write, async (req, res) => {
  const id = String(req.params.couponId);
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  const before = await prisma.coupon.findUnique({ where: { id }, select: { isActive: true } });
  if (!before) throw notFound('Cupón no encontrado.');
  const item = await prisma.coupon.update({ where: { id }, data: { isActive } });
  await audit(req, { action: isActive ? 'activate' : 'deactivate', entity: 'Coupon', entityId: id, before, after: { isActive } });
  res.json({ item: serialize(item) });
});
