import { z } from 'zod';
import { PAYMENT_METHODS, ROLE_KEYS, TOUR_CATEGORIES } from './constants';

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const money = z.coerce.number().min(0, 'No puede ser negativo.').max(100_000_000);
const optMoney = z.union([z.literal('').transform(() => null), z.null(), money]).optional().transform((v) => (v === undefined ? null : v));
const optText = (max = 200) => z.string().trim().max(max).optional().or(z.literal('')).transform((v) => v || null);
const list = z.array(z.string().trim().min(1).max(300)).max(40);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD).');

export const tourInputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Solo minúsculas, números y guiones.').max(80),
  summary: z.string().trim().min(10).max(300),
  description: z.string().trim().min(20).max(5000),
  destinationId: z.string().min(1, 'Elige un destino.'),
  category: z.enum(keys(TOUR_CATEGORIES)),
  isFeatured: z.boolean().default(false),
  durationDays: z.coerce.number().int().min(1).max(30),
  durationLabel: z.string().trim().min(2).max(60),
  currency: z.enum(['DOP', 'USD']).default('DOP'),
  priceAdult: money,
  priceChild: optMoney,
  priceGroup: optMoney,
  groupMinSize: z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().int().min(2).max(500)]).optional().transform((v) => v ?? null),
  pricePrivate: optMoney,
  depositPerPerson: optMoney,
  defaultCapacity: z.coerce.number().int().min(1).max(500),
  meetingPoint: z.string().trim().min(3).max(200),
  departureTime: optText(20),
  latitude: z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().min(-90).max(90)]).optional().transform((v) => v ?? null),
  longitude: z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().min(-180).max(180)]).optional().transform((v) => v ?? null),
  videoUrl: z.union([z.literal('').transform(() => null), z.null(), z.string().url().max(300)]).optional().transform((v) => v ?? null),
  highlights: list,
  includes: list,
  excludes: list,
  recommendations: list,
  whatToBring: list,
  cancellationPolicy: z.string().trim().min(10).max(3000),
  itinerary: z.array(z.object({ time: z.string().trim().max(40), title: z.string().trim().min(2).max(120), description: z.string().trim().max(500) })).max(30),
  seoTitle: optText(70),
  seoDescription: optText(170),
}).superRefine((t, ctx) => {
  if ((t.priceGroup == null) !== (t.groupMinSize == null)) ctx.addIssue({ code: 'custom', path: ['groupMinSize'], message: 'La tarifa grupal necesita precio y mínimo de personas.' });
});
export type TourInput = z.input<typeof tourInputSchema>;

export const tourStatusSchema = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) });

export const tourDateInputSchema = z.object({
  startDate: isoDate,
  endDate: isoDate.optional().or(z.literal('')),
  departureTime: optText(20),
  capacity: z.coerce.number().int().min(1).max(500),
  priceOverride: optMoney,
  status: z.enum(['OPEN', 'CLOSED', 'CANCELLED', 'COMPLETED']).default('OPEN'),
  notes: optText(500),
});

export const costItemsSchema = z.object({
  items: z.array(z.object({ category: z.string().trim().min(2).max(60), description: optText(200), amount: money, basis: z.enum(['PER_TRIP', 'PER_PERSON']) })).max(50),
});

export const tourImagesSchema = z.object({ images: z.array(z.object({ url: z.string().trim().min(1).max(500), alt: z.string().trim().min(2).max(150) })).max(30) });

export const addonsSchema = z.object({
  addons: z.array(z.object({ id: z.string().optional(), name: z.string().trim().min(2).max(100), description: optText(300), price: money, perPerson: z.boolean(), isActive: z.boolean().default(true) })).max(20),
});

export const destinationInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  province: optText(80),
  region: optText(80),
  description: optText(1000),
});

