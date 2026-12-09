import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../lib/api';
import type { PublicEvent } from '../types/events';

interface BuyTicketFormProps {
  event: PublicEvent;
  onSoldOut: () => Promise<void> | void;
}

export function BuyTicketForm({ event, onSoldOut }: BuyTicketFormProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [cardNumber, setCardNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (event.availableSeats <= 0) {
    return (
      <div className="alert alert-warning" style={{ marginBottom: 0 }}>
        Ingressos esgotados
      </div>
    );
  }

  if (!user) {
    return (
      <Link className="btn" to="/login">
        Entrar para comprar
      </Link>
    );
  }

  if (user.role !== 'participant') {
    return (
      <p className="muted" style={{ margin: 0 }}>
        Compra disponível apenas para contas de participante.
      </p>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await apiRequest<{ ticketId: string; code: string; status: 'pending' }>(
        `/api/events/${event.id}/purchases`,
        {
          method: 'POST',
          body: JSON.stringify({ cardNumber: cardNumber.trim() }),
        },
      );
      navigate('/meus-ingressos');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === 'sold_out')) {
        setError('Ingressos esgotados');
        await onSoldOut();
      } else {
        setError(err instanceof ApiError ? err.message : 'Não foi possível concluir a compra.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <div>
        {error && <div className="alert alert-error">{error}</div>}
        <button
          className="btn"
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          Comprar ingresso
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="form-group">
        <label htmlFor={`card-${event.id}`}>Número do cartão (16 dígitos)</label>
        <input
          id={`card-${event.id}`}
          type="text"
          inputMode="numeric"
          placeholder="4000000000000001"
          required
          value={cardNumber}
          onChange={(e) => setCardNumber(e.target.value)}
        />
      </div>
      <div className="row">
        <button className="btn" type="submit" disabled={submitting}>
          {submitting ? 'Processando...' : 'Confirmar compra'}
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={submitting}
          onClick={() => {
            setError(null);
            setOpen(false);
          }}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
