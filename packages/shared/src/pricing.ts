import type { BookingType, PaymentPlan } from './constants';
import { fromCents, toCents } from './money';

export interface PricingTour {
  priceAdult: number;
  priceChild: number | null;
  priceGroup: number | null;
  groupMinSize: number | null;
  pricePrivate: number | null;
  depositPerPerson: number | null;
}

export interface PricingAddon {
  id: string;
  name: string;
  price: number;
  perPerson: boolean;
}

export interface PricingCoupon {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minAmount: number | null;
}

export interface PricingInput {
  tour: PricingTour;
  /** Precio especial para una fecha concreta (reemplaza al precio de adulto). */
  priceOverride?: number | null;
  type: BookingType;
  adults: number;
  children: number;
  addons: { addon: PricingAddon; quantity: number }[];
  coupon?: PricingCoupon | null;
  paymentPlan: PaymentPlan;
}

export interface PricingLine {
  label: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface PricingResult {
  lines: PricingLine[];
  subtotal: number;
  addonsTotal: number;
  discount: number;
  total: number;
  /** Monto que debe pagarse para asegurar la reserva según el plan elegido. */
  amountDueNow: number;
  couponApplied: string | null;
  couponError: string | null;
}

export class PricingError extends Error {}

/**
 * Calcula el precio de una reserva. Es la única fuente de verdad: el backend la usa
 * para guardar el total, y el frontend para mostrar el resumen antes de enviar.
 */
export function calculatePrice(input: PricingInput): PricingResult {
  const { tour, type, adults, children } = input;
  const participants = adults + children;
  if (adults < 1) throw new PricingError('Debe haber al menos un adulto en la reserva.');
  if (children < 0) throw new PricingError('Cantidad de niños inválida.');

  const adultCents = toCents(input.priceOverride ?? tour.priceAdult);
  const childCents = tour.priceChild != null ? toCents(tour.priceChild) : adultCents;
  const lines: PricingLine[] = [];
  let subtotalCents = 0;

  const groupApplies =
    (type === 'GROUP' || type === 'CORPORATE') &&
    tour.priceGroup != null &&
    tour.groupMinSize != null &&
    participants >= tour.groupMinSize;

  if (type === 'PRIVATE') {
    if (tour.pricePrivate == null) throw new PricingError('Este tour no ofrece modalidad privada.');
    const privateCents = toCents(tour.pricePrivate);
    // La tarifa privada es un mínimo: si el grupo es grande se cobra por persona.
    const perPersonCents = adults * adultCents + children * childCents;
    subtotalCents = Math.max(privateCents, perPersonCents);
    lines.push({ label: 'Tour privado', quantity: 1, unitPrice: fromCents(subtotalCents), total: fromCents(subtotalCents) });
  } else {
    const adultUnit = groupApplies ? Math.min(toCents(tour.priceGroup!), adultCents) : adultCents;
    lines.push({
      label: groupApplies ? 'Adultos (tarifa grupal)' : 'Adultos',
      quantity: adults,
      unitPrice: fromCents(adultUnit),
      total: fromCents(adultUnit * adults),
    });
    subtotalCents += adultUnit * adults;
    if (children > 0) {
      lines.push({ label: 'Niños', quantity: children, unitPrice: fromCents(childCents), total: fromCents(childCents * children) });
      subtotalCents += childCents * children;
    }
  }

  let addonsCents = 0;
  for (const { addon, quantity } of input.addons) {
    if (quantity <= 0) continue;
    const units = addon.perPerson ? quantity * participants : quantity;
    const lineCents = toCents(addon.price) * units;
    addonsCents += lineCents;
    lines.push({ label: addon.name, quantity: units, unitPrice: addon.price, total: fromCents(lineCents) });
  }

  const grossCents = subtotalCents + addonsCents;
  let discountCents = 0;
  let couponApplied: string | null = null;
  let couponError: string | null = null;
  if (input.coupon) {
    const c = input.coupon;
    if (c.minAmount != null && grossCents < toCents(c.minAmount)) {
      couponError = `El cupón requiere un consumo mínimo de RD$${c.minAmount}.`;
    } else {
      discountCents = c.type === 'PERCENT' ? Math.round((grossCents * c.value) / 100) : toCents(c.value);
      discountCents = Math.min(discountCents, grossCents);
      couponApplied = c.code;
    }
  }

  const totalCents = grossCents - discountCents;
  let dueNowCents = totalCents;
  if (input.paymentPlan === 'DEPOSIT') {
    if (tour.depositPerPerson == null) throw new PricingError('Este tour no admite reservas con abono.');
    dueNowCents = Math.min(totalCents, toCents(tour.depositPerPerson) * participants);
  }

  return {
    lines,
    subtotal: fromCents(subtotalCents),
    addonsTotal: fromCents(addonsCents),
    discount: fromCents(discountCents),
    total: fromCents(totalCents),
    amountDueNow: fromCents(dueNowCents),
    couponApplied,
    couponError,
  };
}

/** Estado que corresponde a una reserva según lo cobrado. Nunca cuenta dinero no recibido. */
export function statusFromPayments(
  current: 'PENDING' | 'CONFIRMED' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED' | 'COMPLETED',
  total: number,
  amountPaid: number,
): typeof current {
  if (current === 'CANCELLED' || current === 'COMPLETED') return current;
  const paid = toCents(amountPaid);
  if (paid >= toCents(total)) return 'PAID';
  if (paid > 0) return 'PARTIALLY_PAID';
  return current;
}
