import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import {
  calculatePrice,
  formatMoney,
  PricingError,
  statusFromPayments,
  toCents,
  type BookingCreateInput,
  type BookingQuoteInput,
  type PricingAddon,
  type PricingCoupon,
  type PricingTour,
} from '@entours/shared';
import { prisma, type Tx } from '../../db';
import { audit } from '../../lib/audit';
import { badRequest, conflict, HttpError, notFound } from '../../lib/errors';
import { bookingCode, referralCode } from '../../lib/codes';
import { notifyRole } from '../../lib/notify';
import { serialize } from '../../lib/serialize';
import { send } from '../../integrations/messaging';
import { onlineMethodAvailable } from '../../integrations/payments';
import { startOfToday } from '../catalog/service';

type TourRow = Prisma.TourGetPayload<object>;

const pricingTour = (t: TourRow): PricingTour => ({
  priceAdult: Number(t.priceAdult),
  priceChild: t.priceChild != null ? Number(t.priceChild) : null,
  priceGroup: t.priceGroup != null ? Number(t.priceGroup) : null,
  groupMinSize: t.groupMinSize,
  pricePrivate: t.pricePrivate != null ? Number(t.pricePrivate) : null,
  depositPerPerson: t.depositPerPerson != null ? Number(t.depositPerPerson) : null,
});

async function resolveAddons(db: Tx | typeof prisma, tourId: string, requested: { addonId: string; quantity: number }[]) {
  if (!requested.length) return [];
  const ids = [...new Set(requested.map((a) => a.addonId))];
  const addons = await db.addon.findMany({ where: { id: { in: ids }, isActive: true, OR: [{ tourId }, { tourId: null }] } });
  if (addons.length !== ids.length) throw badRequest('Uno de los servicios adicionales no está disponible para este tour.');
  return requested.map((r) => {
    const a = addons.find((x) => x.id === r.addonId)!;
    const addon: PricingAddon = { id: a.id, name: a.name, price: Number(a.price), perPerson: a.perPerson };
    return { addon, quantity: r.quantity };
  });
}

