import { useCallback, useEffect, useState } from 'react';
import { BuyTicketForm } from '../components/BuyTicketForm';
import { apiRequest, formatBrl } from '../lib/api';
import { formatEventDate, type PublicEvent } from '../types/events';

export function ShowcasePage() {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setError(null);
    try {
      const data = await apiRequest<{ events: PublicEvent[] }>('/api/events');
      setEvents(data.events);
    } catch {
      setError('Não foi possível carregar os eventos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <div>
      <h1>Vitrine de Eventos</h1>
      {error && <div className="alert alert-error">{error}</div>}
      {loading ? (
        <p className="muted">Carregando eventos...</p>
      ) : events.length === 0 ? (
        <div className="card">
          <p className="muted">Nenhum evento publicado no momento.</p>
        </div>
      ) : (
        <div className="grid">
          {events.map((evt) => (
            <article className="card" key={evt.id}>
              <h2 style={{ marginTop: 0 }}>{evt.name}</h2>
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                Data: {formatEventDate(evt.startsAt)}
              </p>
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                Local: {evt.location}
              </p>
              <p style={{ fontWeight: 700, margin: '0.5rem 0' }}>{formatBrl(evt.priceCents)}</p>
              <p className="muted" style={{ margin: '0.25rem 0 0.75rem' }}>
                Vagas disponíveis: <strong>{evt.availableSeats}</strong>
              </p>
              <BuyTicketForm event={evt} onSoldOut={loadEvents} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
