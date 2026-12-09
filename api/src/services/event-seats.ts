import type { Pool, PoolClient } from 'pg';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export async function getOccupiedSeatsCount(
  client: Pool | PoolClient,
  eventId: string,
): Promise<number> {
  const res = await client.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM tickets
     WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return res.rows[0]?.cnt ?? 0;
}

export async function getOccupiedSeatsMap(
  client: Pool | PoolClient,
  eventIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (eventIds.length === 0) return map;

  const res = await client.query<{ event_id: string; cnt: number }>(
    `SELECT event_id, COUNT(*)::int AS cnt
     FROM tickets
     WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed')
     GROUP BY event_id`,
    [eventIds],
  );

  for (const row of res.rows) {
    map.set(row.event_id, row.cnt);
  }
  return map;
}

export function computeAvailableSeats(
  status: EventStatus,
  capacity: number,
  occupiedSeats: number,
): number {
  if (status === 'cancelled') {
    return 0;
  }
  return Math.max(0, capacity - occupiedSeats);
}
