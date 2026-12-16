import { z } from 'zod';
import { es } from 'zod/v4/locales';

// Mensajes de validación por defecto en español (web y API comparten este módulo).
z.config(es());
import { BOOKING_TYPES, PAYMENT_PLANS, PAYMENT_METHODS, TOUR_CATEGORIES } from './constants';

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{10,20}$/, 'Escribe un teléfono válido, por ejemplo 809-555-1234.');

export const emailSchema = z.string().trim().toLowerCase().email('Escribe un correo válido.');

export const participantSchema = z.object({
  fullName: z.string().trim().min(3, 'Escribe el nombre completo.').max(120),
  type: z.enum(['ADULT', 'CHILD']),
  documentId: z.string().trim().max(30).optional().or(z.literal('')),
  emergencyContact: z.string().trim().max(120).optional().or(z.literal('')),
  emergencyPhone: phoneSchema.optional().or(z.literal('')),
});

export const bookingCreateSchema = z
  .object({
    tourDateId: z.string().min(1),
    type: z.enum(keys(BOOKING_TYPES)),
    adults: z.number().int().min(1, 'Debe haber al menos un adulto.').max(200),
    children: z.number().int().min(0).max(200),
    customer: z.object({
      firstName: z.string().trim().min(2, 'Escribe tu nombre.').max(60),
      lastName: z.string().trim().min(2, 'Escribe tu apellido.').max(60),
      email: emailSchema,
      phone: phoneSchema,
      marketingConsent: z.boolean().default(false),
    }),
    companyName: z.string().trim().max(120).optional(),
    participants: z.array(participantSchema).max(400),
    addons: z.array(z.object({ addonId: z.string(), quantity: z.number().int().min(1).max(50) })).max(20).default([]),
    couponCode: z.string().trim().toUpperCase().max(30).optional().or(z.literal('')),
    paymentPlan: z.enum(keys(PAYMENT_PLANS)),
    paymentMethod: z.enum(keys(PAYMENT_METHODS)),
    notes: z.string().trim().max(1000).optional(),
    acceptTerms: z.literal(true, { error: 'Debes aceptar las políticas de reserva y cancelación.' }),
    idempotencyKey: z.string().min(8).max(100),
  })
  .superRefine((b, ctx) => {
    if (b.participants.length !== b.adults + b.children) {
      ctx.addIssue({ code: 'custom', path: ['participants'], message: 'Completa los datos de todos los participantes.' });
    }
    const adults = b.participants.filter((p) => p.type === 'ADULT').length;
    if (adults !== b.adults) {
      ctx.addIssue({ code: 'custom', path: ['participants'], message: 'La cantidad de adultos no coincide con los participantes.' });
    }
    if (b.type === 'CORPORATE' && !b.companyName) {
      ctx.addIssue({ code: 'custom', path: ['companyName'], message: 'Escribe el nombre de la empresa.' });
    }
  });
export type BookingCreateInput = z.input<typeof bookingCreateSchema>;

export const bookingQuoteSchema = z.object({
  tourDateId: z.string().min(1),
  type: z.enum(keys(BOOKING_TYPES)),
  adults: z.number().int().min(1).max(200),
  children: z.number().int().min(0).max(200),
  addons: z.array(z.object({ addonId: z.string(), quantity: z.number().int().min(1).max(50) })).max(20).default([]),
  couponCode: z.string().trim().toUpperCase().max(30).optional().or(z.literal('')),
  paymentPlan: z.enum(keys(PAYMENT_PLANS)),
});
export type BookingQuoteInput = z.input<typeof bookingQuoteSchema>;

export const waitlistSchema = z.object({
  tourDateId: z.string().min(1),
  fullName: z.string().trim().min(3).max(120),
  email: emailSchema,
  phone: phoneSchema,
  participants: z.number().int().min(1).max(50),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2, 'Escribe tu nombre.').max(120),
  email: emailSchema,
  phone: phoneSchema.optional().or(z.literal('')),
  subject: z.string().trim().max(120).optional(),
  message: z.string().trim().min(10, 'Cuéntanos un poco más (mínimo 10 caracteres).').max(2000),
  consent: z.boolean().default(false),
  /** Campo trampa anti-spam: debe venir vacío. */
  website: z.string().max(0).optional().or(z.literal('')),
});
export type ContactInput = z.input<typeof contactSchema>;

export const passwordSchema = z
  .string()
  .min(10, 'La contraseña debe tener al menos 10 caracteres.')
  .max(128)
  .regex(/[A-Za-z]/, 'Incluye al menos una letra.')
  .regex(/[0-9]/, 'Incluye al menos un número.');

export const registerSchema = z.object({
  firstName: z.string().trim().min(2, 'Escribe tu nombre.').max(60),
  lastName: z.string().trim().min(2, 'Escribe tu apellido.').max(60),
  email: emailSchema,
  phone: phoneSchema.optional().or(z.literal('')),
  password: passwordSchema,
  marketingConsent: z.boolean().default(false),
});

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(20), password: passwordSchema });

export const paymentRecordSchema = z.object({
  amount: z.number().positive().max(10_000_000),
  method: z.enum(keys(PAYMENT_METHODS)),
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  receivedAt: z.coerce.date().optional(),
});

export const tourFiltersSchema = z.object({
  q: z.string().trim().max(80).optional(),
  destination: z.string().trim().max(80).optional(),
  category: z.enum(keys(TOUR_CATEGORIES)).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  duration: z.enum(['1', '2+']).optional(),
  available: z.enum(['true', 'false']).optional(),
  sort: z.enum(['date', 'price_asc', 'price_desc', 'name']).optional(),
});
export type TourFilters = z.input<typeof tourFiltersSchema>;

/* ───────────── Portal del cliente (/mi-cuenta) ───────────── */

export const accountProfileSchema = z.object({
  firstName: z.string().trim().min(2, 'Escribe tu nombre.').max(60),
  lastName: z.string().trim().min(2, 'Escribe tu apellido.').max(60),
  phone: phoneSchema,
  birthDate: z.union([z.literal(''), z.iso.date('Fecha no válida.')]).optional(),
});
export const accountConsentSchema = z.object({ marketingConsent: z.boolean() });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'Escribe tu contraseña actual.').max(128), newPassword: passwordSchema })
  .refine((v) => v.currentPassword !== v.newPassword, { path: ['newPassword'], message: 'La nueva contraseña debe ser distinta de la actual.' });
export const reviewInputSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.number().int().min(1, 'Elige de 1 a 5 estrellas.').max(5),
  comment: z.string().trim().min(10, 'Cuéntanos un poco más (mínimo 10 caracteres).').max(1000),
});
export const reviewModerationSchema = z.object({ status: z.enum(['APPROVED', 'REJECTED']) });
