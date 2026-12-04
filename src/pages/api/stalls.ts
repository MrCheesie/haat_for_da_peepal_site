import type { APIRoute } from 'astro';
import { configHint, isConfigured, listRecords, toPublic, targetInfo } from '../../lib/nocodb';
import { demoStalls } from '../../lib/demo';

export const prerender = false;

export const GET: APIRoute = async () => {
  if (!isConfigured) {
    const hint = configHint();
    if (hint) console.warn(`[api/stalls] serving demo data — ${hint}`);
    return Response.json({ source: 'demo', stalls: demoStalls(), warning: hint || undefined });
  }

  try {
    const records = await listRecords();
    const target = targetInfo();
    console.info(`[api/stalls] read ${records.length} rows from ${target?.mode} table ${target?.tableId}`);
    return Response.json(
      { source: 'nocodb', stalls: records.filter((r) => r.table_id > 0).map(toPublic) },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.error('[api/stalls] NocoDB read failed', error);
    return Response.json(
      { error: 'The stall map is unavailable right now. Please try again in a minute.' },
      { status: 502 },
    );
  }
};