export const supplierInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(['TRANSPORT', 'RESTAURANT', 'HOTEL', 'GUIDE', 'ACTIVITY_OPERATOR', 'EQUIPMENT', 'OTHER']),
  contactName: optText(120),
  phone: optText(30),
  email: z.union([z.literal('').transform(() => null), z.null(), z.string().trim().toLowerCase().email('Correo inválido.')]).optional().transform((v) => v ?? null),
  services: optText(500),
  rates: optText(500),
  rating: z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().int().min(1).max(5)]).optional().transform((v) => v ?? null),
  notes: optText(1000),
  isActive: z.boolean().default(true),
});

export const vehicleInputSchema = z.object({
  plate: z.string().trim().toUpperCase().min(3).max(15),
  model: z.string().trim().min(2).max(80),
  capacity: z.coerce.number().int().min(1).max(100),
  ownership: z.enum(['OWN', 'RENTED']),
  supplierId: optText(40),
  driverId: optText(40),
  responsible: optText(120),
  status: z.enum(['AVAILABLE', 'IN_SERVICE', 'MAINTENANCE', 'INACTIVE']).default('AVAILABLE'),
  notes: optText(1000),
});

export const employeeInputSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60),
  role: z.enum(['GUIDE', 'COORDINATOR', 'DRIVER', 'ADMIN_STAFF', 'OTHER']),
  position: optText(80),
  phone: optText(30),
  email: z.union([z.literal('').transform(() => null), z.null(), z.string().trim().toLowerCase().email('Correo inválido.')]).optional().transform((v) => v ?? null),
  documentId: optText(30),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ON_LEAVE']).default('ACTIVE'),
  defaultFee: optMoney,
});

const method = z.enum(keys(PAYMENT_METHODS));

export const expenseInputSchema = z.object({
  categoryId: z.string().min(1, 'Elige una categoría.'),
  description: z.string().trim().min(3).max(300),
  amount: z.coerce.number().positive('Debe ser mayor que cero.').max(100_000_000),
  currency: z.enum(['DOP', 'USD']).default('DOP'),
  date: isoDate,
  responsible: z.string().trim().min(2).max(120),
  paymentMethod: method,
  tourDateId: optText(40),
  supplierId: optText(40),
  vehicleId: optText(40),
  receiptDocId: optText(40),
});

export const otherIncomeInputSchema = z.object({
  description: z.string().trim().min(3).max(300),
  amount: z.coerce.number().positive('Debe ser mayor que cero.').max(100_000_000),
  currency: z.enum(['DOP', 'USD']).default('DOP'),
  date: isoDate,
  method,
});

export const supplierInvoiceInputSchema = z.object({
  supplierId: z.string().min(1),
  concept: z.string().trim().min(3).max(300),
  number: optText(60),
  amount: z.coerce.number().positive().max(100_000_000),
  issueDate: isoDate,
  dueDate: isoDate,
  documentId: optText(40),
});

export const supplierPaymentInputSchema = z.object({
  amount: z.coerce.number().positive().max(100_000_000),
  method,
  reference: optText(100),
  paidAt: isoDate.optional(),
  /** Categoría del gasto que se registra al pagar. Si no se indica, se deduce del tipo de proveedor. */
  categoryId: optText(40),
});

export const voidSchema = z.object({ reason: z.string().trim().min(3, 'Indica el motivo.').max(300) });

export const assignmentInputSchema = z
  .object({ employeeId: optText(40), vehicleId: optText(40), role: z.string().trim().min(2).max(60), fee: optMoney })
  .refine((a) => a.employeeId || a.vehicleId, { message: 'Asigna una persona o un vehículo.', path: ['employeeId'] });

export const userCreateSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60),
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(ROLE_KEYS),
  password: z.string().min(10, 'Mínimo 10 caracteres.').max(128).regex(/[A-Za-z]/).regex(/[0-9]/, 'Incluye al menos un número.'),
});
export const userUpdateSchema = z.object({ role: z.enum(ROLE_KEYS).optional(), isActive: z.boolean().optional() });

export const periodSchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });
