import * as nocodb from './nocodb';
import * as pocketbase from './pocketbase';
import type { BookingRequest, PublicStall, StallRecord, TableSize } from './types';

/**
 * One small seam between the site and its database.
 *
 * Both backends expose the same functions, so switching is a single env var:
 *
 *   DATA_BACKEND=pocketbase   (default — reads POCKETBASE_URL + POCKETBASE_API_KEY)
 *   DATA_BACKEND=nocodb       (reads NOCODB_URL + NOCODB_API_TOKEN)
 *
 * Nothing else in the app imports `./nocodb` or `./pocketbase` directly, so
 * going back to NocoDB later is just changing that variable. The NocoDB client
 * is kept in the repo untouched for exactly that reason.
 */

const env = import.meta.env as Record<string, string | undefined>;
const penv = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

function read(key: string): string {
  return (env[key] ?? penv[key] ?? '').trim().toLowerCase();
}

export type Backend = 'pocketbase' | 'nocodb';

function chooseBackend(): Backend {
  const explicit = read('DATA_BACKEND');
  if (explicit === 'nocodb') return 'nocodb';
  if (explicit === 'pocketbase') return 'pocketbase';
  // No override: prefer PocketBase if it has credentials, else fall back to NocoDB.
  const pbReady = read('POCKETBASE_URL') !== '' && read('POCKETBASE_API_KEY') !== '';
  return pbReady ? 'pocketbase' : 'nocodb';
}

export const backend: Backend = chooseBackend();
export const backendLabel = backend === 'pocketbase' ? 'PocketBase' : 'NocoDB';

const impl = backend === 'pocketbase' ? pocketbase : nocodb;

export const isConfigured: boolean = impl.isConfigured;
export const StallTakenError = impl.StallTakenError;

export function configHint(): string {
  return impl.configHint();
}

export function targetInfo(): { mode: string; origin: string; tableId: string } | null {
  return impl.targetInfo();
}

export function listRecords(): Promise<StallRecord[]> {
  return impl.listRecords();
}

export function reserveTable(
  booking: BookingRequest,
  fallback: { size: TableSize; location: string },
): Promise<void> {
  return impl.reserveTable(booking, fallback);
}

export function toPublic(record: StallRecord): PublicStall {
  return impl.toPublic(record);
}
