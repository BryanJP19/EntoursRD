import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { prisma } from './db';
import { runAutomations } from './automations/runner';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './lib/errors';
import { apiLimiter } from './middleware/rateLimit';
import { requireAuth } from './middleware/auth';
import { authRouter } from './modules/auth/routes';
import { catalogRouter } from './modules/catalog/routes';
import { bookingsRouter } from './modules/bookings/routes';
import { leadsRouter } from './modules/leads/routes';
import { adminBookingsRouter } from './modules/admin/bookings';
import { adminToursRouter } from './modules/admin/tours';
import { dashboardRouter } from './modules/admin/dashboard';
import { financeRouter } from './modules/admin/finance';
import { employeesRouter, operationsRouter, suppliersRouter, vehiclesRouter } from './modules/admin/operations';
import { documentsRouter } from './modules/admin/documents';
import { auditRouter, usersRouter } from './modules/admin/users';
import { searchRouter } from './modules/admin/search';
import { customersRouter } from './modules/admin/customers';
import { crmRouter } from './modules/admin/crm';
import { campaignsRouter } from './modules/admin/campaigns';
import { unsubscribeRouter } from './modules/public/unsubscribe';
import { automationsRouter, messagesRouter, notificationsRouter } from './modules/admin/automations';
import { reportsRouter } from './modules/admin/reports';
import { reviewsRouter } from './modules/admin/reviews';
import { accountRouter } from './modules/account/routes';
import { seoRouter } from './modules/seo/routes';
import { PAYMENT_METHODS } from '@entours/shared';
import { onlineMethodAvailable } from './integrations/payments';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  if (!config.isTest) {
    app.use(
      pinoHttp({
        logger,
        serializers: { req: (r) => ({ method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
      }),
    );
  }

  // Para el monitoreo del hosting: 503 si la base de datos no responde.
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false, error: { code: 'DB_UNAVAILABLE', message: 'Base de datos no disponible' } });
    }
  });
  // Vercel Cron (sin servidor permanente): ejecuta las automatizaciones. Exige el secreto CRON_SECRET.
  app.get('/api/cron/automations', async (req, res) => {
    if (!config.CRON_SECRET || req.headers.authorization !== `Bearer ${config.CRON_SECRET}`) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'No autorizado.' } });
      return;
    }
    if (!config.AUTOMATIONS_ENABLED) {
      res.json({ skipped: 'Automatizaciones desactivadas (AUTOMATIONS_ENABLED=false).' });
      return;
    }
    res.json(await runAutomations('schedule'));
  });
  app.use(seoRouter);

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api', bookingsRouter);
  app.use('/api', leadsRouter);
  app.use('/api/unsubscribe', unsubscribeRouter);
  app.use('/api/account', accountRouter);
  app.get('/api/payment-methods', (_req, res) => {
    res.json({
      items: Object.entries(PAYMENT_METHODS)
        .filter(([key]) => key !== 'OTHER')
        .map(([key, m]) => ({ key, label: m.label, available: onlineMethodAvailable(key) })),
    });
  });
  // Panel interno: toda ruta exige sesión y cada endpoint su permiso.
  const admin = express.Router();
  admin.use(requireAuth);
  admin.use('/bookings', adminBookingsRouter);
  admin.use('/tours', adminToursRouter);
  admin.use('/dashboard', dashboardRouter);
  admin.use('/finance', financeRouter);
  admin.use('/suppliers', suppliersRouter);
  admin.use('/vehicles', vehiclesRouter);
  admin.use('/employees', employeesRouter);
  admin.use('/operations', operationsRouter);
  admin.use('/documents', documentsRouter);
  admin.use('/users', usersRouter);
  admin.use('/audit', auditRouter);
  admin.use('/search', searchRouter);
  admin.use('/customers', customersRouter);
  admin.use('/crm', crmRouter);
  admin.use('/campaigns', campaignsRouter);
  admin.use('/automations', automationsRouter);
  admin.use('/messages', messagesRouter);
  admin.use('/notifications', notificationsRouter);
  admin.use('/reports', reportsRouter);
  admin.use('/reviews', reviewsRouter);
  app.use('/api/admin', admin);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
