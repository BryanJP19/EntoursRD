/**
 * Almacenamiento privado de documentos.
 * - Con BLOB_READ_WRITE_TOKEN (Vercel): Vercel Blob en modo privado (no hay URL pública).
 * - Sin él: carpeta local UPLOAD_DIR (desarrollo, VPS o contenedor con volumen).
 */
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { config } from '../config';

const root = path.resolve(config.UPLOAD_DIR);
const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const localPath = (key: string) => {
  const file = path.join(root, key);
  if (!file.startsWith(root + path.sep)) throw new Error('Ruta de archivo no válida');
  return file;
};

export async function saveFile(key: string, data: Buffer, contentType: string) {
  if (useBlob()) {
    const { put } = await import('@vercel/blob');
    await put(`documentos/${key}`, data, { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: false });
    return;
  }
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data, { flag: 'wx' });
}

/** Devuelve un flujo de lectura, o null si el archivo no existe. */
export async function readFile(key: string): Promise<Readable | null> {
  if (useBlob()) {
    const { get } = await import('@vercel/blob');
    const r = await get(`documentos/${key}`, { access: 'private' });
    if (!r || !('stream' in r) || !r.stream) return null;
    return Readable.fromWeb(r.stream as unknown as import('node:stream/web').ReadableStream);
  }
  const file = localPath(key);
  return new Promise((resolve) => {
    const s = createReadStream(file);
    s.once('open', () => resolve(s)).once('error', () => resolve(null));
  });
}

export async function removeFile(key: string) {
  if (useBlob()) {
    const { del } = await import('@vercel/blob');
    await del(`documentos/${key}`).catch(() => undefined);
    return;
  }
  await unlink(localPath(key)).catch(() => undefined);
}
