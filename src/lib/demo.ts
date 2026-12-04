import { SLOTS } from './map';
import { priceFor } from './pricing';
import type { PublicStall, TableSize, TableState } from './types';

/**
 * Demo data so the site is fully usable before NocoDB keys are in place.
 * States are spread deterministically, so the map looks the same on reload.
 */

interface Override {
  state: TableState;
  size: TableSize;
  price: number | null;
  selling: string | null;
}

const overrides = new Map<number, Override>();

const SIZES: TableSize[] = ['small', 'medium', 'large'];

const SELLING = [
  'Handmade bookmarks',
  'Brownies and blondies',
  'Rakhi sets',
  'Second-hand books',
  'Face painting',
  'Lemonade stand',
  'Candle making',
  'Photobooth',
  'Ceramic cups',
  'Origami corner',
];

function noise(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function demoStalls(): PublicStall[] {
  return SLOTS.map((slot) => {
    const override = overrides.get(slot.tableId);
    if (override) {
      return {
        table_id: slot.tableId,
        location: slot.area,
        size: override.size,
        price: override.price,
        state: override.state,
        owner_selling_what: override.selling,
      };
    }
    const roll = noise(slot.tableId);
    const state: TableState = roll > 0.84 ? 'bought' : roll > 0.68 ? 'reserved' : 'available';
    const size = SIZES[slot.tableId % SIZES.length];
    return {
      table_id: slot.tableId,
      location: slot.area,
      size,
      price: state === 'bought' ? priceFor(size, slot.adder) : null,
      state,
      owner_selling_what: state === 'available' ? null : SELLING[slot.tableId % SELLING.length],
    };
  });
}

export function demoReserve(
  tableId: number,
  size: TableSize,
  selling: string,
  email: string,
): 'ok' | 'taken' {
  const current = demoStalls().find((stall) => stall.table_id === tableId);
  if (!current || current.state !== 'available') return 'taken';
  overrides.set(tableId, {
    state: 'reserved',
    size,
    price: null,
    selling: `${selling} · ${email.split('@')[0]}`,
  });
  return 'ok';
}
