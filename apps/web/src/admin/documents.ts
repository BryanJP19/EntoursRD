import { authApi } from '../lib/auth';

export const DOCUMENT_CATEGORIES = ['Contrato', 'Comprobante', 'Factura', 'Autorización', 'Formulario', 'Otro'] as const;
export const ACCEPTED_FILES = 'application/pdf,image/jpeg,image/png,image/webp';

/** Sube un archivo al repositorio de documentos y devuelve su id. */
export async function uploadDocument(file: File, meta: { title: string; category: (typeof DOCUMENT_CATEGORIES)[number]; entityType?: string; entityId?: string }) {
  const body = new FormData();
  body.set('title', meta.title.slice(0, 150));
  body.set('category', meta.category);
  if (meta.entityType) body.set('entityType', meta.entityType);
  if (meta.entityId) body.set('entityId', meta.entityId);
  body.set('file', file);
  const r = await authApi<{ item: { id: string } }>('/admin/documents', { method: 'POST', body });
  return r.item.id;
}
