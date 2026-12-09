import type { Pool } from 'pg';
import type { GatewayOutcome } from './gateway-simulator.js';

interface ClaimedJobRow {
  id: string;
  ticket_id: string;
  scheduled_outcome: GatewayOutcome;
}

export class PaymentWorker {
  private readonly pool: Pool;
  private readonly pollIntervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private tickInFlight: Promise<void> | null = null;

  constructor(pool: Pool, pollIntervalMs = 200) {
    this.pool = pool;
    this.pollIntervalMs = pollIntervalMs;
  }

  start(): void {
    if (this.running) return;
    this.running = true;

    // Recupera jobs que ficaram presos em processing após eventual restart
    void this.recoverStaleJobs().then(() => {
      if (!this.running) return;
      this.timer = setInterval(() => {
        void this.tick();
      }, this.pollIntervalMs);
    });
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.tickInFlight) {
      await this.tickInFlight;
    }
  }

  private async recoverStaleJobs(): Promise<void> {
    try {
      await this.pool.query(
        `UPDATE payment_jobs
         SET status = 'queued'
         WHERE status = 'processing' AND finished_at IS NULL`,
      );
    } catch {
      // ignora em caso de encerramento rápido
    }
  }

  private tick(): Promise<void> {
    if (this.tickInFlight) {
      return this.tickInFlight;
    }
    const work = this.processDueJobs()
      .then(() => undefined)
      .catch((err) => {
        if (this.running) {
          console.error('[payment-worker] Erro ao processar fila:', err);
        }
      })
      .finally(() => {
        this.tickInFlight = null;
      });
    this.tickInFlight = work;
    return work;
  }

  async processDueJobs(batchLimit = 50): Promise<number> {
    const client = await this.pool.connect();
    let jobs: ClaimedJobRow[] = [];

    try {
      await client.query('BEGIN');
      const res = await client.query<ClaimedJobRow>(
        `SELECT id, ticket_id, scheduled_outcome
         FROM payment_jobs
         WHERE status = 'queued' AND due_at <= NOW()
         ORDER BY due_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $1`,
        [batchLimit],
      );
      jobs = res.rows;

      if (jobs.length > 0) {
        const ids = jobs.map((j) => j.id);
        await client.query(
          `UPDATE payment_jobs
           SET status = 'processing'
           WHERE id = ANY($1)`,
          [ids],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // transação já encerrada
      }
      throw err;
    } finally {
      client.release();
    }

    if (jobs.length === 0) return 0;

    // Aplica todos os resultados do lote em paralelo, protegendo R11 via WHERE status = 'pending'
    await Promise.all(
      jobs.map(async (job) => {
        const targetStatus = job.scheduled_outcome === 'approved' ? 'confirmed' : 'declined';
        const updateRes = await this.pool.query(
          `UPDATE tickets
           SET status = $2, updated_at = NOW()
           WHERE id = $1 AND status = 'pending'`,
          [job.ticket_id, targetStatus],
        );

        const jobFinalStatus = updateRes.rowCount && updateRes.rowCount > 0 ? 'done' : 'ignored';
        await this.pool.query(
          `UPDATE payment_jobs
           SET status = $2, finished_at = NOW()
           WHERE id = $1`,
          [job.id, jobFinalStatus],
        );
      }),
    );

    return jobs.length;
  }
}
