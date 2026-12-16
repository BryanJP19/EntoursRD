/** Acceso de clientes: entrar, crear cuenta, recuperar y restablecer contraseña. */
import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { api, ApiError } from '../../lib/api';
import { Seo } from '../../components/layout/Seo';
import { Button } from '../../components/ui/Button';
import { Checkbox, TextInput } from '../../components/ui/Field';
import { FormError, useForm } from '../../admin/ui';

/** Solo se aceptan destinos internos del sitio (evita redirecciones a otros dominios). */
const safeNext = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') ? v : '/mi-cuenta');

function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="container-page grid min-h-[70vh] place-items-center py-14">
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-ink/10 bg-white p-7 shadow-[0_20px_60px_-30px_rgb(17_17_17/0.35)] sm:p-9">
        <h1 className="text-3xl font-black">{title}</h1>
        {subtitle && <p className="mt-2 text-ink/60">{subtitle}</p>}
        <div className="mt-6">{children}</div>
        {footer && <div className="mt-6 border-t border-ink/8 pt-5 text-sm text-ink/65">{footer}</div>}
      </div>
    </div>
  );
}

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const next = safeNext(params.get('next'));
  const f = useForm({ email: '', password: '' });
  if (!loading && user) return <Navigate to={user.role === 'CUSTOMER' ? next : '/admin'} replace />;
  const submit = f.submit(async (v) => {
    const u = await login(v.email, v.password);
    nav(u.role === 'CUSTOMER' ? next : '/admin', { replace: true });
  });
  return (
    <>
      <Seo title="Entrar" noindex />
      <AuthCard
        title="Entrar"
        subtitle="Consulta tus reservas, pagos y puntos."
        footer={<>¿Aún no tienes cuenta? <Link to={`/crear-cuenta${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-semibold text-brand-600 underline">Crear cuenta</Link></>}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormError message={f.formError} />
          <TextInput label="Correo" type="email" autoComplete="email" required {...f.field('email')} />
          <TextInput label="Contraseña" type="password" autoComplete="current-password" required {...f.field('password')} />
          <div className="text-right text-sm"><Link to="/recuperar" className="font-semibold text-ink/65 underline hover:text-ink">Olvidé mi contraseña</Link></div>
          <Button type="submit" className="w-full" loading={f.saving}>Entrar</Button>
        </form>
      </AuthCard>
    </>
  );
}

export function RegisterPage() {
  const { user, loading, register } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const next = safeNext(params.get('next'));
  const f = useForm({ firstName: '', lastName: '', email: '', phone: '', password: '', marketingConsent: false });
  if (!loading && user) return <Navigate to={user.role === 'CUSTOMER' ? next : '/admin'} replace />;
  const submit = f.submit(async (v) => {
    await register({ ...v, phone: v.phone || undefined });
    nav(next, { replace: true });
  });
  return (
    <>
      <Seo title="Crear cuenta" noindex />
      <AuthCard
        title="Crear cuenta"
        subtitle="Si ya reservaste con este correo, verás tus reservas al entrar."
        footer={<>¿Ya tienes cuenta? <Link to="/entrar" className="font-semibold text-brand-600 underline">Entrar</Link></>}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormError message={f.formError} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Nombre" autoComplete="given-name" required {...f.field('firstName')} />
            <TextInput label="Apellido" autoComplete="family-name" required {...f.field('lastName')} />
          </div>
          <TextInput label="Correo" type="email" autoComplete="email" required {...f.field('email')} />
          <TextInput label="Teléfono / WhatsApp" type="tel" autoComplete="tel" optional {...f.field('phone')} />
          <TextInput label="Contraseña" type="password" autoComplete="new-password" required hint="Mínimo 10 caracteres, con letras y números." {...f.field('password')} />
          <Checkbox
            label="Quiero recibir ofertas y novedades de EntoursRD. Puedo darme de baja cuando quiera."
            checked={f.values.marketingConsent}
            onChange={(e) => f.set('marketingConsent', e.target.checked)}
          />
          <Button type="submit" className="w-full" loading={f.saving}>Crear cuenta</Button>
        </form>
      </AuthCard>
    </>
  );
}

export function ForgotPasswordPage() {
  const f = useForm({ email: '' });
  const [sent, setSent] = useState<string | null>(null);
  const submit = f.submit(async (v) => {
    const r = await api<{ message: string }>('/auth/forgot-password', { method: 'POST', json: v });
    setSent(r.message);
  });
  return (
    <>
      <Seo title="Recuperar contraseña" noindex />
      <AuthCard title="Recuperar contraseña" subtitle="Te enviaremos un enlace para crear una nueva." footer={<Link to="/entrar" className="font-semibold text-brand-600 underline">Volver a entrar</Link>}>
        {sent ? (
          <div className="space-y-3">
            <p className="flex gap-2 rounded-xl bg-jungle-500/10 p-3 text-sm text-jungle-600"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{sent}</p>
            <p className="text-sm text-ink/60">Si no te llega en unos minutos, escríbenos por WhatsApp y te ayudamos a recuperar el acceso.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <FormError message={f.formError} />
            <TextInput label="Correo de tu cuenta" type="email" autoComplete="email" required {...f.field('email')} />
            <Button type="submit" className="w-full" loading={f.saving}>Enviar enlace</Button>
          </form>
        )}
      </AuthCard>
    </>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const f = useForm({ password: '', confirm: '' });
  const [done, setDone] = useState(false);
  const submit = f.submit(async (v) => {
    if (v.password !== v.confirm) throw new ApiError(400, 'VALIDATION_ERROR', 'Revisa los datos.', { confirm: ['Las contraseñas no coinciden.'] });
    await api('/auth/reset-password', { method: 'POST', json: { token, password: v.password } });
    setDone(true);
  });
  return (
    <>
      <Seo title="Nueva contraseña" noindex />
      <AuthCard title="Nueva contraseña">
        {!token ? (
          <p className="text-ink/65">El enlace está incompleto. <Link to="/recuperar" className="font-semibold text-brand-600 underline">Solicita uno nuevo</Link>.</p>
        ) : done ? (
          <div className="space-y-4">
            <p className="flex gap-2 rounded-xl bg-jungle-500/10 p-3 text-sm text-jungle-600"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />Contraseña actualizada. Ya puedes entrar.</p>
            <Link to="/entrar" className="font-semibold text-brand-600 underline">Entrar</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <FormError message={f.formError} />
            <TextInput label="Nueva contraseña" type="password" autoComplete="new-password" required hint="Mínimo 10 caracteres, con letras y números." {...f.field('password')} />
            <TextInput label="Repite la contraseña" type="password" autoComplete="new-password" required {...f.field('confirm')} />
            <Button type="submit" className="w-full" loading={f.saving}>Guardar contraseña</Button>
          </form>
        )}
      </AuthCard>
    </>
  );
}
