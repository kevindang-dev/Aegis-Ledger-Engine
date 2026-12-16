import pg from 'pg';
import { IHoldRepository, ListHoldsFilter } from '../../usecases/ports/hold-repository.port.js';
import { Hold, HoldStatus } from '../../domain/entities/hold.entity.js';
import { Currency } from '../../domain/value-objects/currency.vo.js';
import { Money } from '../../domain/value-objects/money.vo.js';

interface HoldRow {
  id: string;
  account_id: string;
  destination_account_id: string | null;
  currency: string;
  amount: string;
  captured_amount: string;
  capture_transaction_id: string | null;
  status: string;
  idempotency_key: string;
  description: string | null;
  expires_at: Date | null;
  metadata: unknown;
  created_at: Date;
  updated_at: Date;
}

const HOLD_COLUMNS = `
  id, account_id, destination_account_id, currency, amount, captured_amount,
  capture_transaction_id, status, idempotency_key, description, expires_at,
  metadata, created_at, updated_at
`;

export class PostgresHoldRepository implements IHoldRepository {
  constructor(private readonly client: pg.PoolClient | pg.Pool) {}

  public async saveHold(hold: Hold): Promise<void> {
    const query = `
      INSERT INTO holds (
        id, account_id, destination_account_id, currency, amount, captured_amount,
        capture_transaction_id, status, idempotency_key, description, expires_at,
        metadata, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)
      ON CONFLICT (id) DO UPDATE SET
        destination_account_id = EXCLUDED.destination_account_id,
        captured_amount = EXCLUDED.captured_amount,
        capture_transaction_id = EXCLUDED.capture_transaction_id,
        status = EXCLUDED.status,
        updated_at = EXCLUDED.updated_at
    `;

    await this.client.query(query, [
      hold.id,
      hold.accountId,
      hold.destinationAccountId ?? null,
      hold.amount.currency.code,
      hold.amount.amount.toString(),
      hold.capturedAmount.amount.toString(),
      hold.captureTransactionId ?? null,
      hold.status,
      hold.idempotencyKey,
      hold.description ?? null,
      hold.expiresAt ?? null,
      JSON.stringify(hold.metadata),
      hold.createdAt,
      hold.updatedAt,
    ]);
  }

  public async findHoldById(id: string, lock: boolean = false): Promise<Hold | null> {
    const query = `
      SELECT ${HOLD_COLUMNS}
      FROM holds
      WHERE id = $1
      ${lock ? 'FOR UPDATE' : ''}
    `;

    const res = await this.client.query<HoldRow>(query, [id]);
    if (res.rows.length === 0) {
      return null;
    }

    return this.mapToHoldEntity(res.rows[0]!);
  }

  public async findHoldByIdempotencyKey(key: string): Promise<Hold | null> {
    const query = `
      SELECT ${HOLD_COLUMNS}
      FROM holds
      WHERE idempotency_key = $1
    `;

    const res = await this.client.query<HoldRow>(query, [key]);
    if (res.rows.length === 0) {
      return null;
    }

    return this.mapToHoldEntity(res.rows[0]!);
  }

  public async listHolds(filter: ListHoldsFilter = {}): Promise<Hold[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.accountId) {
      params.push(filter.accountId);
      conditions.push(`account_id = $${params.length}`);
    }
    if (filter.status) {
      params.push(filter.status);
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = filter.limit ?? 50;
    params.push(limit);

    const query = `
      SELECT ${HOLD_COLUMNS}
      FROM holds
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${params.length}
    `;

    const res = await this.client.query<HoldRow>(query, params);
    return res.rows.map((row) => this.mapToHoldEntity(row));
  }

  private mapToHoldEntity(row: HoldRow): Hold {
    const currency = Currency.create(row.currency).getValue();
    const amount = Money.create(BigInt(row.amount), currency).getValue();
    const capturedAmount = Money.create(BigInt(row.captured_amount), currency).getValue();
    const metadata =
      row.metadata !== null && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};

    return Hold.create(
      {
        accountId: row.account_id,
        destinationAccountId: row.destination_account_id ?? undefined,
        amount,
        capturedAmount,
        captureTransactionId: row.capture_transaction_id ?? undefined,
        status: row.status as HoldStatus,
        idempotencyKey: row.idempotency_key,
        description: row.description ?? undefined,
        expiresAt: row.expires_at ?? undefined,
        metadata,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      row.id
    ).getValue();
  }
}
