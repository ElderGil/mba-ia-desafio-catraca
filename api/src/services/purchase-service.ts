import type { Pool, PoolClient } from 'pg';
import type { AppConfig } from '../config.js';
import { generateId, generateTicketCode } from '../lib/ids.js';
import { isValidEmail } from './auth-service.js';
import { getOccupiedSeatsCount, type EventStatus } from './event-seats.js';
import { evaluateSimulatedCard, isValidCardNumber } from './gateway-simulator.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export class InvalidPurchaseRequestError extends Error {
  constructor(message = 'Dados de compra inválidos') {
    super(message);
    this.name = 'InvalidPurchaseRequestError';
  }
}

export class EventNotAvailableError extends Error {
  constructor(message = 'Evento indisponível para compra') {
    super(message);
    this.name = 'EventNotAvailableError';
  }
}

export class SoldOutError extends Error {
  constructor(message = 'Ingressos esgotados') {
    super(message);
    this.name = 'SoldOutError';
  }
}

export interface CreatePurchaseInput {
  eventId: string;
  participantId: string | null;
  buyerEmail: string;
  cardNumber: string;
}

export interface PurchaseResult {
  ticketId: string;
  code: string;
  eventId: string;
  status: 'pending';
  priceCents: number;
}

export interface TicketLookupDto {
  ticketId: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
}

export interface ParticipantTicketDto {
  ticketId: string;
  code: string;
  status: TicketStatus;
  checkedIn: boolean;
  priceCents: number;
  eventId: string;
  eventName: string;
  eventStartsAt: string;
  eventLocation: string;
  createdAt: string;
}

interface LockedEventRow {
  id: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
}

async function insertTicketWithUniqueCode(
  client: PoolClient,
  params: {
    eventId: string;
    participantId: string | null;
    buyerEmail: string;
    priceCents: number;
  },
): Promise<{ id: string; code: string }> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const ticketId = generateId('tkt');
    const code = generateTicketCode(8);
    await client.query('SAVEPOINT sp_insert_ticket');
    try {
      await client.query(
        `INSERT INTO tickets (id, event_id, participant_id, buyer_email, code, price_cents, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
        [ticketId, params.eventId, params.participantId, params.buyerEmail, code, params.priceCents],
      );
      await client.query('RELEASE SAVEPOINT sp_insert_ticket');
      return { id: ticketId, code };
    } catch (err: unknown) {
      await client.query('ROLLBACK TO SAVEPOINT sp_insert_ticket');
      const pgErr = err as { code?: string };
      if (pgErr.code === '23505' && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Não foi possível gerar código único para o ingresso');
}

export async function createPurchase(
  pool: Pool,
  config: Pick<AppConfig, 'gatewayFastDelayMs' | 'gatewaySlowDelayMs'>,
  input: CreatePurchaseInput,
): Promise<PurchaseResult> {
  const buyerEmail = input.buyerEmail.trim().toLowerCase();
  const cardNumber = input.cardNumber.trim();

  if (!isValidEmail(buyerEmail) || !isValidCardNumber(cardNumber)) {
    throw new InvalidPurchaseRequestError();
  }

  const decision = evaluateSimulatedCard(cardNumber, config);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // R07: trava a linha do evento para serializar disputas de lotação no mesmo evento
    const eventRes = await client.query<LockedEventRow>(
      'SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE',
      [input.eventId],
    );

    const event = eventRes.rows[0];
    if (!event || event.status !== 'published') {
      await client.query('ROLLBACK');
      throw new EventNotAvailableError();
    }

    const occupied = await getOccupiedSeatsCount(client, event.id);
    if (occupied >= event.capacity) {
      await client.query('ROLLBACK');
      throw new SoldOutError();
    }

    const inserted = await insertTicketWithUniqueCode(client, {
      eventId: event.id,
      participantId: input.participantId,
      buyerEmail,
      priceCents: event.price_cents,
    });

    const jobId = generateId('job');
    await client.query(
      `INSERT INTO payment_jobs (id, ticket_id, card_last4, status, scheduled_outcome, due_at)
       VALUES ($1, $2, $3, 'queued', $4, NOW() + ($5::int * interval '1 millisecond'))`,
      [jobId, inserted.id, decision.last4, decision.outcome, decision.delayMs],
    );

    await client.query('COMMIT');

    return {
      ticketId: inserted.id,
      code: inserted.code,
      eventId: event.id,
      status: 'pending',
      priceCents: event.price_cents,
    };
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

export async function getTicketById(pool: Pool, ticketId: string): Promise<TicketLookupDto | null> {
  const res = await pool.query<{
    id: string;
    code: string;
    event_id: string;
    status: TicketStatus;
    checked_in: boolean;
  }>(
    `SELECT id, code, event_id, status, checked_in
     FROM tickets
     WHERE id = $1`,
    [ticketId],
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    ticketId: row.id,
    code: row.code,
    eventId: row.event_id,
    status: row.status,
    checkedIn: row.checked_in,
  };
}

export async function listTicketsByParticipant(
  pool: Pool,
  participantId: string,
): Promise<ParticipantTicketDto[]> {
  const res = await pool.query<{
    id: string;
    code: string;
    status: TicketStatus;
    checked_in: boolean;
    price_cents: number;
    event_id: string;
    event_name: string;
    event_starts_at: Date;
    event_location: string;
    created_at: Date;
  }>(
    `SELECT
       t.id,
       t.code,
       t.status,
       t.checked_in,
       t.price_cents,
       t.event_id,
       e.name AS event_name,
       e.starts_at AS event_starts_at,
       e.location AS event_location,
       t.created_at
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     WHERE t.participant_id = $1
     ORDER BY t.created_at DESC`,
    [participantId],
  );

  return res.rows.map((row) => ({
    ticketId: row.id,
    code: row.code,
    status: row.status,
    checkedIn: row.checked_in,
    priceCents: row.price_cents,
    eventId: row.event_id,
    eventName: row.event_name,
    eventStartsAt: row.event_starts_at.toISOString(),
    eventLocation: row.event_location,
    createdAt: row.created_at.toISOString(),
  }));
}
