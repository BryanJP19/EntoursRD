import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { prisma } from './db';

const server = createApp().listen(config.PORT, () => logger.info(`API EntoursRD escuchando en http://localhost:${config.PORT}`));

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
