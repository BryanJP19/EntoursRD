import { prisma, type Tx } from '../db';

/** Notificación interna para el equipo, dirigida a un rol. */
export async function notifyRole(
  roleKey: string,
  n: { type: string; title: string; body: string; link?: string },
  tx: Tx | typeof prisma = prisma,
) {
  await tx.notification.create({ data: { roleKey, ...n } });
}
