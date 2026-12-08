import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest, formatBrl } from '../lib/api';
import {
  EVENT_STATUS_LABELS,
  formatEventDate,
  parseBrlToCents,
  type OrganizerEvent,
} from '../types/events';

export function OrganizerEventsPage() {
  const { user, loading: authLoading } = useAuth();
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [priceBrl, setPriceBrl] = useState('100,00');
  const [submitting, setSubmitting] = useState(false);

  const loadEvents = useCallback(async () => {
    setError(null);
    try {
      const data = await apiRequest<{ events: OrganizerEvent[] }>('/api/organizer/events');
      setEvents(data.events);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar eventos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === 'organizer') {
      void loadEvents();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadEvents]);

  if (authLoading) {
    return <p className="muted">Carregando...</p>;
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Área do Organizador</h1>
        <p className="alert alert-error">Acesso restrito a organizadores autenticados.</p>
        <Link className="btn" to="/login">
          Entrar
        </Link>
      </div>
    );
  }

  if (user.role !== 'organizer') {
    return (
      <div className="card">
        <h1>Área do Organizador</h1>
        <p className="alert alert-error">Acesso negado. Apenas organizadores podem acessar esta área.</p>
      </div>
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const isoDate = startsAt ? new Date(startsAt).toISOString() : '';
      const priceCents = parseBrlToCents(priceBrl);
      await apiRequest<{ event: OrganizerEvent }>('/api/organizer/events', {
        method: 'POST',
        body: JSON.stringify({
          name,
          startsAt: isoDate,
          location,
          capacity: Number(capacity),
          priceCents,
        }),
      });
      setName('');
      setStartsAt('');
      setLocation('');
      setCapacity('10');
      setPriceBrl('100,00');
      setSuccess('Evento criado como rascunho.');
      await loadEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao criar evento');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <h1>Meus Eventos (Organizador)</h1>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Criar novo evento</h2>
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}
        <form onSubmit={handleCreate}>
          <div className="form-group">
            <label htmlFor="evt-name">Nome do evento</label>
            <input
              id="evt-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="evt-starts">Data e hora de início</label>
            <input
              id="evt-starts"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="evt-location">Local</label>
            <input
              id="evt-location"
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <div className="row">
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="evt-capacity">Lotação</label>
              <input
                id="evt-capacity"
                type="number"
                min={1}
                step={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor="evt-price">Preço (R$)</label>
              <input
                id="evt-price"
                type="text"
                required
                placeholder="100,00"
                value={priceBrl}
                onChange={(e) => setPriceBrl(e.target.value)}
              />
            </div>
          </div>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? 'Criando...' : 'Criar evento'}
          </button>
        </form>
      </section>

      <section>
        <h2>Eventos cadastrados</h2>
        {loading ? (
          <p className="muted">Carregando...</p>
        ) : events.length === 0 ? (
          <div className="card">
            <p className="muted">Você ainda não criou eventos.</p>
          </div>
        ) : (
          events.map((evt) => (
            <article className="card" key={evt.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: '0 0 0.25rem' }}>{evt.name}</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    {formatEventDate(evt.startsAt)} · {evt.location} · {formatBrl(evt.priceCents)} ·
                    Lotação: {evt.capacity} · Vagas disponíveis: {evt.availableSeats}
                  </p>
                </div>
                <div className="row">
                  <span className={`badge badge-${evt.status}`}>{EVENT_STATUS_LABELS[evt.status]}</span>
                  <Link className="btn" to={`/organizer/events/${evt.id}`}>
                    Gerenciar
                  </Link>
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
