import type { Pool } from 'pg';
import { generateId } from '../lib/ids.js';
import {
  computeAvailableSeats,
  getOccupiedSeatsCount,
  getOccupiedSeatsMap,
  type EventStatus,
} from './event-seats.js';

export class EventValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EventValidationError';
  }
}

export class EventNotFoundError extends Error {
  constructor(message = 'Evento não encontrado') {
    super(message);
    this.name = 'EventNotFoundError';
  }
}

export class EventForbiddenError extends Error {
  constructor(message = 'Acesso negado') {
    super(message);
    this.name = 'EventForbiddenError';
  }
}

export class EventConflictError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'EventConflictError';
    this.code = code;
  }
}

interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
  cancelled_at: Date | null;
}

export interface PublicEventDto {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}

export interface OrganizerEventDto extends PublicEventDto {
  organizerId: string;
  status: EventStatus;
  occupiedSeats: number;
  cancelledAt: string | null;
}

export interface EventMutationInput {
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

const MAX_INT4 = 2_147_483_647;

function validateEventFields(input: EventMutationInput): {
  name: string;
  startsAt: Date;
  location: string;
  capacity: number;
  priceCents: number;
} {
  const name = input.name.trim();
  const location = input.location.trim();

  if (!name) {
    throw new EventValidationError('Nome do evento é obrigatório');
  }
  if (!location) {
    throw new EventValidationError('Local do evento é obrigatório');
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > MAX_INT4) {
    throw new EventValidationError('Lotação deve ser um número inteiro entre 1 e 2147483647');
  }
  if (!Number.isInteger(input.priceCents) || input.priceCents < 1 || input.priceCents > MAX_INT4) {
    throw new EventValidationError('Preço deve ser maior que zero e dentro do limite suportado');
  }

  const startsAt = new Date(input.startsAt);
  if (Number.isNaN(startsAt.getTime())) {
    throw new EventValidationError('Data e hora de início inválidas');
  }
  if (startsAt.getTime() <= Date.now()) {
    throw new EventValidationError('A data de início deve estar no futuro');
  }

  return {
    name,
    startsAt,
    location,
    capacity: input.capacity,
    priceCents: input.priceCents,
  };
}

function toOrganizerDto(row: EventRow, occupiedSeats: number): OrganizerEventDto {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: row.starts_at.toISOString(),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    occupiedSeats,
    availableSeats: computeAvailableSeats(row.status, row.capacity, occupiedSeats),
    cancelledAt: row.cancelled_at ? row.cancelled_at.toISOString() : null,
  };
}

function toPublicDto(row: EventRow, occupiedSeats: number): PublicEventDto {
  return {
    id: row.id,
    name: row.name,
    startsAt: row.starts_at.toISOString(),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    availableSeats: computeAvailableSeats(row.status, row.capacity, occupiedSeats),
  };
}

