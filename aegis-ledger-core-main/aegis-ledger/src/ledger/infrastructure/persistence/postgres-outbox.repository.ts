import pg from 'pg';
import {
  EnqueueOutboxEventInput,
  IOutboxRepository,
  ListOutboxEventsFilter,
  OutboxAggregateType,
  OutboxEventRecord,
  OutboxEventStatus,
} from '../../usecases/ports/outbox-repository.port.js';

interface OutboxRow {
  id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: unknown;
  status: string;
  retry_count: number;
  last_error: string | null;
  created_at: Date;
  published_at: Date | null;
}

const OUTBOX_COLUMNS = `
  id, aggregate_type, aggregate_id, event_type, payload,
  status, retry_count, last_error, created_at, published_at
`;

export class PostgresOutboxRepository implements IOutboxRepository {
  constructor(private readonly client: pg.PoolClient | pg.Pool) {}

  public async enqueue(event: EnqueueOutboxEventInput): Promise<void> {
    const query = `
      INSERT INTO outbox_events (
        id, aggregate_type, aggregate_id, event_type, payload, status, retry_count, created_at
      ) VALUES ($1, $2, $3, $4, $5::jsonb, 'PENDING', 0, $6)
    `;

    await this.client.query(query, [
      event.id,
      event.aggregateType,
      event.aggregateId,
      event.eventType,
      JSON.stringify(event.payload),
      event.createdAt ?? new Date(),
    ]);
  }

  public async claimPendingBatch(limit: number): Promise<OutboxEventRecord[]> {
    const query = `
      SELECT ${OUTBOX_COLUMNS}
      FROM outbox_events
      WHERE status = 'PENDING'
      ORDER BY created_at ASC
      LIMIT $1
      FOR UPDATE SKIP LOCKED
    `;

    const res = await this.client.query<OutboxRow>(query, [limit]);
    return res.rows.map((row) => this.mapRow(row));
  }

  public async markPublished(id: string, publishedAt: Date = new Date()): Promise<void> {
    const query = `
      UPDATE outbox_events
      SET status = 'PUBLISHED', published_at = $2, last_error = NULL
      WHERE id = $1
    `;
    await this.client.query(query, [id, publishedAt]);
  }

  public async markRetryOrFailed(
    id: string,
    errorMessage: string,
    maxRetries: number
  ): Promise<{ status: OutboxEventStatus; retryCount: number }> {
    const query = `
      UPDATE outbox_events
      SET
        retry_count = retry_count + 1,
        last_error = $2,
        status = CASE WHEN retry_count + 1 >= $3 THEN 'FAILED' ELSE 'PENDING' END
      WHERE id = $1
      RETURNING status, retry_count
    `;

    const res = await this.client.query<{ status: string; retry_count: number }>(query, [
      id,
      errorMessage,
      maxRetries,
    ]);
    const row = res.rows[0];
    if (!row) {
      throw new Error(`Outbox event ${id} not found during retry update.`);
    }

    return {
      status: row.status as OutboxEventStatus,
      retryCount: Number(row.retry_count),
    };
  }

  public async listEvents(filter: ListOutboxEventsFilter = {}): Promise<OutboxEventRecord[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.status) {
      params.push(filter.status);
      conditions.push(`status = $${params.length}`);
    }
    if (filter.eventType) {
      params.push(filter.eventType);
      conditions.push(`event_type = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = filter.limit ?? 50;
    params.push(limit);

    const query = `
      SELECT ${OUTBOX_COLUMNS}
      FROM outbox_events
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${params.length}
    `;

    const res = await this.client.query<OutboxRow>(query, params);
    return res.rows.map((row) => this.mapRow(row));
  }

  private mapRow(row: OutboxRow): OutboxEventRecord {
    const parsedPayload =
      row.payload !== null && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};

    return {
      id: row.id,
      aggregateType: row.aggregate_type as OutboxAggregateType,
      aggregateId: row.aggregate_id,
      eventType: row.event_type,
      payload: parsedPayload,
      status: row.status as OutboxEventStatus,
      retryCount: Number(row.retry_count),
      lastError: row.last_error ?? undefined,
      createdAt: row.created_at,
      publishedAt: row.published_at ?? undefined,
    };
  }
}
