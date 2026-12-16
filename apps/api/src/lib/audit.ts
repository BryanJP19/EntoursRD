import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../db';
import { serialize } from './serialize';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** Usuario que actúa, si aún no está en req.user (p. ej. durante el login). */
  userId?: string;
}

/** Registra una operación en la bitácora de auditoría. Usa la transacción si se le pasa. */
export async function audit(req: Request | null, entry: AuditEntry, tx: Tx | typeof prisma = prisma) {
  await tx.auditLog.create({
    data: {
      userId: entry.userId ?? req?.user?.id ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      before: entry.before === undefined ? undefined : (serialize(entry.before) as Prisma.InputJsonValue),
      after: entry.after === undefined ? undefined : (serialize(entry.after) as Prisma.InputJsonValue),
      ip: req?.ip ?? null,
      userAgent: req?.get('user-agent')?.slice(0, 300) ?? null,
    },
  });
}
