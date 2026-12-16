import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import type { Permission } from '@entours/shared/constants';
import { authApi, useAuth } from '../lib/auth';
import { Button } from '../components/ui/Button';
import { Checkbox, SelectInput, TextArea, TextInput } from '../components/ui/Field';
import { DataTable, FilterSelect, FormError, Modal, PageTitle, Pagination, SearchInput, useForm, useList, useToast, type Column } from './ui';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'email' | 'tel' | 'select' | 'textarea' | 'checkbox';
  options?: [string, string][] | (() => [string, string][]);
  optional?: boolean;
  hint?: string;
  full?: boolean;
}

interface Props<T extends { id: string }> {
  title: string;
  subtitle?: string;
  path: string;
  singular: string;
  writePerm: Permission;
  columns: Column<T>[];
  fields: FieldDef[];
  filters?: { key: string; label: string; options: [string, string][] }[];
  empty: (item: T | null) => Record<string, unknown>;
  /** Contenido adicional en el formulario de edición (historial, documentos…). */
  detail?: (item: T) => ReactNode;
}

/**
 * Página genérica de catálogo interno: tabla con búsqueda/filtros + formulario en modal.
 * Evita repetir la misma pantalla para proveedores, vehículos y personal.
 */
export function ResourcePage<T extends { id: string }>(p: Props<T>) {
  const { can } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const list = useList<T>(p.path, { q, page, pageSize: 25, ...filters });
  const writable = can(p.writePerm);
  const item = editing && editing !== 'new' ? editing : null;
  const f = useForm<Record<string, unknown>>(p.empty(null));
  useEffect(() => { if (editing) f.setValues(p.empty(item)); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = f.submit(async (v) => {
    await authApi(item ? `${p.path}/${item.id}` : p.path, { method: item ? 'PUT' : 'POST', json: v });
    setEditing(null);
    list.reload();
    toast(item ? 'Cambios guardados' : `${p.singular} creado`);
  });

  return (
    <>
      <PageTitle title={p.title} subtitle={p.subtitle} actions={writable && <Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Agregar {p.singular.toLowerCase()}</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} />
        {p.filters?.map((fl) => <FilterSelect key={fl.key} label={fl.label} value={filters[fl.key] ?? ''} onChange={(v) => { setFilters((s) => ({ ...s, [fl.key]: v })); setPage(1); }} options={fl.options} />)}
      </div>
      <DataTable rows={list.data?.items} loading={list.loading} error={list.error} onRetry={list.reload} onRowClick={setEditing} columns={p.columns} empty={`No hay registros. ${writable ? `Usa “Agregar ${p.singular.toLowerCase()}”.` : ''}`} />
      {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={item ? `Editar ${p.singular.toLowerCase()}` : `Nuevo ${p.singular.toLowerCase()}`}
        wide
        footer={writable ? <><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={f.saving} onClick={() => save()}>Guardar</Button></> : undefined}
      >
        <FormError message={f.formError} />
        <form onSubmit={save}>
          <fieldset disabled={!writable} className="grid gap-4 sm:grid-cols-2">
            {p.fields.map((fd) => {
              const common = { label: fd.label, optional: fd.optional, hint: fd.hint, ...f.field(fd.name) };
              const wrap = (el: ReactNode) => <div key={fd.name} className={fd.full || fd.type === 'textarea' ? 'sm:col-span-2' : ''}>{el}</div>;
              if (fd.type === 'checkbox') return wrap(<Checkbox label={fd.label} checked={Boolean(f.values[fd.name])} onChange={(e) => f.set(fd.name, e.target.checked)} />);
              if (fd.type === 'textarea') return wrap(<TextArea className="min-h-20" {...common} />);
              if (fd.type === 'select') {
                const opts = typeof fd.options === 'function' ? fd.options() : fd.options ?? [];
                return wrap(<SelectInput {...common}>{fd.optional && <option value="">—</option>}{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectInput>);
              }
              return wrap(<TextInput type={fd.type ?? 'text'} {...common} />);
            })}
          </fieldset>
        </form>
        {item && p.detail?.(item)}
      </Modal>
    </>
  );
}

export const str = (v: unknown) => (v == null ? '' : String(v));
