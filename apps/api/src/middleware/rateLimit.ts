import { rateLimit } from 'express-rate-limit';
import { config } from '../config';

const make = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit: config.isTest ? 10_000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message } },
  });

export const apiLimiter = make(60_000, 300, 'Demasiadas solicitudes. Espera un momento.');
export const authLimiter = make(15 * 60_000, 20, 'Demasiados intentos. Intenta de nuevo en unos minutos.');
export const formLimiter = make(60 * 60_000, 30, 'Has enviado demasiados formularios. Intenta más tarde.');
