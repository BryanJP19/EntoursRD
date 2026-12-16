import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import { Seo } from '../components/layout/Seo';
import { Button } from '../components/ui/Button';
import { TextInput } from '../components/ui/Field';
import { FormError } from './ui';

export function AdminLoginPage() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = params.get('next')?.startsWith('/admin') ? params.get('next')! : '/admin';
  if (user && user.role !== 'CUSTOMER') return <Navigate to={next} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(email, password);
      if (u.role === 'CUSTOMER') setError('Esta cuenta no tiene acceso al panel interno.');
      else nav(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-ink px-4">
      <Seo title="Panel interno" description="Acceso del equipo EntoursRD." noindex />
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-2xl">
        <img src="/images/brand/mascota.png" alt="" className="mx-auto size-16 rounded-full" />
        <h1 className="mt-4 text-center text-2xl font-black">Panel EntoursRD</h1>
        <p className="mb-6 mt-1 text-center text-sm text-ink/55">Acceso solo para el equipo.</p>
        <FormError message={error} />
        <div className="space-y-4">
          <TextInput label="Correo" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextInput label="Contraseña" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" className="mt-6 w-full" loading={busy}>Entrar</Button>
      </form>
    </main>
  );
}
