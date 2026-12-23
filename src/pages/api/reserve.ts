import type { APIRoute } from 'astro';
import { backend, configHint, isConfigured, reserveTable, StallTakenError } from '../../lib/store';
import { REGISTRATIONS_CLOSED } from '../../config';
import { demoReserve } from '../../lib/demo';
import { SLOTS } from '../../lib/map';
import type { BookingRequest, TableSize } from '../../lib/types';

export const prerender = false;

const hits = new Map<string, number[]>();

/** Very small abuse guard: 6 booking attempts per IP per minute. */
function tooManyAttempts(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 6;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+()\d\s-]{7,20}$/;
const VALID_SIZES = new Set<TableSize>(['small', 'medium', 'large']);

function clean(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (REGISTRATIONS_CLOSED) {
    return Response.json(
      { error: 'Table registrations are closed. See you at the haat!' },
      { status: 403 },
    );
  }
  const ip = clientAddress ?? 'unknown';
  if (tooManyAttempts(ip)) {
    return Response.json({ error: 'Too many attempts. Please try again in a minute.' }, { status: 429 });
  }

  let body: Partial<BookingRequest>;
  try {
    body = (await request.json()) as Partial<BookingRequest>;
  } catch {
    return Response.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }

  const tableId = Number(body.table_id);
  const rawSize = String(body.size ?? '').trim().toLowerCase() as TableSize;
  const booking: BookingRequest = {
    table_id: tableId,
    size: rawSize,
    email: clean(body.email, 120).toLowerCase(),
    name: clean(body.name, 80),
    contact: clean(body.contact, 20),
    selling: clean(body.selling, 120),
  };

  const slot = SLOTS.find((candidate) => candidate.tableId === tableId);
  if (!slot) return Response.json({ error: 'That table is not on the map.' }, { status: 400 });
  if (!VALID_SIZES.has(booking.size)) {
    return Response.json({ error: 'Choose a valid table size (small, medium or big).' }, { status: 400 });
  }
  if (!EMAIL.test(booking.email)) return Response.json({ error: 'Enter a valid email address.' }, { status: 400 });
  if (booking.name.length < 2) return Response.json({ error: 'Tell us your name.' }, { status: 400 });
  if (!PHONE.test(booking.contact)) return Response.json({ error: 'Enter a valid phone number.' }, { status: 400 });
  if (booking.selling.length < 2) {
    return Response.json({ error: 'Tell us what you are selling.' }, { status: 400 });
  }

  if (!isConfigured) {
    const hint = configHint();
    if (hint) console.warn(`[api/reserve] using demo store — ${hint}`);
    const result = demoReserve(tableId, booking.size, booking.selling, booking.email);
    if (result === 'taken') {
      return Response.json({ error: 'That table was just taken. Pick another one.' }, { status: 409 });
    }
    return Response.json({ ok: true, demo: true, table_id: tableId });
  }

  try {
    // `reserveTable` re-reads the row and rejects anything not available, so a
    // separate full-table read here would only add a round trip.
    await reserveTable(booking, { size: booking.size, location: slot.area });
    return Response.json({ ok: true, table_id: tableId });
  } catch (error) {
    if (error instanceof StallTakenError) {
      return Response.json({ error: 'That table was just taken. Pick another one.' }, { status: 409 });
    }
    console.error(`[api/reserve] ${backend} write failed`, error);
    return Response.json(
      { error: 'We could not hold that table. Please try again or contact us.' },
      { status: 502 },
    );
  }
};
