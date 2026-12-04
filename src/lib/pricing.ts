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
  medium: 800,
  large: 900,
};

export function priceFor(size: TableSize, adder: number): number {
  return BASE_PRICES[size] + adder;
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
