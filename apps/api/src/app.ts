import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { config } from './config';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './lib/errors';
import { apiLimiter } from './middleware/rateLimit';
import { requireAuth } from './middleware/auth';
import { authRouter } from './modules/auth/routes';
import { catalogRouter } from './modules/catalog/routes';
import { bookingsRouter } from './modules/bookings/routes';
import { leadsRouter } from './modules/leads/routes';
import { adminBookingsRouter } from './modules/admin/bookings';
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

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use(seoRouter);

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api', bookingsRouter);
  app.use('/api', leadsRouter);
  app.get('/api/payment-methods', (_req, res) => {
    res.json({
      items: Object.entries(PAYMENT_METHODS)
        .filter(([key]) => key !== 'OTHER')
        .map(([key, m]) => ({ key, label: m.label, available: onlineMethodAvailable(key) })),
    });
  });
  app.use('/api/admin/bookings', requireAuth, adminBookingsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
