import type { TableSize } from './types';

/**
 * Dynamic pricing.
 *
 * Every stall's price = base price for its size + the area's price adder.
 * Zone adders live in `src/lib/map.ts`:
 *   - Zone 1 (yellow / Gate & Café side): +₹100
 *   - Zone 2 (green / AV Hallway): +₹50
 *   - Zone 3 (blue / Auditorium wing P2 & P3): +₹150
 */
export const BASE_PRICES: Record<TableSize, number> = {
  small: 500,
  medium: 500,
  large: 900,
};

/**
 * Prices that differ from base + adder, keyed by area code.
 * These mirror what the live NocoDB rows actually contain:
 *   - G2 (yellow): medium is ₹900, not ₹600
 *   - H1 (green):  medium is ₹850, not ₹550
 *   - P3 (blue):   medium is ₹950, not ₹650
 */
const AREA_PRICE_OVERRIDES: Record<string, Partial<Record<TableSize, number>>> = {
  G2: { medium: 900 },
  H1: { medium: 850 },
  P3: { medium: 950 },
};

export function priceFor(size: TableSize, adder: number, areaCode?: string): number {
  const override = areaCode ? AREA_PRICE_OVERRIDES[areaCode]?.[size] : undefined;
  return override ?? BASE_PRICES[size] + adder;
}

export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `₹${value.toLocaleString('en-IN')}`;
}

export const SIZE_LABELS: Record<TableSize, string> = {
  small: 'Small table',
  medium: 'Medium table',
  large: 'Big table',
};
