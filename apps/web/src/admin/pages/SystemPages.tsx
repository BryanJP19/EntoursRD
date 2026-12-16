import { useState } from 'react';
import { Download, Eye, Trash2, Upload } from 'lucide-react';
import { ROLE_LABELS, ROLE_KEYS, type RoleKey } from '@entours/shared/constants';
import { authApi, openProtectedFile, useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { Badge } from '../../components/ui/misc';
import { Button } from '../../components/ui/Button';
import { SelectInput, TextInput } from '../../components/ui/Field';
import { DataTable, FilterSelect, FormError, Modal, PageTitle, Pagination, SearchInput, useForm, useList, useToast } from '../ui';
import { ACCEPTED_FILES, DOCUMENT_CATEGORIES, uploadDocument } from '../documents';

/* ───────── Documentos ───────── */

interface Doc { id: string; title: string; category: string; mimeType: string; sizeBytes: number; entityType: string | null; createdAt: string; uploadedBy: { firstName: string; lastName: string } | null }
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

export function DocumentsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState<Doc | null>(null);
  const list = useList<Doc>('/admin/documents', { q, category, page, pageSize: 25 });
  const f = useForm({ title: '', category: 'Contrato' as (typeof DOCUMENT_CATEGORIES)[number] });
  const save = f.submit(async (v) => {
    if (!file) throw new Error('Elige un archivo.');
    await uploadDocument(file, v);
    setUploading(false);
    list.reload();
    toast('Documento subido');
  });
  const open = (d: Doc) => openProtectedFile(`/admin/documents/${d.id}/file`).catch((e) => toast(e.message, 'error'));
  const remove = async () => {
    try { await authApi(`/admin/documents/${confirm!.id}`, { method: 'DELETE' }); list.reload(); toast('Documento eliminado'); } catch (e) { toast(e instanceof Error ? e.message : 'Error', 'error'); }
    setConfirm(null);
  };
  return (
    <>
      <PageTitle title="Documentos" subtitle="Contratos, comprobantes y facturas (PDF o imágenes, máximo 10 MB). Solo el equipo autorizado puede verlos." actions={can('documents.write') && <Button size="sm" onClick={() => { f.setValues({ title: '', category: 'Contrato' }); setFile(null); setUploading(true); }}><Upload className="size-4" />Subir documento</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar por título" />
        <FilterSelect label="Tipo" value={category} onChange={(v) => { setCategory(v); setPage(1); }} options={DOCUMENT_CATEGORIES.map((c) => [c, c])} />
      </div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        empty="Aún no hay documentos."
        columns={[
          { header: 'Documento', cell: (d) => <button className="text-left font-semibold hover:text-brand-600" onClick={() => open(d)}>{d.title}</button> },
          { header: 'Tipo', cell: (d) => <Badge tone="muted">{d.category}</Badge> },
          { header: 'Archivo', cell: (d) => <span className="text-xs">{d.mimeType === 'application/pdf' ? 'PDF' : 'Imagen'} · {kb(d.sizeBytes)}</span> },
          { header: 'Subido', cell: (d) => <span className="text-xs">{formatDate(d.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}{d.uploadedBy ? ` · ${d.uploadedBy.firstName}` : ''}</span> },
          { header: '', cell: (d) => (
            <div className="flex justify-end gap-1">
              <button aria-label="Ver" className="rounded p-1.5 hover:bg-ink/5 dark:hover:bg-white/10" onClick={() => open(d)}><Eye className="size-4" /></button>
              {can('documents.write') && <button aria-label="Eliminar" className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15" onClick={() => setConfirm(d)}><Trash2 className="size-4" /></button>}
            </div>
          ) },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <Modal open={uploading} onClose={() => setUploading(false)} title="Subir documento" footer={<><Button variant="ghost" onClick={() => setUploading(false)}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}><Download className="size-4 rotate-180" />Subir</Button></>}>
        <FormError message={f.formError} />
        <form onSubmit={save} className="space-y-4">
          <TextInput label="Título" {...f.field('title')} />
          <SelectInput label="Tipo" {...f.field('category')}>{DOCUMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectInput>
          <input type="file" aria-label="Archivo" accept={ACCEPTED_FILES} onChange={(e) => { const fl = e.target.files?.[0] ?? null; setFile(fl); if (fl && !f.values.title) f.set('title', fl.name.replace(/\.[^.]+$/, '')); }} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:font-semibold file:text-brand-700" />
        </form>
      </Modal>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Eliminar documento" footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Volver</Button><Button className="bg-red-600 hover:bg-red-700" onClick={remove}>Eliminar “{confirm?.title}”</Button></>}>
        <p className="text-sm">El archivo se borrará de forma permanente. Los comprobantes ligados a gastos o pagos no se pueden eliminar.</p>
      </Modal>
    </>
  );
}

/* ───────── Usuarios ───────── */

interface UserRow { id: string; email: string; firstName: string; lastName: string; isActive: boolean; lastLoginAt: string | null; role: { key: RoleKey; name: string } }
const staffRoles = ROLE_KEYS.filter((r) => r !== 'CUSTOMER');

export function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const list = useList<UserRow>('/admin/users', { q, page, pageSize: 25 });
  const f = useForm({ firstName: '', lastName: '', email: '', role: 'SALES', password: '', isActive: true });
  const u = editing && editing !== 'new' ? editing : null;
  const openEdit = (row: UserRow | 'new') => {
    setEditing(row);
    f.setValues(row === 'new' ? { firstName: '', lastName: '', email: '', role: 'SALES', password: '', isActive: true } : { firstName: row.firstName, lastName: row.lastName, email: row.email, role: row.role.key, password: '', isActive: row.isActive });
  };
  const save = f.submit(async (v) => {
    if (u) await authApi(`/admin/users/${u.id}`, { method: 'PATCH', json: { role: v.role, isActive: v.isActive } });
    else await authApi('/admin/users', { method: 'POST', json: v });
    setEditing(null);
    list.reload();
    toast(u ? 'Usuario actualizado' : 'Usuario creado');
  });
  return (
    <>
      <PageTitle title="Usuarios y roles" subtitle="Cada rol ve solo sus módulos. Cambiar el rol o desactivar cierra las sesiones abiertas de esa persona." actions={<Button size="sm" onClick={() => openEdit('new')}>Agregar usuario</Button>} />
      <div className="mb-4"><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Correo o apellido" /></div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        onRowClick={openEdit}
        columns={[
          { header: 'Nombre', cell: (r) => <div><p className="font-semibold">{r.firstName} {r.lastName}{r.id === me?.id ? ' (tú)' : ''}</p><p className="text-xs text-ink/50 dark:text-white/50">{r.email}</p></div> },
          { header: 'Rol', cell: (r) => ROLE_LABELS[r.role.key] },
          { header: 'Último acceso', cell: (r) => (r.lastLoginAt ? formatDate(r.lastLoginAt, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Nunca') },
          { header: 'Estado', cell: (r) => <Badge tone={r.isActive ? 'green' : 'muted'}>{r.isActive ? 'Activo' : 'Desactivado'}</Badge> },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={u ? `${u.firstName} ${u.lastName}` : 'Nuevo usuario del equipo'} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></>}>
        <FormError message={f.formError} />
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          {!u && (
            <>
              <TextInput label="Nombre" {...f.field('firstName')} />
              <TextInput label="Apellido" {...f.field('lastName')} />
              <div className="sm:col-span-2"><TextInput label="Correo" type="email" {...f.field('email')} /></div>
              <div className="sm:col-span-2"><TextInput label="Contraseña inicial" type="password" autoComplete="new-password" hint="Mínimo 10 caracteres con letras y números. Pídele que la cambie." {...f.field('password')} /></div>
            </>
          )}
          <SelectInput label="Rol" {...f.field('role')}>{staffRoles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</SelectInput>
          {u && (
            <SelectInput label="Estado" value={f.values.isActive ? '1' : '0'} onChange={(e) => f.set('isActive', e.target.value === '1')}>
              <option value="1">Activo</option><option value="0">Desactivado</option>
            </SelectInput>
          )}
        </form>
      </Modal>
    </>
  );
}

/* ───────── Bitácora ───────── */

interface AuditRow { id: string; action: string; entity: string; entityId: string | null; createdAt: string; ip: string | null; user: { firstName: string; lastName: string; email: string } | null; after: unknown }
const ENTITIES: [string, string][] = [['Booking', 'Reservas y pagos'], ['tour', 'Tours'], ['tour_date', 'Salidas'], ['expense', 'Gastos'], ['other_income', 'Otros ingresos'], ['supplier_invoice', 'Facturas'], ['supplier', 'Proveedores'], ['vehicle', 'Vehículos'], ['employee', 'Personal'], ['document', 'Documentos'], ['User', 'Usuarios y accesos']];

export function AuditPage() {
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const list = useList<AuditRow>('/admin/audit', { entity, page, pageSize: 50 });
  return (
    <>
      <PageTitle title="Bitácora" subtitle="Registro de cambios: quién hizo qué y cuándo. No se puede editar." />
      <div className="mb-4"><FilterSelect label="Módulo" value={entity} onChange={(v) => { setEntity(v); setPage(1); }} options={ENTITIES} /></div>
      <DataTable
        rows={list.data?.items}
        loading={list.loading}
        error={list.error}
        columns={[
          { header: 'Fecha', cell: (a) => <span className="whitespace-nowrap text-xs">{new Date(a.createdAt).toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' })}</span> },
          { header: 'Usuario', cell: (a) => (a.user ? `${a.user.firstName} ${a.user.lastName}` : <span className="text-ink/45 dark:text-white/45">Sistema / cliente</span>) },
          { header: 'Acción', cell: (a) => <span className="font-mono text-xs">{a.entity} · {a.action}</span> },
          { header: 'Detalle', cell: (a) => <span className="line-clamp-1 max-w-md font-mono text-[11px] text-ink/55 dark:text-white/55">{a.after ? JSON.stringify(a.after).slice(0, 160) : ''}</span> },
        ]}
      />
      {list.data && <Pagination page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
    </>
  );
}
