import { describe, expect, it } from 'vitest';
import { calculateProfitability } from './profitability';

const costs = [
  { amount: 18000, basis: 'PER_TRIP' as const },
  { amount: 6000, basis: 'PER_TRIP' as const },
  { amount: 650, basis: 'PER_PERSON' as const },
];

describe('calculateProfitability', () => {
  it('calcula costo total, por participante, margen y punto de equilibrio', () => {
    const r = calculateProfitability({ costItems: costs, pricePerPerson: 2500, participants: 20, capacity: 30, bookedRevenue: 50000, collectedRevenue: 30000, actualExpenses: 20000 });
    expect(r.fixedCost).toBe(24000);
    expect(r.variableCostPerPerson).toBe(650);
    expect(r.estimatedTotalCost).toBe(37000);
    expect(r.costPerParticipant).toBe(1850);
    expect(r.estimatedProfit).toBe(13000);
    expect(r.estimatedMargin).toBe(0.26);
    expect(r.realProfit).toBe(10000);
    // 24000 / (2500 - 650) = 12.97 → 13 personas
    expect(r.breakEvenParticipants).toBe(13);
    expect(r.breakEvenReachable).toBe(true);
    expect(r.fullCapacityProfit).toBe(1850 * 30 - 24000);
  });
  it('sin participantes no divide entre cero y si el precio no cubre el costo variable no hay equilibrio', () => {
    const r = calculateProfitability({ costItems: [{ amount: 3000, basis: 'PER_PERSON' }], pricePerPerson: 2500, participants: 0, capacity: 30, bookedRevenue: 0, collectedRevenue: 0, actualExpenses: 0 });
    expect(r.costPerParticipant).toBeNull();
    expect(r.estimatedMargin).toBeNull();
    expect(r.breakEvenParticipants).toBeNull();
    expect(r.breakEvenReachable).toBe(false);
  });
  it('una reserva pendiente no cuenta como dinero real', () => {
    const r = calculateProfitability({ costItems: [], pricePerPerson: 2500, participants: 2, capacity: 30, bookedRevenue: 5000, collectedRevenue: 0, actualExpenses: 0 });
    expect(r.expectedRevenue).toBe(5000);
    expect(r.realRevenue).toBe(0);
    expect(r.realProfit).toBe(0);
  });
});

import { formatMoney } from './money';
describe('formatMoney', () => {
  it('muestra el signo antes de la moneda', () => {
    expect(formatMoney(-1000)).toBe('-RD$1,000');
    expect(formatMoney(2500.5)).toBe('RD$2,500.50');
  });
});
