import { describe, expect, it } from 'vitest';
import { calculatePrice, PricingError, statusFromPayments } from './pricing';

const tour = { priceAdult: 2500, priceChild: 1500, priceGroup: 2300, groupMinSize: 10, pricePrivate: 40000, depositPerPerson: 1000 };
const base = { tour, type: 'INDIVIDUAL' as const, adults: 2, children: 0, addons: [], paymentPlan: 'FULL' as const };

describe('calculatePrice', () => {
  it('suma adultos y niños', () => {
    expect(calculatePrice({ ...base, children: 1 }).total).toBe(6500);
  });
  it('aplica tarifa grupal desde el mínimo de personas', () => {
    expect(calculatePrice({ ...base, type: 'GROUP', adults: 9 }).total).toBe(22500);
    expect(calculatePrice({ ...base, type: 'GROUP', adults: 10 }).total).toBe(23000);
  });
  it('tour privado: cobra la tarifa mínima o por persona, lo que sea mayor', () => {
    expect(calculatePrice({ ...base, type: 'PRIVATE', adults: 4 }).total).toBe(40000);
    expect(calculatePrice({ ...base, type: 'PRIVATE', adults: 20 }).total).toBe(50000);
  });
  it('servicios adicionales por persona y por reserva', () => {
    const r = calculatePrice({
      ...base,
      adults: 3,
      addons: [
        { addon: { id: 'a', name: 'Asiento', price: 300, perPerson: true }, quantity: 1 },
        { addon: { id: 'b', name: 'Fotos', price: 500, perPerson: false }, quantity: 1 },
      ],
    });
    expect(r.addonsTotal).toBe(1400);
    expect(r.total).toBe(8900);
  });
  it('cupones: porcentaje, fijo con tope y monto mínimo', () => {
    expect(calculatePrice({ ...base, coupon: { code: 'P', type: 'PERCENT', value: 15, minAmount: null } }).discount).toBe(750);
    expect(calculatePrice({ ...base, coupon: { code: 'F', type: 'FIXED', value: 99999, minAmount: null } }).total).toBe(0);
    const r = calculatePrice({ ...base, coupon: { code: 'M', type: 'FIXED', value: 500, minAmount: 10000 } });
    expect(r.discount).toBe(0);
    expect(r.couponError).toBeTruthy();
  });
  it('abono: lo que se paga ahora es el abono por persona', () => {
    const r = calculatePrice({ ...base, adults: 2, paymentPlan: 'DEPOSIT' });
    expect(r.amountDueNow).toBe(2000);
    expect(r.total).toBe(5000);
  });
  it('sin precisión flotante', () => {
    const r = calculatePrice({ ...base, tour: { ...tour, priceAdult: 0.1, priceChild: 0.2 }, adults: 1, children: 1 });
    expect(r.total).toBe(0.3);
  });
  it('errores de negocio', () => {
    expect(() => calculatePrice({ ...base, adults: 0 })).toThrow(PricingError);
    expect(() => calculatePrice({ ...base, tour: { ...tour, pricePrivate: null }, type: 'PRIVATE' })).toThrow(PricingError);
  });
});

describe('statusFromPayments', () => {
  it('pendiente → abonada → pagada; nunca cambia canceladas', () => {
    expect(statusFromPayments('PENDING', 5000, 0)).toBe('PENDING');
    expect(statusFromPayments('PENDING', 5000, 1000)).toBe('PARTIALLY_PAID');
    expect(statusFromPayments('CONFIRMED', 5000, 5000)).toBe('PAID');
    expect(statusFromPayments('CANCELLED', 5000, 5000)).toBe('CANCELLED');
  });
});
