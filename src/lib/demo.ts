import { SLOTS } from './map';
import { priceFor } from './pricing';
import type { PublicStall, StallRecord, TableSize, TableState } from './types';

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
      price: state === 'bought' ? priceFor(size, slot.adder, slot.area) : null,
      state,
      owner_selling_what: state === 'available' ? null : SELLING[slot.tableId % SELLING.length],
    };
  });
}

const OWNERS = [
  'Aarav Mehta',
  'Diya Shah',
  'Kabir Nair',
  'Meera Joshi',
  'Rohan Patel',
  'Sana Qureshi',
  'Veer Desai',
  'Zoya Khan',
];

/** Full rows (with owner details) for the admin table view. */
export function demoRecords(): StallRecord[] {
  return demoStalls().map((stall) => {
    const hasOwner = stall.state !== 'available';
    const owner = OWNERS[stall.table_id % OWNERS.length];
    return {
      rowId: stall.table_id,
      rowKey: 'Id',
      table_id: stall.table_id,
      location: stall.location,
      size: stall.size,
      price: stall.price,
      state: stall.state,
      owner_name: hasOwner ? owner : null,
      owner_email: hasOwner ? `${owner.split(' ')[0].toLowerCase()}@mgis.school` : null,
      owner_contact_no: hasOwner ? `+91 98${String(10000000 + stall.table_id * 37).slice(0, 8)}` : null,
      owner_selling_what: stall.owner_selling_what,
      has_owner_been_emailed: stall.state === 'bought',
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
