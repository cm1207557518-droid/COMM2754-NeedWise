import { money, type Product } from './engine.js';

export function buyByLabel(days: number, now: Date = new Date()): string {
  if (!Number.isFinite(days)) return 'Not predicted';
  if (days <= 0) return 'Today';
  const date = new Date(now);
  date.setDate(date.getDate() + Math.ceil(days));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Show a useful comparison quantity instead of rounding a fraction of a penny to zero. */
export function unitPrice(product: Product, unit: string): string {
  const amount = unit === 'ml' || unit === 'g' ? 100 : 1;
  const label =
    amount === 100
      ? `100 ${unit}`
      : ({ rolls: 'roll', bags: 'bag' }[unit] ?? unit);
  const pence = (product.price * amount) / product.pack;
  if (!Number.isFinite(pence) || pence <= 0) return 'Not available';
  return `${pence < 0.5 ? 'less than £0.01' : money(pence)} per ${label}`;
}
