import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Permission } from '@entours/shared/constants';
import { api, ApiError } from './api';

/**
 * Sesión interna. El token de acceso vive solo en memoria (no en localStorage);
 * la cookie httpOnly de renovación lo recupera al recargar la página.
 */
export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  permissions: Permission[];
}

let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;

/** Renueva el token. Comparte una sola petición en curso: la cookie rota en cada uso. */
function refreshToken(): Promise<string | null> {
  refreshing ??= api<{ accessToken: string }>('/auth/refresh', { method: 'POST' })
    .then((r) => (accessToken = r.accessToken))
    .catch(() => (accessToken = null))
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

/** Llamada autenticada: adjunta el token y lo renueva una vez si expiró. */
export async function authApi<T>(path: string, init: Parameters<typeof api>[1] = {}): Promise<T> {
  if (!accessToken) await refreshToken();
  const call = () => api<T>(path, { ...init, headers: { ...(init.headers ?? {}), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) } });
  try {
    return await call();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && (await refreshToken())) return call();
    throw e;
  }
}

async function fetchProtected(path: string) {
  if (!accessToken) await refreshToken();
  const get = () => fetch(`${import.meta.env.VITE_API_URL ?? ''}/api${path}`, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, credentials: 'include' });
  let res = await get();
  if (res.status === 401 && (await refreshToken())) res = await get();
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD', 'No se pudo obtener el archivo.');
  return URL.createObjectURL(await res.blob());
}

/** Abre un archivo protegido (se pide con fetch y se abre como blob). */
export async function openProtectedFile(path: string) {
  const url = await fetchProtected(path);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Descarga un archivo protegido (p. ej. un CSV) con el nombre indicado. */
export async function downloadProtectedFile(path: string, filename: string) {
  const url = await fetchProtected(path);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  can: (...perms: Permission[]) => boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (input: { firstName: string; lastName: string; email: string; phone?: string; password: string; marketingConsent: boolean }) => Promise<SessionUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const { user } = await authApi<{ user: SessionUser }>('/auth/me');
    setUser(user);
    return user;
  }, []);

  useEffect(() => {
    refreshToken()
      .then((t) => (t ? loadMe() : null))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [loadMe]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      can: (...perms) => !!user && perms.some((p) => user.permissions.includes(p)),
      login: async (email, password) => {
        const r = await api<{ accessToken: string }>('/auth/login', { method: 'POST', json: { email, password } });
        accessToken = r.accessToken;
        return loadMe();
      },
      register: async (input) => {
        const r = await api<{ accessToken: string }>('/auth/register', { method: 'POST', json: input });
        accessToken = r.accessToken;
        return loadMe();
      },
      logout: async () => {
        await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
        accessToken = null;
        setUser(null);
      },
    }),
    [user, loading, loadMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
