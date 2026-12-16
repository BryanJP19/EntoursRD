import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { prisma } from './db';
import { startScheduler } from './automations/runner';

const server = createApp().listen(config.PORT, () => logger.info(`API EntoursRD escuchando en http://localhost:${config.PORT}`));

const stopScheduler = startScheduler();

const shutdown = async () => {
  stopScheduler();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
