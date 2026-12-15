import { SLOTS, type Slot } from './map';
import { priceFor } from './pricing';
import type { PublicStall, TableSize, TableState } from './types';

export interface SlotView {
  slot: Slot;
  tableId: number;
  state: TableState;
  /** Size recorded in NocoDB once a table is reserved or bought. */
  bookedSize: TableSize | null;
  price: number;
  selling: string | null;
}

/**
 * Combine the fixed map geometry with whatever rows exist in NocoDB.
 * Any available slot can be booked as small, medium, or big, so its
 * displayed price reflects the size currently chosen by the user.
 */
export function buildViews(stalls: PublicStall[], chosenSize: TableSize | null): SlotView[] {
  const byId = new Map(stalls.map((stall) => [stall.table_id, stall]));
  return SLOTS.map((slot) => {
    const record = byId.get(slot.tableId);
    const state: TableState = record?.state ?? 'available';
    const paidPrice = record?.price && record.price > 0 ? record.price : null;
    const bookedSize = state !== 'available' && record?.size ? record.size : null;
    const activeSize = bookedSize ?? chosenSize ?? 'small';
    return {
      slot,
      tableId: slot.tableId,
      state,
      bookedSize,
      price: paidPrice ?? priceFor(activeSize, slot.adder, slot.area),
      selling: record?.owner_selling_what ?? null,
    };
  });
}

export async function fetchStalls(origin?: string): Promise<{ source: 'nocodb' | 'pocketbase' | 'demo'; stalls: PublicStall[] }> {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const response = await fetch(`${base}/api/stalls`, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Could not load the map (${response.status})`);
  return response.json();
}
