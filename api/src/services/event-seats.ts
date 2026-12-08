import type { Pool, PoolClient } from 'pg';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export async function getOccupiedSeatsCount(
  _client: Pool | PoolClient,
  _eventId: string,
): Promise<number> {
  // Estendido na F03 para contar ingressos pending + confirmed.
  return 0;
}

export async function getOccupiedSeatsMap(
  _client: Pool | PoolClient,
  _eventIds: string[],
): Promise<Map<string, number>> {
  // Estendido na F03 para agregar vagas ocupadas por evento.
  return new Map<string, number>();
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
