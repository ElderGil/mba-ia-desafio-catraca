import { useState } from 'react';
import { ApiError, apiRequest } from '../lib/api';
import type { EventStatus, OrganizerEvent } from '../types/events';

interface CancelEventResponse {
  event: OrganizerEvent;
  refundedCount: number;
  cancelledCount: number;
}

interface EventCancelPanelProps {
  eventId: string;
  eventStatus: EventStatus;
  onCancelled: (
    event: OrganizerEvent,
    summary: { refundedCount: number; cancelledCount: number },
  ) => void;
}

export function EventCancelPanel({
  eventId,
  eventStatus,
  onCancelled,
}: EventCancelPanelProps) {
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmCancel() {
    setError(null);
    setCancelling(true);
    try {
      const data = await apiRequest<CancelEventResponse>(
        `/api/organizer/events/${eventId}/cancel`,
        { method: 'POST' },
      );
      setConfirming(false);
      onCancelled(data.event, {
        refundedCount: data.refundedCount,
        cancelledCount: data.cancelledCount,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao cancelar evento.');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="card" aria-labelledby="cancel-heading">
      <h2 id="cancel-heading" style={{ marginTop: 0 }}>
        Cancelamento do evento
      </h2>

      {eventStatus === 'cancelled' ? (
        <p className="alert alert-warning" style={{ marginBottom: 0 }}>
          Evento cancelado. Esta ação é irreversível.
        </p>
      ) : eventStatus === 'draft' ? (
        <p className="muted" style={{ marginBottom: 0 }}>
          Apenas eventos publicados podem ser cancelados.
        </p>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Ao cancelar, o evento sai da vitrine, novas compras são bloqueadas, ingressos confirmados
            são estornados e ingressos pendentes são cancelados. Esta ação é irreversível.
          </p>

          {error && (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          )}

          {!confirming ? (
            <button
              className="btn btn-danger"
              type="button"
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
            >
              Cancelar evento
            </button>
          ) : (
            <div className="alert alert-warning" role="alertdialog" aria-label="Confirmar cancelamento">
              <p style={{ marginTop: 0 }}>
                Tem certeza que deseja cancelar este evento? Esta operação não pode ser desfeita.
              </p>
              <div className="row">
                <button
                  className="btn btn-danger"
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleConfirmCancel()}
                >
                  {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={cancelling}
                  onClick={() => setConfirming(false)}
                >
                  Voltar
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
