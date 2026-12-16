/** Moderación de opiniones: solo las aprobadas se muestran en la web. */
import { Router } from 'express';
import { z } from 'zod';
import { reviewModerationSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { audit } from '../../lib/audit';
import { notFound } from '../../lib/errors';
import { serialize } from '../../lib/serialize';

export const reviewsRouter = Router();

reviewsRouter.get('/', requirePermission('customers.read'), async (req, res) => {
  const q = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING'), page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
  const where = { status: q.status };
  const [total, items, pending] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * 25,
      take: 25,
      include: { tour: { select: { name: true, slug: true } }, customer: { select: { id: true, firstName: true, lastName: true } }, booking: { select: { code: true } } },
    }),
    prisma.review.count({ where: { status: 'PENDING' } }),
  ]);
  res.json(serialize({ total, page: q.page, pageSize: 25, items, pending }));
});

reviewsRouter.patch('/:id', requirePermission('customers.write'), async (req, res) => {
  const { status } = reviewModerationSchema.parse(req.body);
  const id = String(req.params.id);
  const before = await prisma.review.findUnique({ where: { id }, select: { status: true } });
  if (!before) throw notFound('Opinión no encontrada.');
  await prisma.$transaction(async (tx) => {
    await tx.review.update({ where: { id }, data: { status } });
    await audit(req, { action: 'review.moderate', entity: 'Review', entityId: id, before, after: { status } }, tx);
  });
  res.json({ status });
});
