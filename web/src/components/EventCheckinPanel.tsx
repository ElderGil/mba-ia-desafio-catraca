import { useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '../lib/api';
import type { EventStatus } from '../types/events';

interface CheckinResponse {
  allowed: boolean;
  reason: string;
  code?: string;
  message: string;
}

interface EventCheckinPanelProps {
  eventId: string;
  eventStatus: EventStatus;
  onCheckinComplete: () => void;
}

export function EventCheckinPanel({
  eventId,
  eventStatus,
  onCheckinComplete,
}: EventCheckinPanelProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckinResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<CheckinResponse>(`/api/organizer/events/${eventId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setResult(data);
      if (data.allowed) {
        setCode('');
      }
      onCheckinComplete();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao validar check-in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="checkin-heading">
      <h2 id="checkin-heading" style={{ marginTop: 0 }}>
        Check-in de ingressos
      </h2>

      {eventStatus === 'cancelled' && (
        <p className="alert alert-warning">
          Evento cancelado. Novas entradas não são permitidas para este evento.
        </p>
      )}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="checkin-code">Código do ingresso</label>
          <input
            id="checkin-code"
            type="text"
            placeholder="Ex: AB12CD34"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? 'Validando...' : 'Validar check-in'}
        </button>
      </form>

      {error && (
        <p className="alert alert-error" role="alert" style={{ marginTop: '1rem', marginBottom: 0 }}>
          {error}
        </p>
      )}

      {result && (
        <p
          className={`alert ${result.allowed ? 'alert-success' : 'alert-error'}`}
          role="status"
          aria-live="polite"
          style={{ marginTop: '1rem', marginBottom: 0 }}
        >
          {result.message}
        </p>
      )}
    </section>
  );
}
