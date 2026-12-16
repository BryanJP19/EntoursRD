import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db';
import { formLimiter } from '../../middleware/rateLimit';
import { audit } from '../../lib/audit';
import { badRequest } from '../../lib/errors';
import { verifyUnsubscribeToken } from '../../lib/unsubscribe';

/** Baja de comunicaciones de marketing desde el enlace que acompaña cada campaña. */
export const unsubscribeRouter = Router();

unsubscribeRouter.post('/', formLimiter, async (req, res) => {
  const { token } = z.object({ token: z.string().min(10).max(120) }).parse(req.body);
  const id = verifyUnsubscribeToken(token);
  const customer = id ? await prisma.customer.findUnique({ where: { id }, select: { id: true, unsubscribedAt: true, marketingConsent: true } }) : null;
  if (!customer) throw badRequest('El enlace de baja no es válido. Escríbenos por WhatsApp y te damos de baja.');
  if (!customer.unsubscribedAt || customer.marketingConsent) {
    await prisma.customer.update({ where: { id: customer.id }, data: { marketingConsent: false, unsubscribedAt: new Date() } });
    await audit(req, { action: 'unsubscribe', entity: 'Customer', entityId: customer.id, before: { marketingConsent: customer.marketingConsent }, after: { marketingConsent: false, via: 'enlace de baja' } });
  }
  res.json({ message: 'Listo. No te enviaremos más promociones. Seguirás recibiendo los mensajes de tus reservas.' });
});