async function resolveCoupon(db: Tx | typeof prisma, code: string | undefined, tourId: string, lock: boolean) {
  if (!code) return null;
  if (lock) await db.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`;
  const c = await db.coupon.findUnique({ where: { code }, include: { campaign: { select: { status: true } } } });
  const now = new Date();
  if (
    !c ||
    !c.isActive ||
    // Un cupón de campaña solo vale mientras la campaña está activa.
    (c.campaign && c.campaign.status !== 'ACTIVE') ||
    (c.validFrom && c.validFrom > now) ||
    (c.validTo && c.validTo < now) ||
    (c.maxUses != null && c.usedCount >= c.maxUses) ||
    (c.tourId && c.tourId !== tourId)
  ) {
    throw badRequest('El código promocional no es válido o ya expiró.', { field: 'couponCode' });
  }
  const coupon: PricingCoupon = { code: c.code, type: c.type, value: Number(c.value), minAmount: c.minAmount != null ? Number(c.minAmount) : null };
  return { row: c, coupon };
}

function price(tour: TourRow, priceOverride: Prisma.Decimal | null, input: BookingQuoteInput & { adults: number; children: number }, addons: Awaited<ReturnType<typeof resolveAddons>>, coupon: PricingCoupon | null) {
  try {
    return calculatePrice({
      tour: pricingTour(tour),
      priceOverride: priceOverride != null ? Number(priceOverride) : null,
      type: input.type,
      adults: input.adults,
      children: input.children ?? 0,
      addons,
      coupon,
      paymentPlan: input.paymentPlan,
    });
  } catch (e) {
    if (e instanceof PricingError) throw badRequest(e.message);
    throw e;
  }
}

/** Calcula el precio sin reservar. El frontend lo usa en el resumen. */
export async function quote(input: BookingQuoteInput & { adults: number; children: number }) {
  const date = await prisma.tourDate.findUnique({ where: { id: input.tourDateId }, include: { tour: true } });
  if (!date || date.tour.status !== 'PUBLISHED') throw notFound('La fecha seleccionada no existe.');
  const addons = await resolveAddons(prisma, date.tourId, input.addons ?? []);
  const coupon = await resolveCoupon(prisma, input.couponCode || undefined, date.tourId, false);
  const pricing = price(date.tour, date.priceOverride, input, addons, coupon?.coupon ?? null);
  return { pricing, seatsLeft: Math.max(0, date.capacity - date.seatsBooked), currency: date.tour.currency };
}

const bookingInclude = {
  customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
  tourDate: { include: { tour: { select: { id: true, slug: true, name: true, meetingPoint: true, departureTime: true, durationLabel: true, cancellationPolicy: true } } } },
  participants: true,
  addons: { include: { addon: { select: { name: true } } } },
  payments: { orderBy: { receivedAt: 'asc' as const } },
  coupon: { select: { code: true } },
} satisfies Prisma.BookingInclude;

export type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function presentBooking(b: BookingWithRelations, opts: { internal?: boolean } = {}) {
  const balance = Number(b.total) - Number(b.amountPaid);
  return serialize({
    id: b.id,
    code: b.code,
    status: b.status,
    type: b.type,
    source: b.source,
    adults: b.adults,
    children: b.children,
    seatsReserved: b.seatsReserved,
    companyName: b.companyName,
    currency: b.currency,
    subtotal: b.subtotal,
    addonsTotal: b.addonsTotal,
    discount: b.discount,
    total: b.total,
    amountPaid: b.amountPaid,
    balance: Math.max(0, balance),
    paymentPlan: b.paymentPlan,
    paymentMethod: b.paymentMethod,
    coupon: b.coupon?.code ?? null,
    notes: b.notes,
    cancelledAt: b.cancelledAt,
    cancellationReason: b.cancellationReason,
    createdAt: b.createdAt,
    customer: b.customer,
    tour: b.tourDate.tour,
    tourDate: { id: b.tourDate.id, startDate: b.tourDate.startDate, endDate: b.tourDate.endDate, departureTime: b.tourDate.departureTime ?? b.tourDate.tour.departureTime },
    participants: b.participants.map((p) => ({
      id: p.id,
      fullName: p.fullName,
      type: p.type,
      ...(opts.internal ? { documentId: p.documentId, emergencyContact: p.emergencyContact, emergencyPhone: p.emergencyPhone, attendance: p.attendance, seatNumber: p.seatNumber } : {}),
    })),
    addons: b.addons.map((a) => ({ name: a.addon.name, quantity: a.quantity, unitPrice: a.unitPrice, total: a.total })),
    payments: b.payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, status: p.status, receivedAt: p.receivedAt, ...(opts.internal ? { reference: p.reference } : {}) })),
    ...(opts.internal ? { internalNotes: b.internalNotes } : {}),
  });
}

async function uniqueCode(tx: Tx) {
  for (let i = 0; i < 6; i++) {
    const code = bookingCode();
    if (!(await tx.booking.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error('No se pudo generar un código de reserva único');
}

type LockedDate = { id: string; tourId: string; capacity: number; seatsBooked: number; status: string; startDate: Date };

async function lockTourDate(tx: Tx, id: string): Promise<LockedDate> {
  const rows = await tx.$queryRaw<LockedDate[]>`
    SELECT id, "tourId", capacity, "seatsBooked", status::text AS status, "startDate"
    FROM tour_dates WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound('La fecha seleccionada no existe.');
  return rows[0];
}

/**
 * Crea una reserva. Toda la operación ocurre en una transacción que bloquea la fila
 * de la salida (SELECT … FOR UPDATE), de modo que dos reservas simultáneas no pueden
 * ocupar el mismo cupo. La base de datos además impide sobreventa con un CHECK.
 */
