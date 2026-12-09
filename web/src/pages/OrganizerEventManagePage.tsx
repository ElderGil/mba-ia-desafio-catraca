import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EventCancelPanel } from '../components/EventCancelPanel';
import { EventCheckinPanel } from '../components/EventCheckinPanel';
import { EventDashboardPanel } from '../components/EventDashboardPanel';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest, formatBrl } from '../lib/api';
import {
  EVENT_STATUS_LABELS,
  formatCentsInput,
  formatEventDate,
  parseBrlToCents,
  toDatetimeLocalValue,
  type OrganizerEvent,
} from '../types/events';

export function OrganizerEventManagePage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { user, loading: authLoading } = useAuth();
  const [event, setEvent] = useState<OrganizerEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [priceBrl, setPriceBrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const loadEvent = useCallback(async () => {
    if (!eventId) return;
    setAccessError(null);
    try {
      const data = await apiRequest<{ event: OrganizerEvent }>(`/api/organizer/events/${eventId}`);
      setEvent(data.event);
      setName(data.event.name);
      setStartsAt(toDatetimeLocalValue(data.event.startsAt));
      setLocation(data.event.location);
      setCapacity(String(data.event.capacity));
      setPriceBrl(formatCentsInput(data.event.priceCents));
    } catch (err) {
      setEvent(null);
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        setAccessError('Acesso negado ou evento não encontrado.');
      } else {
        setAccessError('Não foi possível carregar este evento.');
      }
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (!authLoading && user?.role === 'organizer') {
      void loadEvent();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadEvent]);

  if (authLoading || loading) {
    return <p className="muted">Carregando...</p>;
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Gestão de Evento</h1>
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
        <h1>Gestão de Evento</h1>
        <p className="alert alert-error">Acesso negado. Apenas organizadores podem acessar esta página.</p>
      </div>
    );
  }

  if (accessError || !event) {
    return (
      <div className="card">
        <h1>Gestão de Evento</h1>
        <p className="alert alert-error">{accessError ?? 'Evento não encontrado.'}</p>
        <Link className="btn btn-secondary" to="/organizer">
          Voltar aos meus eventos
        </Link>
      </div>
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!event) return;
    setActionError(null);
    setActionSuccess(null);
    setSaving(true);
    try {
      const isoDate = startsAt ? new Date(startsAt).toISOString() : '';
      const priceCents = parseBrlToCents(priceBrl);
      const data = await apiRequest<{ event: OrganizerEvent }>(`/api/organizer/events/${event.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          startsAt: isoDate,
          location,
          capacity: Number(capacity),
          priceCents,
        }),
      });
      setEvent(data.event);
      setDashboardRefreshKey((k) => k + 1);
      setActionSuccess('Evento atualizado com sucesso.');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Erro ao atualizar evento');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!event) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      const data = await apiRequest<{ event: OrganizerEvent }>(
        `/api/organizer/events/${event.id}/publish`,
        { method: 'POST' },
      );
      setEvent(data.event);
      setDashboardRefreshKey((k) => k + 1);
      setActionSuccess('Evento publicado com sucesso.');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Erro ao publicar evento');
    }
  }

  const isCancelled = event.status === 'cancelled';

  return (
    <div>
      <p>
        <Link to="/organizer">&larr; Voltar aos meus eventos</Link>
      </p>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ margin: '0 0 0.25rem' }}>{event.name}</h1>
            <p className="muted" style={{ margin: 0 }}>
              ID: <code>{event.id}</code> · {formatEventDate(event.startsAt)} · {event.location} ·{' '}
              {formatBrl(event.priceCents)}
            </p>
          </div>
          <span className={`badge badge-${event.status}`}>{EVENT_STATUS_LABELS[event.status]}</span>
        </div>

        {event.status === 'draft' && (
          <div style={{ marginTop: '1rem' }}>
            <button className="btn" type="button" onClick={handlePublish}>
              Publicar evento
            </button>
          </div>
        )}
      </div>

      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionSuccess && <div className="alert alert-success">{actionSuccess}</div>}

      <EventDashboardPanel eventId={event.id} refreshKey={dashboardRefreshKey} />

      <EventCheckinPanel
        eventId={event.id}
        eventStatus={event.status}
        onCheckinComplete={() => setDashboardRefreshKey((k) => k + 1)}
      />

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Editar evento</h2>
        {isCancelled ? (
          <p className="alert alert-warning">Evento cancelado. Não é possível editar nem republicar.</p>
        ) : (
          <form onSubmit={handleSave}>
            <div className="form-group">
              <label htmlFor="edit-name">Nome</label>
              <input
                id="edit-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="edit-starts">Data e hora de início</label>
              <input
                id="edit-starts"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="edit-location">Local</label>
              <input
                id="edit-location"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="row">
              <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor="edit-capacity">Lotação</label>
                <input
                  id="edit-capacity"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor="edit-price">Preço (R$)</label>
                <input
                  id="edit-price"
                  type="text"
                  required
                  value={priceBrl}
                  onChange={(e) => setPriceBrl(e.target.value)}
                />
              </div>
            </div>
            <button className="btn" type="submit" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        )}
      </section>

      <EventCancelPanel
        eventId={event.id}
        eventStatus={event.status}
        onCancelled={(cancelledEvent, summary) => {
          setEvent(cancelledEvent);
          setActionError(null);
          setActionSuccess(
            `Evento cancelado. Estornados: ${summary.refundedCount}, cancelados: ${summary.cancelledCount}.`,
          );
          setDashboardRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
}