export async function createEvent(
  pool: Pool,
  organizerId: string,
  input: EventMutationInput,
): Promise<OrganizerEventDto> {
  const valid = validateEventFields(input);
  const id = generateId('evt');

  const res = await pool.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
     RETURNING *`,
    [id, organizerId, valid.name, valid.startsAt, valid.location, valid.capacity, valid.priceCents],
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error('Falha ao criar evento');
  }
  return toOrganizerDto(row, 0);
}

export async function listPublicEvents(pool: Pool): Promise<PublicEventDto[]> {
  const res = await pool.query<EventRow>(
    `SELECT * FROM events
     WHERE status = 'published'
     ORDER BY starts_at ASC, created_at ASC`,
  );

  const occupiedMap = await getOccupiedSeatsMap(
    pool,
    res.rows.map((r) => r.id),
  );

  return res.rows.map((row) => toPublicDto(row, occupiedMap.get(row.id) ?? 0));
}

export async function listOrganizerEvents(
  pool: Pool,
  organizerId: string,
): Promise<OrganizerEventDto[]> {
  const res = await pool.query<EventRow>(
    `SELECT * FROM events
     WHERE organizer_id = $1
     ORDER BY created_at DESC`,
    [organizerId],
  );

  const occupiedMap = await getOccupiedSeatsMap(
    pool,
    res.rows.map((r) => r.id),
  );

  return res.rows.map((row) => toOrganizerDto(row, occupiedMap.get(row.id) ?? 0));
}

export async function getOrganizerEvent(
  pool: Pool,
  organizerId: string,
  eventId: string,
): Promise<OrganizerEventDto> {
  const res = await pool.query<EventRow>('SELECT * FROM events WHERE id = $1', [eventId]);
  const row = res.rows[0];
  if (!row) {
    throw new EventNotFoundError();
  }
  if (row.organizer_id !== organizerId) {
    throw new EventForbiddenError();
  }

  const occupiedSeats = await getOccupiedSeatsCount(pool, row.id);
  return toOrganizerDto(row, occupiedSeats);
}

export async function updateOrganizerEvent(
  pool: Pool,
  organizerId: string,
  eventId: string,
  patch: Partial<EventMutationInput>,
): Promise<OrganizerEventDto> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<EventRow>('SELECT * FROM events WHERE id = $1 FOR UPDATE', [eventId]);
    const row = res.rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      throw new EventNotFoundError();
    }
    if (row.organizer_id !== organizerId) {
      await client.query('ROLLBACK');
      throw new EventForbiddenError();
    }
    if (row.status === 'cancelled') {
      await client.query('ROLLBACK');
      throw new EventConflictError('event_cancelled', 'Evento cancelado não pode ser editado');
    }

    const merged: EventMutationInput = {
      name: patch.name ?? row.name,
      startsAt: patch.startsAt ?? row.starts_at.toISOString(),
      location: patch.location ?? row.location,
      capacity: patch.capacity ?? row.capacity,
      priceCents: patch.priceCents ?? row.price_cents,
    };

    const valid = validateEventFields(merged);
    const occupiedSeats = await getOccupiedSeatsCount(client, row.id);
    if (valid.capacity < occupiedSeats) {
      await client.query('ROLLBACK');
      throw new EventConflictError(
        'capacity_below_occupied',
        `A lotação não pode ser menor que as vagas ocupadas (${occupiedSeats})`,
      );
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET name = $2, starts_at = $3, location = $4, capacity = $5, price_cents = $6, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [row.id, valid.name, valid.startsAt, valid.location, valid.capacity, valid.priceCents],
    );

    await client.query('COMMIT');
    const updated = updatedRes.rows[0];
    if (!updated) {
      throw new Error('Falha ao atualizar evento');
    }
    return toOrganizerDto(updated, occupiedSeats);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // transação já encerrada
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function publishOrganizerEvent(
  pool: Pool,
  organizerId: string,
  eventId: string,
): Promise<OrganizerEventDto> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<EventRow>('SELECT * FROM events WHERE id = $1 FOR UPDATE', [eventId]);
    const row = res.rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      throw new EventNotFoundError();
    }
    if (row.organizer_id !== organizerId) {
      await client.query('ROLLBACK');
      throw new EventForbiddenError();
    }
    if (row.status === 'cancelled') {
      await client.query('ROLLBACK');
      throw new EventConflictError('event_cancelled', 'Evento cancelado não pode ser republicado');
    }
    if (row.starts_at.getTime() <= Date.now()) {
      await client.query('ROLLBACK');
      throw new EventValidationError('A data de início deve estar no futuro para publicar');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'published', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [row.id],
    );

    const occupiedSeats = await getOccupiedSeatsCount(client, row.id);
    await client.query('COMMIT');
    const updated = updatedRes.rows[0];
    if (!updated) {
      throw new Error('Falha ao publicar evento');
    }
    return toOrganizerDto(updated, occupiedSeats);
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // transação já encerrada
    }
    throw err;
  } finally {
    client.release();
  }
}
