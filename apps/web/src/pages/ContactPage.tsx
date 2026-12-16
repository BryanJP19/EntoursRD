import { useState, type FormEvent } from 'react';
import { MessageCircle, MapPin, CheckCircle2 } from 'lucide-react';
import { Instagram, Facebook } from '../components/ui/BrandIcons';
import { BRAND } from '@entours/shared/constants';
import { contactSchema } from '@entours/shared/schemas';
import { api, ApiError } from '../lib/api';
import { whatsappLink } from '../lib/format';
import { Seo } from '../components/layout/Seo';
import { PageHeader } from '../components/layout/PageHeader';
import { TextInput, TextArea, Checkbox, SelectInput } from '../components/ui/Field';
import { Button } from '../components/ui/Button';

type Errors = Partial<Record<'name' | 'email' | 'phone' | 'message' | 'form', string>>;

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: 'Información general', message: '', consent: false, website: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = contactSchema.safeParse(form);
    if (!parsed.success) {
      const errs: Errors = {};
      for (const issue of parsed.error.issues) errs[issue.path[0] as keyof Errors] ??= issue.message;
      setErrors(errs);
      return;
    }
    setSending(true);
    try {
      await api('/contact', { method: 'POST', json: form });
      setSent(true);
    } catch (err) {
      setErrors({ form: err instanceof ApiError ? err.message : 'No se pudo enviar el mensaje.' });
    } finally {
      setSending(false);
    }
  };

  const channels = [
    { icon: MessageCircle, label: 'WhatsApp', value: BRAND.phoneDisplay, href: whatsappLink(BRAND.whatsapp, 'Hola EntoursRD, quiero información.'), tone: 'bg-jungle-500' },
    { icon: Instagram, label: 'Instagram', value: BRAND.instagramHandle, href: BRAND.instagram, tone: 'bg-gradient-to-br from-fuchsia-500 to-brand-500' },
    { icon: Facebook, label: 'Facebook', value: 'Entoursrd', href: BRAND.facebook, tone: 'bg-blue-600' },
  ];

  return (
    <>
      <Seo title="Contacto" description="Escríbenos por WhatsApp, Instagram o el formulario. Cotizaciones para grupos y empresas." />
      <PageHeader eyebrow="Contacto" title="Hablemos de tu próxima aventura">¿Dudas, grupos o empresas? Te respondemos rápido.</PageHeader>
      <div className="container-page grid gap-12 py-14 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-4">
          {channels.map(({ icon: Icon, label, value, href, tone }) => (
            <a key={label} href={href} target="_blank" rel="noreferrer" className="group flex items-center gap-4 rounded-[var(--radius-card)] border border-ink/10 p-5 transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)]">
              <span className={`grid size-12 place-items-center rounded-2xl text-white ${tone}`}><Icon className="size-6" /></span>
              <span><span className="block text-sm text-ink/55">{label}</span><span className="text-lg font-bold group-hover:text-brand-600">{value}</span></span>
            </a>
          ))}
          <div className="flex items-start gap-4 rounded-[var(--radius-card)] bg-sand p-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-500 text-white"><MapPin className="size-6" /></span>
            <span><span className="block text-sm text-ink/55">Punto de salida de las excursiones</span><span className="text-lg font-bold">{BRAND.meetingPoint}</span></span>
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-[var(--shadow-card)] ring-1 ring-ink/5 sm:p-8">
          {sent ? (
            <div className="animate-rise flex flex-col items-center py-12 text-center">
              <CheckCircle2 className="size-14 text-jungle-500" />
              <h2 className="mt-4 text-3xl font-black">¡Mensaje recibido!</h2>
              <p className="mt-2 text-ink/60">Te responderemos lo antes posible. Si es urgente, escríbenos por WhatsApp.</p>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-5">
              <h2 className="text-2xl font-black">Envíanos un mensaje</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <TextInput label="Nombre" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} required />
                <TextInput label="Correo" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
                <TextInput label="Teléfono / WhatsApp" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} error={errors.phone} optional />
                <SelectInput label="Asunto" value={form.subject} onChange={set('subject')}>
                  {['Información general', 'Cotización para grupo', 'Viaje para empresa', 'Tour privado', 'Mi reserva', 'Otro'].map((s) => <option key={s}>{s}</option>)}
                </SelectInput>
              </div>
              <TextArea label="Mensaje" value={form.message} onChange={set('message')} error={errors.message} required />
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" value={form.website} onChange={set('website')} aria-hidden />
              <Checkbox label="Acepto recibir promociones de EntoursRD. Puedo darme de baja cuando quiera." checked={form.consent} onChange={(e) => setForm((f) => ({ ...f, consent: e.target.checked }))} />
              {errors.form && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{errors.form}</p>}
              <Button type="submit" size="lg" loading={sending} className="w-full sm:w-auto">Enviar mensaje</Button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
