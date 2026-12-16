import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Permission } from '@entours/shared';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { notFound } from '../../lib/errors';

// Delegado de Prisma con las operaciones que usa el CRUD genérico.
interface Delegate {
  count(args: { where: unknown }): Promise<number>;
  findMany(args: unknown): Promise<unknown[]>;
  findUnique(args: unknown): Promise<unknown>;
  create(args: unknown): Promise<{ id: string }>;
  update(args: unknown): Promise<{ id: string }>;
}

export const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export interface CrudOptions<S extends z.ZodTypeAny> {
  entity: string;
  model: Delegate;
  read: Permission;
  write: Permission;
  schema: S;
  searchFields: string[];
  orderBy: unknown;
  include?: unknown;
  /** Filtros adicionales a partir del query string (status, type...). */
  filters?: (query: Request['query']) => Record<string, unknown>;
  toData?: (input: z.output<S>) => Record<string, unknown>;
}

/**
 * CRUD reutilizable para catálogos internos simples (proveedores, vehículos, personal).
 * No expone DELETE: los registros se desactivan para conservar el historial.
 */
export function crudRouter<S extends z.ZodTypeAny>(o: CrudOptions<S>) {
  const r = Router();
  const toData = o.toData ?? ((x: z.output<S>) => x as Record<string, unknown>);

  r.get('/', requirePermission(o.read), async (req, res) => {
    const q = listQuery.parse(req.query);
    const where = {
      ...(o.filters?.(req.query) ?? {}),
      ...(q.q ? { OR: o.searchFields.map((f) => ({ [f]: { contains: q.q, mode: 'insensitive' } })) } : {}),
    };
    const [total, items] = await Promise.all([
      o.model.count({ where }),
      o.model.findMany({ where, orderBy: o.orderBy, include: o.include, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items) });
  });

  r.get('/:id', requirePermission(o.read), async (req, res) => {
    const item = await o.model.findUnique({ where: { id: String(req.params.id) }, include: o.include });
    if (!item) throw notFound();
    res.json({ item: serialize(item) });
  });

  r.post('/', requirePermission(o.write), async (req, res) => {
    const data = toData(o.schema.parse(req.body));
    const item = await o.model.create({ data, include: o.include });
    await audit(req, { action: 'create', entity: o.entity, entityId: item.id, after: data });
    res.status(201).json({ item: serialize(item) });
  });

  r.put('/:id', requirePermission(o.write), async (req, res) => {
    const id = String(req.params.id);
    const before = await o.model.findUnique({ where: { id } });
    if (!before) throw notFound();
    const data = toData(o.schema.parse(req.body));
    const item = await o.model.update({ where: { id }, data, include: o.include });
    await audit(req, { action: 'update', entity: o.entity, entityId: id, before, after: data });
    res.json({ item: serialize(item) });
  });

  return r;
}
