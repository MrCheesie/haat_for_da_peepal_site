import type { BookingRequest, PublicStall, StallRecord, TableSize, TableState } from './types';
import { AREA_BY_CODE } from './map';
import { priceFor } from './pricing';

/**
 * Server-only NocoDB access. Never import this from a component that ships to
 * the browser: the API token lives in the environment.
 *
 * `NOCODB_URL` may be any of:
 *   - a NocoDB v3 data URL  https://app.nocodb.com/api/v3/data/<baseId>/<tableId>/records
 *   - a v2 table URL        https://app.nocodb.com/api/v2/tables/<tableId>
 *   - a bare instance URL   https://app.nocodb.com   (+ NOCODB_TABLE_ID)
 * The table id is taken from the URL when it contains one, so pasting the URL
 * straight out of NocoDB is enough.
 */

const env = import.meta.env as Record<string, string | undefined>;
const penv = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

const RAW_URL = (env.NOCODB_URL ?? penv.NOCODB_URL ?? '').trim();
const TOKEN = (env.NOCODB_API_TOKEN ?? penv.NOCODB_API_TOKEN ?? '').trim();
const TABLE_ENV = (env.NOCODB_TABLE_ID ?? penv.NOCODB_TABLE_ID ?? '').trim();

type Row = Record<string, unknown>;

interface Target {
  mode: 'v3' | 'v2';
  /** Origin plus any sub-path the instance is mounted on, e.g. https://host/nocodb */
  origin: string;
  baseId: string;
  tableId: string;
}

function resolveTarget(): Target | null {
  if (!RAW_URL || !TOKEN) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(RAW_URL) ? RAW_URL : `https://${RAW_URL}`);
  } catch {
    return null;
  }
  const path = url.pathname.replace(/\/+$/, '');
  const mount = path.split('/api/')[0] ?? '';
  const origin = url.origin + mount;

  const v3 = path.match(/\/api\/v3\/data\/([^/]+)\/([^/]+)/);
  if (v3) return { mode: 'v3', origin, baseId: v3[1], tableId: v3[2] };

  const v2 = path.match(/\/api\/v2\/(?:tables|db\/data)\/([^/]+)/);
  const tableId = v2?.[1] ?? TABLE_ENV;
  if (!tableId) return null;
  return { mode: 'v2', origin, baseId: '', tableId };
}

const TARGET = resolveTarget();

export const isConfigured = TARGET !== null;

/** What is missing, for logs and the API error message. Empty when fine. */
export function configHint(): string {
  if (!RAW_URL) return 'NOCODB_URL is not set';
  if (!TOKEN) return 'NOCODB_API_TOKEN is empty — create a token in NocoDB under Account Settings → Tokens';
  if (!TARGET) return 'NOCODB_URL has no table id in it and NOCODB_TABLE_ID is empty';
  return '';
}

/** v3 exposes the table id straight from the pasted URL; v2 needs it explicitly. */
export function targetInfo(): { mode: string; origin: string; tableId: string } | null {
  return TARGET ? { mode: TARGET.mode, origin: TARGET.origin, tableId: TARGET.tableId } : null;
}

function recordsUrl(target: Target, query = ''): string {
  const root =
    target.mode === 'v3'
      ? `${target.origin}/api/v3/data/${target.baseId}/${target.tableId}/records`
      : `${target.origin}/api/v2/tables/${target.tableId}/records`;
  return `${root}${query}`;
}

function absolute(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return origin + url;
  return `https://${url}`;
}

async function call(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'xc-token': TOKEN,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`NocoDB ${response.status} ${response.statusText} — ${text.slice(0, 300)}`.trim());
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

function hasKey(row: Row, key: string): boolean {
  return Object.keys(row).some((k) => k.toLowerCase() === key.toLowerCase());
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

/** v3 nests field values under `fields`; flatten so both APIs look the same. */
function flatten(record: Row): Row {
  const fields = (record.fields ?? {}) as Row;
  const flat: Row = { ...fields };
  if (record.id !== undefined && record.id !== null) flat.Id = record.id;
  return flat;
}

export function normaliseRecord(row: Row): StallRecord {
  const price = pick<number | string>(row, ['price']);
  return {
    rowId: (pick<string | number>(row, ['Id', 'ID', 'id']) ?? pick<string | number>(row, ['table_id'])) ?? null,
    rowKey: hasKey(row, 'Id') || hasKey(row, 'id') ? 'Id' : 'table_id',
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

/** Read every row. The fair is small enough that one pass covers it. */
export async function listRecords(): Promise<StallRecord[]> {
  const target = TARGET;
  if (!target) throw new Error(`NocoDB is not configured: ${configHint()}`);

  const rows: Row[] = [];

  if (target.mode === 'v3') {
    // v3 hands back a `next` URL; follow it until it is null.
    let url: string | null = recordsUrl(target, '?limit=100');
    let guard = 0;
    while (url && guard < 50) {
      guard += 1;
      const page = await call(url);
      const records = Array.isArray(page.records) ? (page.records as Row[]) : [];
      rows.push(...records.map(flatten));
      const next = typeof page.next === 'string' && page.next ? page.next : '';
      if (!records.length || !next) break;
      url = absolute(next, target.origin);
    }
  } else {
    const limit = 1000;
    for (let offset = 0; offset < 10_000; offset += limit) {
      const page = await call(recordsUrl(target, `?limit=${limit}&offset=${offset}`));
      const list = Array.isArray(page.list) ? (page.list as Row[]) : [];
      rows.push(...list);
      if (list.length < limit) break;
    }
  }

  return rows.map(normaliseRecord);
}

async function findByTableId(tableId: number): Promise<StallRecord | null> {
  const target = TARGET;
  if (!target) throw new Error(`NocoDB is not configured: ${configHint()}`);
  const where = encodeURIComponent(`(table_id,eq,${tableId})`);
  const page = await call(recordsUrl(target, `?limit=1&where=${where}`));
  const list =
    target.mode === 'v3'
      ? Array.isArray(page.records)
        ? (page.records as Row[]).map(flatten)
        : []
      : Array.isArray(page.list)
        ? (page.list as Row[])
        : [];
  const row = list[0];
  return row ? normaliseRecord(row) : null;
}

export class StallTakenError extends Error {}
export class StallMissingError extends Error {}

/**
 * Claim a table. Uses the record's own primary key for the update so it works
 * whether the table is keyed on `Id` or on `table_id`.
 */
export async function reserveTable(
  booking: BookingRequest,
  fallback: { size: TableSize; location: string },
): Promise<void> {
  const target = TARGET;
  if (!target) throw new Error(`NocoDB is not configured: ${configHint()}`);

  const existing = await findByTableId(booking.table_id);
  if (existing && existing.state !== 'available') {
    throw new StallTakenError('That table was just taken.');
  }

  // Calculate price from area adder + base price for size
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

  if (target.mode === 'v3') {
    // v3: fields live under `fields`, and the row id goes in the body.
    if (existing && existing.rowId !== null) {
      await call(recordsUrl(target), {
        method: 'PATCH',
        body: JSON.stringify({ id: existing.rowId, fields: updates }),
      });
    } else {
      await call(recordsUrl(target), {
        method: 'POST',
        body: JSON.stringify({ fields: { table_id: booking.table_id, ...updates } }),
      });
    }
  } else if (existing) {
    await call(recordsUrl(target), {
      method: 'PATCH',
      body: JSON.stringify({ ...updates, [existing.rowKey]: existing.rowId }),
    });
  } else {
    await call(recordsUrl(target), {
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
