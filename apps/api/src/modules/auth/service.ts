import bcrypt from 'bcryptjs';
import type { Request } from 'express';
import { prisma } from '../../db';
import { config } from '../../config';
import { audit } from '../../lib/audit';
import { HttpError, conflict, unauthorized } from '../../lib/errors';
import { randomToken, referralCode, sha256 } from '../../lib/codes';
import { signAccessToken } from '../../lib/tokens';
import { send } from '../../integrations/messaging';

const BCRYPT_ROUNDS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export const hashPassword = (pw: string) => bcrypt.hash(pw, BCRYPT_ROUNDS);

async function createSession(req: Request, userId: string) {
  const refreshToken = randomToken();
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(refreshToken),
      userAgent: req.get('user-agent')?.slice(0, 300),
      ip: req.ip,
      expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });
  return { refreshToken, session };
}

async function issueTokens(req: Request, user: { id: string; role: { key: string } }) {
  const { refreshToken } = await createSession(req, user.id);
  return { accessToken: signAccessToken({ sub: user.id, role: user.role.key }), refreshToken };
}

export async function register(
  req: Request,
  input: { firstName: string; lastName: string; email: string; phone?: string; password: string; marketingConsent: boolean },
) {
  const exists = await prisma.user.findUnique({ where: { email: input.email } });
  if (exists) throw conflict('EMAIL_TAKEN', 'Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.');
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' } });
  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, passwordHash, firstName: input.firstName, lastName: input.lastName, phone: input.phone || null, roleId: role.id },
      include: { role: true },
    });
    // Si ya reservó antes como invitado, se vincula su ficha de cliente existente.
    const existing = await tx.customer.findUnique({ where: { email: input.email } });
    if (existing && !existing.userId) {
      await tx.customer.update({ where: { id: existing.id }, data: { userId: user.id } });
    } else if (!existing) {
      await tx.customer.create({
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone || '',
          referralCode: referralCode(),
          marketingConsent: input.marketingConsent,
          consentAt: input.marketingConsent ? new Date() : null,
          consentSource: input.marketingConsent ? 'Casilla marcada al crear la cuenta' : null,
          userId: user.id,
        },
      });
    }
    await audit(req, { action: 'user.register', entity: 'User', entityId: user.id }, tx);
    return user;
  });
  return { user, ...(await issueTokens(req, user)) };
}

export async function login(req: Request, email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email }, include: { role: true } });
  // Mismo mensaje para correo inexistente y contraseña incorrecta (no revela cuentas).
  const invalid = unauthorized('Correo o contraseña incorrectos.');
  if (!user || !user.isActive) {
    await bcrypt.compare(password, '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
    throw invalid;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new HttpError(423, 'LOCKED', 'Cuenta bloqueada temporalmente por intentos fallidos. Intenta en unos minutos.');
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: failed >= MAX_FAILED ? 0 : failed,
        lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
      },
    });
    await audit(req, { action: 'auth.login_failed', entity: 'User', entityId: user.id });
    throw invalid;
  }
  await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await audit(req, { action: 'auth.login', entity: 'User', entityId: user.id, userId: user.id });
  return { user, ...(await issueTokens(req, user)) };
}

/** Rota el refresh token. Si se presenta uno ya usado, se revocan todas las sesiones (posible robo). */
export async function refresh(req: Request, token: string | undefined) {
  if (!token) throw unauthorized('Sesión expirada.');
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { role: true } } } });
  if (!session) throw unauthorized('Sesión expirada.');
  if (session.revokedAt) {
    await prisma.session.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req, { action: 'auth.refresh_reuse_detected', entity: 'User', entityId: session.userId });
    throw unauthorized('Sesión expirada.');
  }
  if (session.expiresAt < new Date() || !session.user.isActive) throw unauthorized('Sesión expirada.');
  const next = await createSession(req, session.userId);
  await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date(), replacedBy: next.session.id } });
  return {
    user: session.user,
    accessToken: signAccessToken({ sub: session.userId, role: session.user.role.key }),
    refreshToken: next.refreshToken,
  };
}

/** Cambia la contraseña de la sesión actual y cierra las demás sesiones abiertas. */
export async function changePassword(req: Request, userId: string, currentToken: string | undefined, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) return false;
  const keep = currentToken ? sha256(currentToken) : null;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
    await tx.session.updateMany({ where: { userId, revokedAt: null, ...(keep ? { tokenHash: { not: keep } } : {}) }, data: { revokedAt: new Date() } });
    await audit(req, { action: 'auth.password_change', entity: 'User', entityId: userId }, tx);
  });
  return true;
}

export async function logout(token: string | undefined) {
  if (!token) return;
  await prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function forgotPassword(req: Request, email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return; // respuesta idéntica exista o no la cuenta
  const token = randomToken();
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60 * 60_000) },
  });
  await audit(req, { action: 'auth.password_reset_requested', entity: 'User', entityId: user.id });
  await send({
    channel: 'EMAIL',
    to: user.email,
    templateKey: 'password_reset',
    variables: { name: user.firstName, link: `${config.PUBLIC_SITE_URL}/restablecer?token=${token}` },
    sensitive: true,
  });
  return config.isTest ? token : undefined;
}

export async function resetPassword(req: Request, token: string, password: string) {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw new HttpError(400, 'INVALID_TOKEN', 'El enlace no es válido o ya expiró. Solicita uno nuevo.');
  }
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await audit(req, { action: 'auth.password_reset', entity: 'User', entityId: record.userId });
}
