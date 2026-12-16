import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PUBLIC_SITE_URL: z.string().url().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET debe tener al menos 16 caracteres'),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  AZUL_MERCHANT_ID: z.string().optional(),
  AZUL_AUTH_KEY: z.string().optional(),
  CARDNET_MERCHANT_ID: z.string().optional(),
  CARDNET_API_KEY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
  AUTOMATIONS_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  AUTOMATIONS_INTERVAL_MIN: z.coerce.number().int().min(1).max(1440).default(15),
  /** En Vercel: secreto con el que Vercel Cron llama a /api/cron/automations. */
  CRON_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(16).optional()),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Variables de entorno inválidas:', z.flattenError(parsed.error).fieldErrors);
  throw new Error('Configuración inválida. Revisa apps/api/.env (ver .env.example).');
}
if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_ACCESS_SECRET.startsWith('cambia-esto')) {
  throw new Error('JWT_ACCESS_SECRET usa el valor de ejemplo. Genera uno real antes de ir a producción.');
}

if (parsed.data.NODE_ENV === 'production') {
  const local = (u: string) => /localhost|127\.0\.0\.1/.test(u);
  if (local(parsed.data.PUBLIC_SITE_URL) || !parsed.data.PUBLIC_SITE_URL.startsWith('https://')) {
    throw new Error('PUBLIC_SITE_URL debe ser la dirección pública https:// del sitio en producción.');
  }
  if (parsed.data.CORS_ORIGINS.split(',').some((o) => local(o))) {
    throw new Error('CORS_ORIGINS no puede incluir localhost en producción.');
  }
  if (parsed.data.JWT_ACCESS_SECRET.length < 32) {
    throw new Error('JWT_ACCESS_SECRET debe tener al menos 32 caracteres en producción (openssl rand -hex 48).');
  }
}

export const config = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};
