import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest, formatBrl } from '../lib/api';

export interface EventDashboard {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface EventDashboardPanelProps {
  eventId: string;
  refreshKey: number;
}

export function EventDashboardPanel({ eventId, refreshKey }: EventDashboardPanelProps) {
  const [dashboard, setDashboard] = useState<EventDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) {
        setRefreshing(true);
      }
      setError(null);
      try {
        const data = await apiRequest<{ dashboard: EventDashboard }>(
          `/api/organizer/events/${eventId}/dashboard`,
        );
        setDashboard(data.dashboard);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Não foi possível carregar o painel.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [eventId],
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard, refreshKey]);

  return (
    <section className="card" aria-labelledby="dashboard-heading">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 id="dashboard-heading" style={{ margin: 0 }}>
          Painel do evento
        </h2>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => void loadDashboard(true)}
          disabled={refreshing}
        >
          {refreshing ? 'Atualizando...' : 'Atualizar painel'}
        </button>
      </div>

      {error && (
        <p className="alert alert-error" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          {error}
        </p>
      )}

      {loading && !dashboard ? (
        <p className="muted" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          Carregando indicadores...
        </p>
      ) : dashboard ? (
        <div className="stats-grid">
          <div className="stat-box">
            <span className="stat-label">Confirmados</span>
            <span className="stat-value">{dashboard.confirmed}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Pendentes</span>
            <span className="stat-value">{dashboard.pending}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Check-ins</span>
            <span className="stat-value">{dashboard.checkedIn}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Vagas disponíveis</span>
            <span className="stat-value">{dashboard.availableSeats}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Receita</span>
            <span className="stat-value">{formatBrl(dashboard.revenueCents)}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Estornados</span>
            <span className="stat-value">{dashboard.refunded}</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
