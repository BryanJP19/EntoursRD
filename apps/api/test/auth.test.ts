import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { api, resetDb } from './helpers';

beforeEach(resetDb);

const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const raw = res.headers['set-cookie'] as string[] | undefined;
  return raw?.find((c) => c.startsWith('entours_rt='))?.split(';')[0];
};

describe('Autenticación', () => {
  it('registra, guarda la contraseña cifrada y crea la ficha de cliente', async () => {
    const res = await api().post('/api/auth/register').send({ firstName: 'María', lastName: 'Gómez', email: 'Maria@Example.com', password: 'Aventura-2027' });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'maria@example.com' }, include: { customer: true } });
    expect(user.passwordHash).not.toContain('Aventura');
    expect(user.customer).not.toBeNull();
    const cookie = cookieOf(res)!;
    expect(res.headers['set-cookie']![0]).toMatch(/HttpOnly/);
    expect(cookie).toBeTruthy();
  });

  it('rechaza contraseñas débiles', async () => {
    const res = await api().post('/api/auth/register').send({ firstName: 'Ana', lastName: 'Ruiz', email: 'a@example.com', password: '123' });
    expect(res.status).toBe(400);
  });

  it('rota el refresh token y detecta su reutilización', async () => {
    const reg = await api().post('/api/auth/register').send({ firstName: 'Pedro', lastName: 'Lora', email: 'p@example.com', password: 'Aventura-2027' });
    const c1 = cookieOf(reg)!;
    const r1 = await api().post('/api/auth/refresh').set('Cookie', c1);
    expect(r1.status).toBe(200);
    const c2 = cookieOf(r1)!;
    expect(c2).not.toBe(c1);
    const reuse = await api().post('/api/auth/refresh').set('Cookie', c1);
    expect(reuse.status).toBe(401);
    // Tras detectar reutilización, todas las sesiones quedan revocadas.
    expect((await api().post('/api/auth/refresh').set('Cookie', c2)).status).toBe(401);
  });

  it('bloquea la cuenta tras 5 intentos fallidos', async () => {
    await api().post('/api/auth/register').send({ firstName: 'Rosa', lastName: 'Peña', email: 'r@example.com', password: 'Aventura-2027' });
    for (let i = 0; i < 5; i++) await api().post('/api/auth/login').send({ email: 'r@example.com', password: 'incorrecta' });
    const res = await api().post('/api/auth/login').send({ email: 'r@example.com', password: 'Aventura-2027' });
    expect(res.status).toBe(423);
  });

  it('recupera la contraseña con un token de un solo uso', async () => {
    await api().post('/api/auth/register').send({ firstName: 'Juan', lastName: 'Mota', email: 'j@example.com', password: 'Aventura-2027' });
    const forgot = await api().post('/api/auth/forgot-password').send({ email: 'j@example.com' });
    const token = forgot.body.testToken;
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'NuevaClave-2027' })).status).toBe(200);
    expect((await api().post('/api/auth/reset-password').send({ token, password: 'OtraClave-2027' })).status).toBe(400);
    expect((await api().post('/api/auth/login').send({ email: 'j@example.com', password: 'NuevaClave-2027' })).status).toBe(200);
    const unknown = await api().post('/api/auth/forgot-password').send({ email: 'nadie@example.com' });
    expect(unknown.status).toBe(200);
  });
});
