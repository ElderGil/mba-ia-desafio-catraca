import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest, formatBrl } from '../lib/api';
import { formatEventDate } from '../types/events';
import { getTicketStatusLabel, type ParticipantTicket } from '../utils/ticket-status';

export function MyTicketsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tickets, setTickets] = useState<ParticipantTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setError(null);
    try {
      const data = await apiRequest<{ tickets: ParticipantTicket[] }>('/api/me/tickets');
      setTickets(data.tickets);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar seus ingressos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === 'participant') {
      void loadTickets();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadTickets]);

  if (authLoading) {
    return <p className="muted">Carregando...</p>;
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Meus ingressos</h1>
        <p className="alert alert-error">Acesso restrito a participantes autenticados.</p>
        <Link className="btn" to="/login">
          Entrar
        </Link>
      </div>
    );
  }

  if (user.role !== 'participant') {
    return (
      <div className="card">
        <h1>Meus ingressos</h1>
        <p className="alert alert-error">
          Acesso negado. Apenas participantes podem visualizar esta página.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>Meus ingressos</h1>
        <button className="btn btn-secondary" type="button" onClick={() => void loadTickets()}>
          Atualizar
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <p className="muted">Carregando ingressos...</p>
      ) : tickets.length === 0 ? (
        <div className="card">
          <p className="muted">Você ainda não comprou nenhum ingresso.</p>
          <Link className="btn" to="/">
            Explorar vitrine
          </Link>
        </div>
      ) : (
        <div>
          {tickets.map((ticket) => (
            <article className="card" key={ticket.ticketId}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ margin: '0 0 0.25rem' }}>{ticket.eventName}</h2>
                  <p className="muted" style={{ margin: '0.15rem 0' }}>
                    Data: {formatEventDate(ticket.eventStartsAt)} · Local: {ticket.eventLocation}
                  </p>
                  <p className="muted" style={{ margin: '0.15rem 0' }}>
                    Valor pago: <strong>{formatBrl(ticket.priceCents)}</strong>
                  </p>
                  <p style={{ margin: '0.5rem 0 0' }}>
                    Código do ingresso: <code>{ticket.code}</code>
                  </p>
                </div>
                <div className="row">
                  <span className={`badge badge-${ticket.status}`}>
                    {getTicketStatusLabel(ticket.status)}
                  </span>
                  <span className={ticket.checkedIn ? 'badge badge-confirmed' : 'badge'}>
                    {ticket.checkedIn ? 'Check-in realizado' : 'Sem check-in'}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
