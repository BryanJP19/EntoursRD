import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError, z } from 'zod';
import { logger } from './logger';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Debes iniciar sesión.') => new HttpError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'No tienes permiso para esta acción.') => new HttpError(403, 'FORBIDDEN', message);
export const notFound = (message = 'No encontrado.') => new HttpError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string, details?: unknown) => new HttpError(409, code, message, details);

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound('Ruta no encontrada.'));

/** Respuestas de error uniformes. Nunca filtra detalles internos al cliente. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los datos enviados.', fields: z.flattenError(err).fieldErrors } });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({ error: { code: 'DUPLICATE', message: 'Ya existe un registro con esos datos.' } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
    res.status(400).json({ error: { code: 'INVALID_REFERENCE', message: 'Uno de los registros relacionados no existe o está en uso.' } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No encontrado.' } });
    return;
  }
  if (err?.name === 'MulterError') {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'El archivo supera el tamaño máximo permitido.' : 'No se pudo procesar el archivo.';
    res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'JSON inválido.' } });
    return;
  }
  logger.error({ err, path: req.path }, 'Error no controlado');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Ocurrió un error inesperado. Intenta de nuevo.' } });
};
