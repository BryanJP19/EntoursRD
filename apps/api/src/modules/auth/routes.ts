import { Router, type Response } from 'express';
import { changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '@entours/shared';
import { config } from '../../config';
import { authLimiter } from '../../middleware/rateLimit';
import { requireAuth } from '../../middleware/auth';
import * as auth from './service';

const COOKIE = 'entours_rt';

function setRefreshCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  });
}

const publicUser = (u: { id: string; email: string; firstName: string; lastName: string; role: { key: string } }) => ({
  id: u.id,
  email: u.email,
  firstName: u.firstName,
  lastName: u.lastName,
  role: u.role.key,
});

export const authRouter = Router();
// El límite estricto aplica solo a los endpoints que reciben credenciales; renovar sesión
// o consultar /me ocurre en cada carga del panel y queda bajo el límite general de la API.

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  const { user, accessToken, refreshToken } = await auth.register(req, { ...input, phone: input.phone || undefined });
  setRefreshCookie(res, refreshToken);
  res.status(201).json({ user: publicUser(user), accessToken });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const { user, accessToken, refreshToken } = await auth.login(req, email, password);
  setRefreshCookie(res, refreshToken);
  res.json({ user: publicUser(user), accessToken });
});

authRouter.post('/refresh', async (req, res) => {
  const { user, accessToken, refreshToken } = await auth.refresh(req, req.cookies?.[COOKIE]);
  setRefreshCookie(res, refreshToken);
  res.json({ user: publicUser(user), accessToken });
});

authRouter.post('/logout', async (req, res) => {
  await auth.logout(req.cookies?.[COOKIE]);
  res.clearCookie(COOKIE, { path: '/api/auth' });
  res.status(204).end();
});

authRouter.post('/forgot-password', authLimiter, async (req, res) => {
  const { email } = forgotPasswordSchema.parse(req.body);
  const testToken = await auth.forgotPassword(req, email);
  res.json({
    message: 'Si existe una cuenta con ese correo, recibirás un enlace para restablecer tu contraseña.',
    ...(config.isTest && testToken ? { testToken } : {}),
  });
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  const { token, password } = resetPasswordSchema.parse(req.body);
  await auth.resetPassword(req, token, password);
  res.json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
});

// Va bajo /api/auth porque la cookie de sesión solo viaja a esta ruta: así se conserva la sesión actual.
authRouter.post('/password', authLimiter, requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const ok = await auth.changePassword(req, req.user!.id, req.cookies?.[COOKIE], currentPassword, newPassword);
  if (!ok) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los datos enviados.', fields: { currentPassword: ['La contraseña actual no es correcta.'] } } });
    return;
  }
  res.json({ message: 'Contraseña actualizada. Cerramos tu sesión en los demás dispositivos.' });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const u = req.user!;
  res.json({
    user: { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, role: u.role, permissions: [...u.permissions] },
  });
});