export async function createBooking(req: Request, input: BookingCreateInput & { adults: number; children: number }, source: 'WEB' | 'ADMIN' = 'WEB') {
  if (source === 'WEB' && !onlineMethodAvailable(input.paymentMethod)) {
    throw badRequest('Ese método de pago todavía no está disponible en línea. Elige transferencia o efectivo.');
  }

  const existing = await prisma.booking.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: bookingInclude });
  if (existing) return { booking: existing, created: false };

  const participants = input.adults + (input.children ?? 0);

  let booking: BookingWithRelations;
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const date = await lockTourDate(tx, input.tourDateId);
        // Reintento concurrente del mismo formulario: la otra solicitud ya creó la reserva mientras esperábamos el bloqueo.
        const prior = await tx.booking.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: bookingInclude });
        if (prior) return { booking: prior, created: false };
        const tour = await tx.tour.findUniqueOrThrow({ where: { id: date.tourId } });
        if (tour.status !== 'PUBLISHED' || date.status !== 'OPEN') throw conflict('DATE_CLOSED', 'Esta salida ya no acepta reservas.');
        if (date.startDate < startOfToday()) throw conflict('DATE_PAST', 'Esta fecha ya pasó.');

        const free = date.capacity - date.seatsBooked;
        let seatsReserved = participants;
        if (input.type === 'PRIVATE') {
          if (date.seatsBooked > 0) throw conflict('PRIVATE_UNAVAILABLE', 'Esta salida ya tiene reservas compartidas; elige otra fecha para tu tour privado.');
          seatsReserved = date.capacity; // el tour privado bloquea la salida completa
          if (participants > date.capacity) throw conflict('SOLD_OUT', `La capacidad máxima es de ${date.capacity} personas.`, { seatsLeft: free });
        } else if (participants > free) {
          throw conflict('SOLD_OUT', free === 0 ? 'Esta salida está agotada. Puedes unirte a la lista de espera.' : `Solo quedan ${free} cupos para esta salida.`, { seatsLeft: free });
        }

        // Ficha de cliente: se reutiliza por correo.
        const c = input.customer;
        let customer = await tx.customer.findUnique({ where: { email: c.email } });
        if (!customer) {
          customer = await tx.customer.create({
            data: {
              firstName: c.firstName,
              lastName: c.lastName,
              email: c.email,
              phone: c.phone,
              referralCode: referralCode(),
              marketingConsent: Boolean(c.marketingConsent),
              consentAt: c.marketingConsent ? new Date() : null,
              consentSource: c.marketingConsent ? 'Casilla marcada al reservar en la web' : null,
              userId: req.user?.role === 'CUSTOMER' && req.user.email === c.email ? req.user.id : null,
            },
          });
          await notifyRole('SALES', { type: 'customer.created', title: 'Nuevo cliente', body: `${c.firstName} ${c.lastName} se registró al reservar.`, link: `/admin/clientes/${customer.id}` }, tx);
        } else if (c.marketingConsent && !customer.marketingConsent) {
          customer = await tx.customer.update({ where: { id: customer.id }, data: { marketingConsent: true, consentAt: new Date(), consentSource: 'Casilla marcada al reservar en la web', unsubscribedAt: null } });
        }

        const duplicate = await tx.booking.findFirst({ where: { customerId: customer.id, tourDateId: date.id, status: { not: 'CANCELLED' } }, select: { code: true } });
        if (duplicate) {
          throw conflict('DUPLICATE_BOOKING', `Ya tienes una reserva activa para esta salida (${duplicate.code}). Si necesitas más cupos, escríbenos.`);
        }

        const addons = await resolveAddons(tx, tour.id, input.addons ?? []);
        const coupon = await resolveCoupon(tx, input.couponCode || undefined, tour.id, true);
        const date2 = await tx.tourDate.findUniqueOrThrow({ where: { id: date.id }, select: { priceOverride: true } });
        const pricing = price(tour, date2.priceOverride, input as BookingQuoteInput & { adults: number; children: number }, addons, coupon?.coupon ?? null);
        if (pricing.couponError) throw badRequest(pricing.couponError, { field: 'couponCode' });

        const code = await uniqueCode(tx);
        const created = await tx.booking.create({
          data: {
            code,
            customerId: customer.id,
            tourDateId: date.id,
            type: input.type,
            source,
            adults: input.adults,
            children: input.children ?? 0,
            seatsReserved,
            companyName: input.companyName || null,
            currency: tour.currency,
            subtotal: pricing.subtotal,
            addonsTotal: pricing.addonsTotal,
            discount: pricing.discount,
            total: pricing.total,
            paymentPlan: input.paymentPlan,
            paymentMethod: input.paymentMethod,
            couponId: coupon?.row.id ?? null,
            notes: input.notes || null,
            idempotencyKey: input.idempotencyKey,
            participants: {
              create: input.participants.map((p) => ({
                fullName: p.fullName,
                type: p.type,
                documentId: p.documentId || null,
                emergencyContact: p.emergencyContact || null,
                emergencyPhone: p.emergencyPhone || null,
              })),
            },
            addons: {
              create: addons.map(({ addon, quantity }) => {
                const units = addon.perPerson ? quantity * participants : quantity;
                return { addonId: addon.id, quantity: units, unitPrice: addon.price, total: (toCents(addon.price) * units) / 100 };
              }),
            },
          },
          include: bookingInclude,
        });

        await tx.tourDate.update({ where: { id: date.id }, data: { seatsBooked: { increment: seatsReserved } } });
        if (coupon) await tx.coupon.update({ where: { id: coupon.row.id }, data: { usedCount: { increment: 1 } } });

        await notifyRole('SALES', { type: 'booking.created', title: 'Nueva reserva', body: `${code} · ${tour.name} · ${participants} persona(s)`, link: `/admin/reservas?id=${created.id}` }, tx);
        await audit(req, { action: 'booking.create', entity: 'Booking', entityId: created.id, after: { code, total: pricing.total, seatsReserved } }, tx);
        return { booking: created, created: true };
      },
      { timeout: 15_000 },
    );
    if (!result.created) return result;
    booking = result.booking;
  } catch (e) {
    // Si otra solicitud con la misma clave ganó la carrera, devolvemos esa reserva.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as { target?: unknown })?.target ?? '');
      if (target.includes('idempotencyKey')) {
        const again = await prisma.booking.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: bookingInclude });
        if (again) return { booking: again, created: false };
      }
      throw conflict('DUPLICATE_BOOKING', 'Ya tienes una reserva activa para esta salida.');
    }
    throw e;
  }

  await send({
    channel: 'EMAIL',
    to: booking.customer.email,
    templateKey: 'booking_received',
    variables: { name: booking.customer.firstName, code: booking.code, tour: booking.tourDate.tour.name, total: formatMoney(Number(booking.total)) },
    customerId: booking.customerId,
    bookingId: booking.id,
    dedupeKey: `booking_received:${booking.id}`,
  });
  return { booking, created: true };
}

