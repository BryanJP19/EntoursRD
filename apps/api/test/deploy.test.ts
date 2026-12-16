import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { api } from './helpers';

describe('salud y configuración de producción', () => {
  it('/api/health comprueba la base de datos', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  /** Carga config.ts en un proceso aparte con las variables dadas y devuelve el error, si lo hay. */
  const loadConfig = (env: Record<string, string>) => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "await import('./src/config.ts')"], {
      env: { PATH: process.env.PATH ?? '', DATABASE_URL: 'postgresql://x@localhost/x', ...env },
      encoding: 'utf8',
    });
    return r.status === 0 ? null : r.stderr;
  };
  const prod = {
    NODE_ENV: 'production',
    PUBLIC_SITE_URL: 'https://entoursrd.com',
    CORS_ORIGINS: 'https://entoursrd.com',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
  };

  it('arranca con una configuración de producción válida', () => {
    expect(loadConfig(prod)).toBeNull();
  });

  it.each([
    ['secreto de ejemplo', { JWT_ACCESS_SECRET: 'cambia-esto-por-un-secreto-largo' }, 'JWT_ACCESS_SECRET'],
    ['secreto corto', { JWT_ACCESS_SECRET: 'x'.repeat(20) }, '32 caracteres'],
    ['sitio en localhost', { PUBLIC_SITE_URL: 'http://localhost:5173' }, 'PUBLIC_SITE_URL'],
    ['CORS con localhost', { CORS_ORIGINS: 'https://entoursrd.com,http://localhost:5173' }, 'CORS_ORIGINS'],
  ])('se niega a arrancar en producción con %s', (_n, override, msg) => {
    expect(loadConfig({ ...prod, ...override })).toContain(msg);
  });
});
