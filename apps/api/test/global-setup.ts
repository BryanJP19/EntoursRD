import { execSync } from 'node:child_process';

/** Aplica las migraciones y el seed base (roles/permisos) en la base de datos de pruebas. */
export default function setup() {
  const env = {
    ...process.env,
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://entours:entours@localhost:5432/entours_test?schema=public',
    SEED_DEMO_DATA: 'false',
    SEED_ADMIN_EMAIL: '',
  };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });
}