export async function lookupBooking(code: string, email: string) {
  const booking = await prisma.booking.findUnique({ where: { code }, include: bookingInclude });
  if (!booking || booking.customer.email !== email) throw notFound('No encontramos una reserva con ese código y correo.');
  return booking;
}

export async function getBooking(id: string) {
  const booking = await prisma.booking.findUnique({ where: { id }, include: bookingInclude });
  if (!booking) throw notFound('Reserva no encontrada.');
  return booking;
}

async function lockBooking(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM bookings WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound('Reserva no encontrada.');
  return tx.booking.findUniqueOrThrow({ where: { id } });
}

/** Registra un cobro (completo o abono). Solo dinero efectivamente recibido. */
export async function recordPayment(
  req: Request,
  bookingId: string,
  input: { amount: number; method: string; reference?: string; notes?: string; receivedAt?: Date },
) {
  return prisma.$transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (b.status === 'CANCELLED') throw conflict('BOOKING_CANCELLED', 'No se pueden registrar pagos en una reserva cancelada.');
    const balanceCents = toCents(Number(b.total)) - toCents(Number(b.amountPaid));
    if (toCents(input.amount) > balanceCents) {
      throw badRequest(`El monto excede el balance pendiente (RD$${(balanceCents / 100).toFixed(2)}).`);
    }
    const payment = await tx.payment.create({
      data: {
        bookingId: b.id,
        amount: input.amount,
        currency: b.currency,
        method: input.method as Prisma.PaymentCreateInput['method'],
        status: 'COMPLETED',
        reference: input.reference || null,
        notes: input.notes || null,
        receivedAt: input.receivedAt ?? new Date(),
        recordedById: req.user?.id ?? null,
      },
    });
    const amountPaid = (toCents(Number(b.amountPaid)) + toCents(input.amount)) / 100;
    const status = statusFromPayments(b.status, Number(b.total), amountPaid);
    await tx.booking.update({ where: { id: b.id }, data: { amountPaid, status } });
    await notifyRole('ACCOUNTING', { type: 'payment.recorded', title: 'Pago registrado', body: `${b.code}: ${formatMoney(input.amount)}`, link: `/admin/reservas?id=${b.id}` }, tx);
    await audit(req, { action: 'payment.record', entity: 'Booking', entityId: b.id, before: { status: b.status, amountPaid: b.amountPaid }, after: { status, amountPaid, paymentId: payment.id } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
  });
}

const TRANSITIONS: Record<string, string[]> = {
  confirm: ['PENDING'],
  complete: ['CONFIRMED', 'PARTIALLY_PAID', 'PAID'],
};

export async function changeStatus(req: Request, bookingId: string, action: 'confirm' | 'complete') {
  return prisma.$transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!TRANSITIONS[action]!.includes(b.status)) {
      throw conflict('INVALID_TRANSITION', `No se puede ${action === 'confirm' ? 'confirmar' : 'completar'} una reserva en estado ${b.status}.`);
    }
    const status = action === 'confirm' ? 'CONFIRMED' : 'COMPLETED';
    await tx.booking.update({ where: { id: b.id }, data: { status } });
    if (status === 'COMPLETED') {
      // Fidelización: 1 punto por cada RD$100 efectivamente pagados.
      const points = Math.floor(Number(b.amountPaid) / 100);
      if (points > 0) await tx.loyaltyTransaction.create({ data: { customerId: b.customerId, bookingId: b.id, points, reason: `Reserva completada ${b.code}` } });
    }
    await audit(req, { action: `booking.${action}`, entity: 'Booking', entityId: b.id, before: { status: b.status }, after: { status } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
  });
}

