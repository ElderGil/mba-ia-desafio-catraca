export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export function getTicketStatusLabel(status: TicketStatus): string {
  return TICKET_STATUS_LABELS[status];
}

export interface ParticipantTicket {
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
