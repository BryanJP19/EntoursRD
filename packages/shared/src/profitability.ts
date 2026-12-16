import { fromCents, toCents } from './money';

export interface CostItemInput {
  amount: number;
  basis: 'PER_TRIP' | 'PER_PERSON';
}

export interface ProfitabilityInput {
  costItems: CostItemInput[];
  /** Precio promedio por participante (normalmente el precio adulto). */
  pricePerPerson: number;
  /** Participantes con reserva activa (no cancelada). */
  participants: number;
  capacity: number;
  /** Valor total de las reservas activas (ingreso esperado bruto). */
  bookedRevenue: number;
  /** Dinero efectivamente cobrado (pagos completados). */
  collectedRevenue: number;
  /** Gastos reales registrados para esa salida. */
  actualExpenses: number;
}

export interface ProfitabilityResult {
  fixedCost: number;
  variableCostPerPerson: number;
  /** Costo estimado total para los participantes actuales. */
  estimatedTotalCost: number;
  costPerParticipant: number | null;
  expectedRevenue: number;
  realRevenue: number;
  estimatedProfit: number;
  /** Margen estimado sobre el ingreso esperado (0–1). */
  estimatedMargin: number | null;
  /** Cobrado menos gastos reales. Solo dinero recibido. */
  realProfit: number;
  /** Participantes necesarios para cubrir costos. null si el precio no cubre el costo variable. */
  breakEvenParticipants: number | null;
  /** Si con la capacidad completa se alcanza el punto de equilibrio. */
  breakEvenReachable: boolean;
  /** Ingreso y beneficio si se llena la salida. */
  fullCapacityProfit: number;
}

/**
 * Rentabilidad de una salida. Separa lo estimado (con base en reservas y costos
 * planificados) de lo real (dinero cobrado menos gastos registrados).
 */
export function calculateProfitability(i: ProfitabilityInput): ProfitabilityResult {
  const fixed = i.costItems.filter((c) => c.basis === 'PER_TRIP').reduce((s, c) => s + toCents(c.amount), 0);
  const variable = i.costItems.filter((c) => c.basis === 'PER_PERSON').reduce((s, c) => s + toCents(c.amount), 0);
  const price = toCents(i.pricePerPerson);
  const totalCost = fixed + variable * i.participants;
  const expected = toCents(i.bookedRevenue);
  const real = toCents(i.collectedRevenue);
  const unitMargin = price - variable;
  const breakEven = unitMargin > 0 ? Math.ceil(fixed / unitMargin) : null;
  const fullProfit = (price - variable) * i.capacity - fixed;
  return {
    fixedCost: fromCents(fixed),
    variableCostPerPerson: fromCents(variable),
    estimatedTotalCost: fromCents(totalCost),
    costPerParticipant: i.participants > 0 ? fromCents(Math.round(totalCost / i.participants)) : null,
    expectedRevenue: fromCents(expected),
    realRevenue: fromCents(real),
    estimatedProfit: fromCents(expected - totalCost),
    estimatedMargin: expected > 0 ? Math.round(((expected - totalCost) / expected) * 1000) / 1000 : null,
    realProfit: fromCents(real - toCents(i.actualExpenses)),
    breakEvenParticipants: breakEven,
    breakEvenReachable: breakEven != null && breakEven <= i.capacity,
    fullCapacityProfit: fromCents(fullProfit),
  };
}