/** Cancela y libera los cupos. Si había cobros, quedan registrados para gestionar el reembolso según la política. */
export async function cancelBooking(req: Request, bookingId: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (b.status === 'CANCELLED' || b.status === 'COMPLETED') throw conflict('INVALID_TRANSITION', 'Esta reserva ya no se puede cancelar.');
    await lockTourDate(tx, b.tourDateId);
    await tx.tourDate.update({ where: { id: b.tourDateId }, data: { seatsBooked: { decrement: b.seatsReserved } } });
    await tx.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: reason } });
    await notifyRole('SALES', { type: 'booking.cancelled', title: 'Reserva cancelada', body: `${b.code}: ${reason}`, link: `/admin/reservas?id=${b.id}` }, tx);
    await audit(req, { action: 'booking.cancel', entity: 'Booking', entityId: b.id, before: { status: b.status }, after: { status: 'CANCELLED', reason } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
  });
}

/** Mueve la reserva a otra salida del mismo tour, verificando cupo. Bloquea ambas salidas en orden fijo para evitar interbloqueos. */
export async function rescheduleBooking(req: Request, bookingId: string, newTourDateId: string) {
  return prisma.$transaction(async (tx) => {
    const b = await lockBooking(tx, bookingId);
    if (!['PENDING', 'CONFIRMED', 'PARTIALLY_PAID', 'PAID'].includes(b.status)) throw conflict('INVALID_TRANSITION', 'Esta reserva no se puede reprogramar.');
    if (b.tourDateId === newTourDateId) throw badRequest('La reserva ya está en esa fecha.');
    const [first, second] = [b.tourDateId, newTourDateId].sort();
    const locked = [await lockTourDate(tx, first!), await lockTourDate(tx, second!)];
    const from = locked.find((d) => d.id === b.tourDateId)!;
    const to = locked.find((d) => d.id === newTourDateId)!;
    if (to.tourId !== from.tourId) throw badRequest('Solo se puede reprogramar a otra fecha del mismo tour.');
    if (to.status !== 'OPEN' || to.startDate < startOfToday()) throw conflict('DATE_CLOSED', 'La nueva fecha no acepta reservas.');
    const people = b.adults + b.children;
    const seats = b.type === 'PRIVATE' ? to.capacity : people;
    if (b.type === 'PRIVATE' ? to.seatsBooked > 0 : to.capacity - to.seatsBooked < seats) {
      throw conflict('SOLD_OUT', 'La nueva fecha no tiene cupos suficientes.', { seatsLeft: to.capacity - to.seatsBooked });
    }
    const dup = await tx.booking.findFirst({ where: { customerId: b.customerId, tourDateId: to.id, status: { not: 'CANCELLED' } } });
    if (dup) throw conflict('DUPLICATE_BOOKING', 'El cliente ya tiene una reserva en esa fecha.');
    await tx.tourDate.update({ where: { id: from.id }, data: { seatsBooked: { decrement: b.seatsReserved } } });
    await tx.tourDate.update({ where: { id: to.id }, data: { seatsBooked: { increment: seats } } });
    await tx.booking.update({ where: { id: b.id }, data: { tourDateId: to.id, seatsReserved: seats, rescheduledFromId: from.id } });
    await audit(req, { action: 'booking.reschedule', entity: 'Booking', entityId: b.id, before: { tourDateId: from.id }, after: { tourDateId: to.id } }, tx);
    return tx.booking.findUniqueOrThrow({ where: { id: b.id }, include: bookingInclude });
  });
}

export async function joinWaitlist(input: { tourDateId: string; fullName: string; email: string; phone: string; participants: number }) {
  const date = await prisma.tourDate.findUnique({ where: { id: input.tourDateId } });
  if (!date || date.status === 'CANCELLED') throw notFound('La fecha seleccionada no existe.');
  try {
    const entry = await prisma.waitlistEntry.create({ data: input });
    await notifyRole('SALES', { type: 'waitlist.joined', title: 'Lista de espera', body: `${input.fullName} (${input.participants}) espera cupo.`, link: '/admin/operacion' });
    return entry;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new HttpError(409, 'ALREADY_WAITLISTED', 'Ya estás en la lista de espera de esta salida.');
    }
    throw e;
  }
}
