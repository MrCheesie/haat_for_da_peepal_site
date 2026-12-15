import type { BookingRequest, PublicStall, StallRecord, TableSize, TableState } from './types';
import { AREA_BY_CODE } from './map';
import { priceFor } from './pricing';

/**
 * Server-only PocketBase access. Same surface as `./nocodb` so the two can be
 * swapped with `DATA_BACKEND`; see `./store`.
 *
 * `POCKETBASE_URL` is the instance root, e.g. https://pb.example.com
 * `POCKETBASE_API_KEY` is a superuser token (PocketBase → Settings → Tokens).
 * `POCKETBASE_COLLECTION` is the collection name or id, default `haat_data`.
 *
 * The collection is private (all rules locked down), so every request must
 * carry the token. That is why this module is never imported in the browser.
 */

const env = import.meta.env as Record<string, string | undefined>;
const penv = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

const RAW_URL = (env.POCKETBASE_URL ?? penv.POCKETBASE_URL ?? '').trim();
const TOKEN = (env.POCKETBASE_API_KEY ?? penv.POCKETBASE_API_KEY ?? '').trim();
const COLLECTION = (env.POCKETBASE_COLLECTION ?? penv.POCKETBASE_COLLECTION ?? 'haat_data').trim();

type Row = Record<string, unknown>;

function resolveOrigin(): string | null {
  if (!RAW_URL) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(RAW_URL) ? RAW_URL : `https://${RAW_URL}`);
  } catch {
    return null;
  }
  // Tolerate someone pasting .../api/ or a full records URL.
  const path = url.pathname.replace(/\/+$/, '').replace(/\/api(\/.*)?$/, '');
  return url.origin + path;
}

const ORIGIN = resolveOrigin();

export const isConfigured = ORIGIN !== null && TOKEN !== '';

/** What is missing, for logs and the API error message. Empty when fine. */
export function configHint(): string {
  if (!RAW_URL) return 'POCKETBASE_URL is not set';
  if (!ORIGIN) return 'POCKETBASE_URL is not a valid URL';
  if (!TOKEN) return 'POCKETBASE_API_KEY is empty — create a superuser token in PocketBase → Settings → Tokens';
  return '';
}

export function targetInfo(): { mode: string; origin: string; tableId: string } | null {
  return ORIGIN ? { mode: 'pocketbase', origin: ORIGIN, tableId: COLLECTION } : null;
}

/** Resolve the collection name to its id; PocketBase's records API wants the id. */
let collectionId: Promise<string> | null = null;

async function resolveCollectionId(): Promise<string> {
  if (/^pbc_/.test(COLLECTION)) return COLLECTION;
  if (!collectionId) {
    collectionId = (async () => {
      const response = await call(`/api/collections/${encodeURIComponent(COLLECTION)}`);
      const id = typeof response.id === 'string' ? response.id : '';
      if (id) return id;
      throw new Error(`PocketBase collection "${COLLECTION}" has no id`);
    })().catch((error) => {
      collectionId = null;
      throw error;
    });
  }
  return collectionId;
}

async function recordsUrl(query = ''): Promise<string> {
  const origin = ORIGIN;
  if (!origin) throw new Error(`PocketBase is not configured: ${configHint()}`);
  const id = await resolveCollectionId();
  return `${origin}/api/collections/${id}/records${query}`;
}

async function call(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const origin = ORIGIN;
  if (!origin) throw new Error(`PocketBase is not configured: ${configHint()}`);
  const response = await fetch(/^https?:\/\//i.test(path) ? path : `${origin}${path}`, {
    ...init,
    headers: {
      Authorization: TOKEN,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`PocketBase ${response.status} ${response.statusText} — ${text.slice(0, 300)}`.trim());
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function pick<T>(row: Row, keys: string[]): T | undefined {
  for (const key of keys) {
    const exact = row[key];
    if (exact !== undefined && exact !== null && exact !== '') return exact as T;
    const found = Object.keys(row).find((k) => k.toLowerCase() === key.toLowerCase());
    if (found) {
      const value = row[found];
      if (value !== undefined && value !== null && value !== '') return value as T;
    }
  }
  return undefined;
}

const SIZE_FROM_NUMBER: Record<string, TableSize> = { '0': 'small', '1': 'medium', '2': 'large' };
const SIZE_TO_NUMBER: Record<TableSize, number> = { small: 0, medium: 1, large: 2 };

function normaliseSize(value: unknown): TableSize {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw in SIZE_FROM_NUMBER) return SIZE_FROM_NUMBER[raw];
  if (raw === 'big' || raw === 'large') return 'large';
  if (raw === 'medium' || raw === 'mid') return 'medium';
  return 'small';
}

function normaliseState(value: unknown): TableState {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw.startsWith('sold') || raw.startsWith('bought') || raw.startsWith('paid')) return 'bought';
  if (raw.startsWith('reserv') || raw.startsWith('hold')) return 'reserved';
  return 'available';
}

