import type { Pool } from 'pg';
import { computeAvailableSeats, type EventStatus } from './event-seats.js';
import {
  EventConflictError,
  EventForbiddenError,
  EventNotFoundError,
  type OrganizerEventDto,
} from './event-service.js';
import type { TicketStatus } from './purchase-service.js';

export type CheckinReason =
  | 'invalid_ticket'
  | 'event_cancelled'
  | 'not_confirmed'
  | 'already_checked_in'
  | 'allowed';

export interface CheckinResult {
  allowed: boolean;
  reason: CheckinReason;
  code: CheckinReason;
  message: string;
}

export interface CancelEventResult {
  event: OrganizerEventDto;
  refundedCount: number;
  cancelledCount: number;
}

export interface EventDashboardDto {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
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

function toOrganizerEventDto(row: EventRow, occupiedSeats: number): OrganizerEventDto {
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

export async function performCheckin(
  pool: Pool,
  organizerId: string,
  eventId: string,
  rawCode: string,
): Promise<CheckinResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventRes = await client.query<{ id: string; organizer_id: string; status: EventStatus }>(
      'SELECT id, organizer_id, status FROM events WHERE id = $1 FOR KEY SHARE',
      [eventId],
    );
    const event = eventRes.rows[0];
    if (!event) {
      await client.query('ROLLBACK');
      throw new EventNotFoundError();
    }
    if (event.organizer_id !== organizerId) {
      await client.query('ROLLBACK');
      throw new EventForbiddenError();
    }

    const normalizedCode = rawCode.trim().toUpperCase();
    if (!normalizedCode) {
      await client.query('ROLLBACK');
      return {
        allowed: false,
        reason: 'invalid_ticket',
        code: 'invalid_ticket',
        message: 'Ingresso inválido para este evento',
      };
    }

    // 1. Ingresso inexistente ou pertencente a outro evento
    const ticketRes = await client.query<{
      id: string;
      status: TicketStatus;
      checked_in: boolean;
    }>(
      `SELECT id, status, checked_in
       FROM tickets
       WHERE code = $1 AND event_id = $2`,
      [normalizedCode, event.id],
    );

    const ticket = ticketRes.rows[0];
    if (!ticket) {
      await client.query('ROLLBACK');
      return {
        allowed: false,
        reason: 'invalid_ticket',
        code: 'invalid_ticket',
        message: 'Ingresso inválido para este evento',
      };
    }

    // 2. Evento cancelado (avaliado antes do status do ingresso)
    if (event.status === 'cancelled') {
      await client.query('ROLLBACK');
      return {
        allowed: false,
        reason: 'event_cancelled',
        code: 'event_cancelled',
        message: 'Evento cancelado',
      };
    }

    // 3. Ingresso não confirmado
    if (ticket.status !== 'confirmed') {
      await client.query('ROLLBACK');
      return {
        allowed: false,
        reason: 'not_confirmed',
        code: 'not_confirmed',
        message: 'Ingresso não confirmado',
      };
    }

    // 4. Update condicional atômico para prevenir duplo check-in sem alterar status
    const updateRes = await client.query(
      `UPDATE tickets
       SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status = 'confirmed' AND checked_in = FALSE`,
      [ticket.id],
    );

    if ((updateRes.rowCount ?? 0) === 0) {
      const latestEventRes = await client.query<{ status: EventStatus }>(
        'SELECT status FROM events WHERE id = $1',
        [event.id],
      );
      const latestTicketRes = await client.query<{ status: TicketStatus }>(
        'SELECT status FROM tickets WHERE id = $1',
        [ticket.id],
      );
      await client.query('ROLLBACK');

      if (latestEventRes.rows[0]?.status === 'cancelled') {
        return {
          allowed: false,
          reason: 'event_cancelled',
          code: 'event_cancelled',
          message: 'Evento cancelado',
        };
      }
      if (latestTicketRes.rows[0] && latestTicketRes.rows[0].status !== 'confirmed') {
        return {
          allowed: false,
          reason: 'not_confirmed',
          code: 'not_confirmed',
          message: 'Ingresso não confirmado',
        };
      }
      return {
        allowed: false,
        reason: 'already_checked_in',
        code: 'already_checked_in',
        message: 'Ingresso já utilizado',
      };
    }

    await client.query('COMMIT');

    // 5. Entrada liberada
    return {
      allowed: true,
      reason: 'allowed',
      code: 'allowed',
      message: 'Entrada liberada',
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

export async function cancelEvent(
  pool: Pool,
  organizerId: string,
  eventId: string,
): Promise<CancelEventResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // R11: trava a linha do evento (mesmo lock do createPurchase) para cancelamento atômico
    const eventRes = await client.query<EventRow>(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [eventId],
    );
    const event = eventRes.rows[0];
    if (!event) {
      await client.query('ROLLBACK');
      throw new EventNotFoundError();
    }
    if (event.organizer_id !== organizerId) {
      await client.query('ROLLBACK');
      throw new EventForbiddenError();
    }
    if (event.status === 'draft') {
      await client.query('ROLLBACK');
      throw new EventConflictError(
        'event_not_published',
        'Apenas eventos publicados podem ser cancelados',
      );
    }
    if (event.status === 'cancelled') {
      await client.query('ROLLBACK');
      throw new EventConflictError('event_already_cancelled', 'Evento já está cancelado');
    }

    const updatedEventRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [event.id],
    );

    const refundedRes = await client.query(
      `UPDATE tickets
       SET status = 'refunded', updated_at = NOW()
       WHERE event_id = $1 AND status = 'confirmed'`,
      [event.id],
    );

    const cancelledRes = await client.query(
      `UPDATE tickets
       SET status = 'cancelled', updated_at = NOW()
       WHERE event_id = $1 AND status = 'pending'`,
      [event.id],
    );

    await client.query(
      `UPDATE payment_jobs
       SET status = 'ignored', finished_at = NOW()
       WHERE ticket_id IN (SELECT id FROM tickets WHERE event_id = $1)
         AND status IN ('queued', 'processing')`,
      [event.id],
    );

    await client.query('COMMIT');

    const updatedEvent = updatedEventRes.rows[0];
    if (!updatedEvent) {
      throw new Error('Falha ao cancelar evento');
    }

    return {
      event: toOrganizerEventDto(updatedEvent, 0),
      refundedCount: refundedRes.rowCount ?? 0,
      cancelledCount: cancelledRes.rowCount ?? 0,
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

export async function getEventDashboard(
  pool: Pool,
  organizerId: string,
  eventId: string,
): Promise<EventDashboardDto> {
  const eventRes = await pool.query<{
    id: string;
    organizer_id: string;
    capacity: number;
    status: EventStatus;
  }>('SELECT id, organizer_id, capacity, status FROM events WHERE id = $1', [eventId]);

  const event = eventRes.rows[0];
  if (!event) {
    throw new EventNotFoundError();
  }
  if (event.organizer_id !== organizerId) {
    throw new EventForbiddenError();
  }

  const aggRes = await pool.query<{
    confirmed: number;
    pending: number;
    checked_in: number;
    revenue_cents: string;
    refunded: number;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)::int AS checked_in,
       COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)::bigint AS revenue_cents,
       COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded
     FROM tickets
     WHERE event_id = $1`,
    [event.id],
  );

  const row = aggRes.rows[0];
  const confirmed = Number(row?.confirmed ?? 0);
  const pending = Number(row?.pending ?? 0);
  const checkedIn = Number(row?.checked_in ?? 0);
  const revenueCents = Number(row?.revenue_cents ?? 0);
  const refunded = Number(row?.refunded ?? 0);
  const availableSeats = computeAvailableSeats(event.status, event.capacity, confirmed + pending);

  return {
    confirmed,
    pending,
    checkedIn,
    availableSeats,
    revenueCents,
    refunded,
  };
}
