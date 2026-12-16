import { Router } from 'express';
import { contactSchema } from '@entours/shared';
import { prisma } from '../../db';
import { formLimiter } from '../../middleware/rateLimit';
import { notifyRole } from '../../lib/notify';

export const leadsRouter = Router();

/** Formulario de contacto → prospecto en el CRM + notificación interna. */
leadsRouter.post('/contact', formLimiter, async (req, res) => {
  const input = contactSchema.parse(req.body);
  if (input.website) {
    // Bot: respondemos igual pero no guardamos nada.
    res.status(201).json({ message: 'Gracias, te responderemos pronto.' });
    return;
  }
  const lead = await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone || null,
        subject: input.subject || null,
        message: input.message,
        consent: input.consent ?? false,
        source: 'WEB',
      },
    });
    await tx.salesOpportunity.create({ data: { title: input.subject || `Consulta de ${input.name}`, leadId: lead.id, stage: 'NEW' } });
    await notifyRole('SALES', { type: 'lead.created', title: 'Nueva oportunidad comercial', body: `${input.name}: ${input.message.slice(0, 80)}`, link: `/admin/crm` }, tx);
    return lead;
  });
  res.status(201).json({ message: 'Gracias, te responderemos pronto.', id: lead.id });
});