export function normaliseRecord(row: Row): StallRecord {
  const price = pick<number | string>(row, ['price']);
  return {
    rowId: (pick<string | number>(row, ['id', 'Id']) as string | number) ?? null,
    rowKey: 'id',
    table_id: Number(pick<number | string>(row, ['table_id', 'Table ID']) ?? 0),
    location: String(pick<string>(row, ['location']) ?? ''),
    size: normaliseSize(pick(row, ['size'])),
    price: price === undefined || price === '' ? null : Number(price),
    state: normaliseState(pick(row, ['state'])),
    owner_name: (pick<string>(row, ['owner_name']) as string) ?? null,
    owner_email: (pick<string>(row, ['owner_email']) as string) ?? null,
    owner_contact_no: (pick<string>(row, ['owner_contact_number', 'owner_contact_no']) as string) ?? null,
    owner_selling_what: (pick<string>(row, ['owner_selling_what']) as string) ?? null,
    has_owner_been_emailed: String(pick(row, ['has_owner_been_emailed']) ?? '').toLowerCase() === 'true',
  };
}

export function toPublic(record: StallRecord): PublicStall {
  return {
    table_id: record.table_id,
    location: record.location,
    size: record.size,
    price: record.price,
    state: record.state,
    owner_selling_what: record.owner_selling_what,
  };
}

/** Read every row. 70 tables, so one page of 500 is plenty. */
export async function listRecords(): Promise<StallRecord[]> {
  if (!isConfigured) throw new Error(`PocketBase is not configured: ${configHint()}`);
  const url = await recordsUrl('?perPage=500&skipTotal=1');
  const page = await call(url);
  const items = Array.isArray(page.items) ? (page.items as Row[]) : [];
  return items.map(normaliseRecord);
}

async function findByTableId(tableId: number): Promise<StallRecord | null> {
  if (!isConfigured) throw new Error(`PocketBase is not configured: ${configHint()}`);
  const filter = encodeURIComponent(`(table_id=${tableId})`);
  const url = await recordsUrl(`?perPage=1&filter=${filter}`);
  const page = await call(url);
  const items = Array.isArray(page.items) ? (page.items as Row[]) : [];
  const row = items[0];
  return row ? normaliseRecord(row) : null;
}

export class StallTakenError extends Error {}
export class StallMissingError extends Error {}

/**
 * Claim a table. PocketBase updates by record id, so the id from the read is
 * reused; if the row does not exist yet it is created.
 */
export async function reserveTable(
  booking: BookingRequest,
  fallback: { size: TableSize; location: string },
): Promise<void> {
  if (!isConfigured) throw new Error(`PocketBase is not configured: ${configHint()}`);

  const existing = await findByTableId(booking.table_id);
  if (existing && existing.state !== 'available') {
    throw new StallTakenError('That table was just taken.');
  }

  const area = AREA_BY_CODE[fallback.location];
  const adder = area?.adder ?? 0;
  const calculatedPrice = priceFor(fallback.size, adder, fallback.location);

  const updates: Row = {
    location: existing?.location || fallback.location,
    size: SIZE_TO_NUMBER[fallback.size],
    price: calculatedPrice,
    state: 'reserved',
    owner_name: booking.name,
    owner_email: booking.email,
    owner_contact_number: booking.contact,
    owner_selling_what: booking.selling,
    has_owner_been_emailed: 'false',
  };
  if (!updates.location) delete updates.location;

  if (existing && existing.rowId !== null) {
    await call(await recordsUrl(`/${encodeURIComponent(String(existing.rowId))}`), {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  } else {
    await call(await recordsUrl(), {
      method: 'POST',
      body: JSON.stringify({ table_id: booking.table_id, ...updates }),
    });
  }

  // Re-read to make sure we did not lose a race against another booking.
  const after = await findByTableId(booking.table_id);
  if (!after || after.owner_email?.toLowerCase() !== booking.email.toLowerCase()) {
    throw new StallTakenError('Someone else claimed that table first.');
  }
}
