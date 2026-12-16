import { Router } from 'express';
import multer from 'multer';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { config } from '../../config';
import { prisma } from '../../db';
import { requirePermission } from '../../middleware/auth';
import { serialize } from '../../lib/serialize';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { listQuery } from './crud';

/**
 * Repositorio de documentos (contratos, comprobantes, facturas…).
 * Los archivos se guardan fuera de la carpeta pública con un nombre aleatorio
 * y solo se descargan con sesión y permiso documents.read.
 */
export const documentsRouter = Router();
const root = path.resolve(config.UPLOAD_DIR);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });

export const DOCUMENT_CATEGORIES = ['Contrato', 'Comprobante', 'Factura', 'Autorización', 'Formulario', 'Otro'] as const;

/** Detecta el tipo real por la firma del archivo (no confía en la extensión ni en el navegador). */
function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

const metaSchema = z.object({
  title: z.string().trim().min(2).max(150),
  category: z.enum(DOCUMENT_CATEGORIES),
  entityType: z.enum(['supplier', 'vehicle', 'employee', 'tour', 'booking', 'expense', 'supplier_invoice']).optional().or(z.literal('').transform(() => undefined)),
  entityId: z.string().max(40).optional().or(z.literal('').transform(() => undefined)),
});

documentsRouter.get('/', requirePermission('documents.read'), async (req, res) => {
  const q = listQuery.extend({ category: z.string().optional(), entityType: z.string().optional(), entityId: z.string().optional() }).parse(req.query);
  const where = {
    ...(q.category ? { category: q.category } : {}),
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.q ? { title: { contains: q.q, mode: 'insensitive' as const } } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { id: true, title: true, category: true, mimeType: true, sizeBytes: true, entityType: true, entityId: true, createdAt: true, uploadedBy: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  res.json({ total, page: q.page, pageSize: q.pageSize, items: serialize(items), categories: DOCUMENT_CATEGORIES });
});

documentsRouter.post('/', requirePermission('documents.write'), upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Adjunta un archivo.');
  const meta = metaSchema.parse(req.body);
  const kind = sniff(req.file.buffer);
  if (!kind) throw badRequest('Formato no permitido. Sube un PDF, JPG, PNG o WEBP.');
  const storageKey = `${new Date().toISOString().slice(0, 7)}/${randomBytes(16).toString('hex')}.${kind.ext}`;
  await mkdir(path.join(root, path.dirname(storageKey)), { recursive: true });
  await writeFile(path.join(root, storageKey), req.file.buffer, { flag: 'wx' });
  const doc = await prisma.document.create({
    data: { ...meta, storageKey, mimeType: kind.mime, sizeBytes: req.file.size, uploadedById: req.user!.id },
  });
  await audit(req, { action: 'upload', entity: 'document', entityId: doc.id, after: { ...meta, mimeType: kind.mime, sizeBytes: req.file.size } });
  res.status(201).json({ item: serialize({ ...doc, storageKey: undefined }) });
});

documentsRouter.get('/:id/file', requirePermission('documents.read'), async (req, res) => {
  const doc = await prisma.document.findUnique({ where: { id: String(req.params.id) } });
  if (!doc) throw notFound();
  const file = path.join(root, doc.storageKey);
  if (!file.startsWith(root + path.sep)) throw notFound();
  const safeName = doc.title.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80) || 'documento';
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(safeName)}.${doc.storageKey.split('.').pop()}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  createReadStream(file)
    .on('error', () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); })
    .pipe(res);
});

documentsRouter.delete('/:id', requirePermission('documents.write'), async (req, res) => {
  const id = String(req.params.id);
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc) throw notFound();
  const [exp, pay, inv] = await Promise.all([
    prisma.expense.count({ where: { receiptDocId: id } }),
    prisma.payment.count({ where: { receiptDocId: id } }),
    prisma.supplierInvoice.count({ where: { documentId: id } }),
  ]);
  if (exp + pay + inv) throw conflict('IN_USE', 'Este documento es el soporte de un movimiento financiero y no se puede eliminar.');
  await prisma.document.delete({ where: { id } });
  await unlink(path.join(root, doc.storageKey)).catch(() => undefined);
  await audit(req, { action: 'delete', entity: 'document', entityId: id, before: { ...doc, storageKey: undefined } });
  res.status(204).end();
});
