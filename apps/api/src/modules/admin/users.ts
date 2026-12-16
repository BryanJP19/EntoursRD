import { Router } from 'express';
import { z } from 'zod';
import { userCreateSchema, userUpdateSchema } from '@entours/shared';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, notFound } from '../../lib/errors';
import { hashPassword } from '../auth/service';
import { listQuery } from './crud';

/** Usuarios internos y roles. Solo para quien tiene users.manage. */
export const usersRouter = Router();
usersRouter.use(requirePermission('users.manage'));

const userSelect = { id: true, email: true, firstName: true, lastName: true, isActive: true, lastLoginAt: true, createdAt: true, role: { select: { key: true, name: true } } } as const;

usersRouter.get('/', async (req, res) => {
  const q = listQuery.extend({ includeCustomers: z.enum(['true', 'false']).default('false') }).parse(req.query);
  const where = {
    ...(q.includeCustomers === 'false' ? { role: { key: { not: 'CUSTOMER' } } } : {}),
    ...(q.q ? { OR: [{ email: { contains: q.q, mode: 'insensitive' as const } }, { lastName: { contains: q.q, mode: 'insensitive' as const } }] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, select: userSelect, orderBy: { createdAt: 'asc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});

usersRouter.post('/', async (req, res) => {
  const input = userCreateSchema.parse(req.body);
  const role = await prisma.role.findUniqueOrThrow({ where: { key: input.role } });
  const user = await prisma.user.create({
    data: { email: input.email, firstName: input.firstName, lastName: input.lastName, passwordHash: await hashPassword(input.password), roleId: role.id },
    select: userSelect,
  });
  await audit(req, { action: 'create', entity: 'user', entityId: user.id, after: { email: user.email, role: input.role } });
  res.status(201).json({ item: serialize(user) });
});

usersRouter.patch('/:id', async (req, res) => {
  const id = String(req.params.id);
  const input = userUpdateSchema.parse(req.body);
  const before = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!before) throw notFound();
  if (id === req.user!.id && (input.isActive === false || (input.role && input.role !== before.role.key))) {
    throw badRequest('No puedes desactivar ni cambiar el rol de tu propia cuenta.');
  }
  if (before.role.key === 'ADMIN' && ((input.role && input.role !== 'ADMIN') || input.isActive === false)) {
    const admins = await prisma.user.count({ where: { isActive: true, role: { key: 'ADMIN' } } });
    if (admins <= 1) throw badRequest('Debe quedar al menos un administrador activo.');
  }
  const roleId = input.role ? (await prisma.role.findUniqueOrThrow({ where: { key: input.role } })).id : undefined;
  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id }, data: { ...(roleId ? { roleId } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) }, select: userSelect });
    // Cambiar rol o desactivar corta las sesiones abiertas para que el cambio aplique de inmediato.
    if (roleId || input.isActive === false) await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return u;
  });
  await audit(req, { action: 'update', entity: 'user', entityId: id, before: { role: before.role.key, isActive: before.isActive }, after: input });
  res.json({ item: serialize(user) });
});

/** Bitácora de auditoría (solo lectura). */
export const auditRouter = Router();
auditRouter.get('/', requirePermission('audit.read'), async (req, res) => {
  const q = listQuery.extend({ entity: z.string().max(40).optional(), entityId: z.string().max(40).optional() }).parse(req.query);
  const where = { ...(q.entity ? { entity: q.entity } : {}), ...(q.entityId ? { entityId: q.entityId } : {}) };
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { user: { select: { firstName: true, lastName: true, email: true } } } }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
});
