import type { RequestHandler } from 'express';
import type { Permission } from '@entours/shared';
import { prisma } from '../db';
import { forbidden, unauthorized } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  permissions: Set<string>;
  customerId: string | null;
  employeeId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      customer: { select: { id: true } },
      employee: { select: { id: true } },
    },
  });
  if (!user || !user.isActive) return null;
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role.key,
    permissions: new Set(user.role.permissions.map((rp) => rp.permission.key)),
    customerId: user.customer?.id ?? null,
    employeeId: user.employee?.id ?? null,
  };
}

/** Lee el token Bearer si existe. No falla si no hay sesión. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) {
    const payload = verifyAccessToken(header.slice(7));
    if (payload) req.user = (await loadAuthUser(payload.sub)) ?? undefined;
  }
  next();
};

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.get('authorization');
  const payload = header?.startsWith('Bearer ') ? verifyAccessToken(header.slice(7)) : null;
  if (!payload) return next(unauthorized());
  const user = await loadAuthUser(payload.sub);
  if (!user) return next(unauthorized('Tu sesión ya no es válida.'));
  req.user = user;
  next();
};

/** Exige uno de los permisos indicados. Usar siempre después de requireAuth. */
export const requirePermission =
  (...perms: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!perms.some((p) => req.user!.permissions.has(p))) return next(forbidden());
    next();
  };
