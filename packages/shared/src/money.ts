import type { Currency } from './constants';

/** Todo cálculo de dinero se hace en centavos (enteros) para evitar errores de coma flotante. */
export const toCents = (amount: number | string): number => Math.round(Number(amount) * 100);
export const fromCents = (cents: number): number => Math.round(cents) / 100;

export function formatMoney(amount: number | string, currency: Currency = 'DOP'): string {
  const value = Number(amount);
  const formatted = new Intl.NumberFormat('es-DO', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  return `${value < 0 ? '-' : ''}${currency === 'DOP' ? 'RD$' : 'US$'}${formatted}`;
}
