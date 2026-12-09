export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface PublicEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}

export interface OrganizerEvent extends PublicEvent {
  organizerId: string;
  status: EventStatus;
  occupiedSeats: number;
  cancelledAt: string | null;
}

export function formatEventDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

export function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function parseBrlToCents(raw: string): number {
  const stripped = raw.trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!stripped) return 0;
  const normalized = stripped.includes(',')
    ? stripped.replace(/\./g, '').replace(',', '.')
    : stripped;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const cents = Math.round(num * 100);
  return cents <= 2_147_483_647 ? cents : 0;
}

export function formatCentsInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};
