import type { BookingType, PaymentMethod, PaymentPlan } from '@entours/shared/constants';

export interface ParticipantDraft {
  fullName: string;
  type: 'ADULT' | 'CHILD';
  documentId: string;
  emergencyContact: string;
  emergencyPhone: string;
}

export interface BookingDraft {
  tourDateId: string;
  type: BookingType;
  adults: number;
  children: number;
  companyName: string;
  customer: { firstName: string; lastName: string; email: string; phone: string; marketingConsent: boolean };
  participants: ParticipantDraft[];
  addons: Record<string, number>;
  couponCode: string;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod | '';
  notes: string;
  acceptTerms: boolean;
  idempotencyKey: string;
}

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const emptyDraft = (tourDateId = ''): BookingDraft => ({
  tourDateId,
  type: 'INDIVIDUAL',
  adults: 1,
  children: 0,
  companyName: '',
  customer: { firstName: '', lastName: '', email: '', phone: '', marketingConsent: false },
  participants: [],
  addons: {},
  couponCode: '',
  paymentPlan: 'FULL',
  paymentMethod: '',
  notes: '',
  acceptTerms: false,
  idempotencyKey: newKey(),
});

/** Ajusta la lista de participantes a la cantidad de adultos/niños, conservando lo ya escrito. */
export function syncParticipants(d: BookingDraft): ParticipantDraft[] {
  const blank = (type: 'ADULT' | 'CHILD'): ParticipantDraft => ({ fullName: '', type, documentId: '', emergencyContact: '', emergencyPhone: '' });
  const adults = d.participants.filter((p) => p.type === 'ADULT');
  const kids = d.participants.filter((p) => p.type === 'CHILD');
  const out = [
    ...Array.from({ length: d.adults }, (_, i) => adults[i] ?? blank('ADULT')),
    ...Array.from({ length: d.children }, (_, i) => kids[i] ?? blank('CHILD')),
  ];
  // El titular de la reserva es el primer adulto si aún no se escribió.
  const holder = `${d.customer.firstName} ${d.customer.lastName}`.trim();
  if (out[0] && !out[0].fullName && holder.length > 2) out[0] = { ...out[0], fullName: holder };
  return out;
}

const key = (slug: string) => `entours:booking:${slug}`;
export const loadDraft = (slug: string): BookingDraft | null => {
  try {
    const raw = sessionStorage.getItem(key(slug));
    return raw ? (JSON.parse(raw) as BookingDraft) : null;
  } catch {
    return null;
  }
};
export const saveDraft = (slug: string, d: BookingDraft) => sessionStorage.setItem(key(slug), JSON.stringify(d));
export const clearDraft = (slug: string) => sessionStorage.removeItem(key(slug));
