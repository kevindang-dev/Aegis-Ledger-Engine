import { describe, it, expect, beforeEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../src/main/app.js';
import { EnvConfig } from '../../src/main/config/env.config.js';
import { InMemoryEventPublisher } from '../../src/ledger/infrastructure/messaging/event-publishers.js';

interface DbOutboxRow {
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

class OutboxPostgresSimulator {
  public accounts = new Map<string, Record<string, unknown>>();
  public holds = new Map<string, Record<string, unknown>>();
  public transactions = new Map<string, Record<string, unknown>>();
  public entries: Array<Record<string, unknown>> = [];
  public idempotencyKeys = new Map<string, Record<string, unknown>>();
  public outboxEvents = new Map<string, DbOutboxRow>();
  private txLock = Promise.resolve();

  public createPool(): pg.Pool {
    const queryFn = async (sql: string, params: unknown[] = []) => this.executeQuery(sql, params);

    const mockPool = {
      query: queryFn,
      connect: async () => {
        const prev = this.txLock;
        let releaseTx!: () => void;
        this.txLock = new Promise<void>((res) => {
          releaseTx = res;
        });
        await prev;

        let snapshot: {
          accounts: Map<string, Record<string, unknown>>;
          holds: Map<string, Record<string, unknown>>;
          transactions: Map<string, Record<string, unknown>>;
          entries: Array<Record<string, unknown>>;
          outboxEvents: Map<string, DbOutboxRow>;
        } | null = null;

        return {
          query: async (sql: string, params: unknown[] = []) => {
            const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();
            if (upper === 'BEGIN') {
              snapshot = {
                accounts: new Map(Array.from(this.accounts.entries()).map(([k, v]) => [k, { ...v }])),
                holds: new Map(Array.from(this.holds.entries()).map(([k, v]) => [k, { ...v }])),
                transactions: new Map(Array.from(this.transactions.entries()).map(([k, v]) => [k, { ...v }])),
                entries: this.entries.map((e) => ({ ...e })),
                outboxEvents: new Map(Array.from(this.outboxEvents.entries()).map(([k, v]) => [k, { ...v }])),
              };
              return { rows: [], rowCount: 0 };
            }
            if (upper === 'COMMIT') {
              snapshot = null;
              return { rows: [], rowCount: 0 };
            }
            if (upper === 'ROLLBACK') {
              if (snapshot) {
                this.accounts = snapshot.accounts;
                this.holds = snapshot.holds;
                this.transactions = snapshot.transactions;
                this.entries = snapshot.entries;
                this.outboxEvents = snapshot.outboxEvents;
                snapshot = null;
              }
              return { rows: [], rowCount: 0 };
            }
            if (upper.startsWith('SET LOCAL')) {
              return { rows: [], rowCount: 0 };
            }
            return this.executeQuery(sql, params);
          },
          release: () => {
            releaseTx();
          },
        };
      },
      end: async () => {},
    };

    return mockPool as unknown as pg.Pool;
  }

  private async executeQuery(sql: string, params: unknown[]): Promise<{ rows: unknown[]; rowCount: number }> {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    const upper = normalized.toUpperCase();

    if (upper === 'SELECT 1') return { rows: [{ '?column?': 1 }], rowCount: 1 };

    // Outbox SQL
    if (upper.startsWith('INSERT INTO OUTBOX_EVENTS')) {
      const id = String(params[0]);
      const payload = typeof params[4] === 'string' ? JSON.parse(params[4]) : params[4];
      this.outboxEvents.set(id, {
        id,
        aggregate_type: String(params[1]),
        aggregate_id: String(params[2]),
        event_type: String(params[3]),
        payload,
        status: 'PENDING',
        retry_count: 0,
        last_error: null,
        created_at: params[5] as Date,
        published_at: null,
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM OUTBOX_EVENTS') && upper.includes('FOR UPDATE SKIP LOCKED')) {
      const limit = Number(params[0] ?? 25);
      const rows = Array.from(this.outboxEvents.values())
        .filter((e) => e.status === 'PENDING')
        .sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
        .slice(0, limit)
        .map((e) => ({ ...e }));
      return { rows, rowCount: rows.length };
    }
    if (upper.startsWith("UPDATE OUTBOX_EVENTS SET STATUS = 'PUBLISHED'")) {
      const row = this.outboxEvents.get(String(params[0]));
      if (row) {
        row.status = 'PUBLISHED';
        row.published_at = params[1] as Date;
        row.last_error = null;
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (upper.startsWith('UPDATE OUTBOX_EVENTS SET RETRY_COUNT = RETRY_COUNT + 1')) {
      const row = this.outboxEvents.get(String(params[0]));
      if (!row) return { rows: [], rowCount: 0 };
      row.retry_count += 1;
      row.last_error = String(params[1]);
      row.status = row.retry_count >= Number(params[2]) ? 'FAILED' : 'PENDING';
      return { rows: [{ status: row.status, retry_count: row.retry_count }], rowCount: 1 };
    }
    if (upper.includes('FROM OUTBOX_EVENTS')) {
      let rows = Array.from(this.outboxEvents.values());
      let idx = 0;
      if (upper.includes('STATUS = $')) {
        const s = String(params[idx++]);
        rows = rows.filter((e) => e.status === s);
      }
      if (upper.includes('EVENT_TYPE = $')) {
        const t = String(params[idx++]);
        rows = rows.filter((e) => e.event_type === t);
      }
      const limit = Number(params[idx] ?? 50);
      rows = rows.sort((a, b) => b.created_at.getTime() - a.created_at.getTime()).slice(0, limit);
      return { rows: rows.map((e) => ({ ...e })), rowCount: rows.length };
    }

    // Idempotency
    if (upper.includes('FROM IDEMPOTENCY_KEYS')) {
      const rec = this.idempotencyKeys.get(String(params[0]));
      return rec ? { rows: [rec], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.startsWith('INSERT INTO IDEMPOTENCY_KEYS')) {
      const key = String(params[0]);
      if (this.idempotencyKeys.has(key)) return { rows: [], rowCount: 0 };
      const now = new Date();
      this.idempotencyKeys.set(key, {
        key,
        request_hash: String(params[1]),
        status: 'PROCESSING',
        response_payload: null,
        transaction_id: null,
        created_at: now,
        updated_at: now,
      });
      return { rows: [{ key }], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE IDEMPOTENCY_KEYS')) {
      const key = String(params[params.length - 1]);
      const rec = this.idempotencyKeys.get(key);
      if (!rec) return { rows: [], rowCount: 0 };
      if (upper.includes("STATUS = 'COMPLETED'")) {
        rec.status = 'COMPLETED';
        rec.response_payload = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
        rec.transaction_id = params.length >= 3 ? params[1] : null;
      } else {
        rec.status = 'FAILED';
        rec.response_payload = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
      }
      rec.updated_at = new Date();
      return { rows: [], rowCount: 1 };
    }

    // Accounts
    if (upper.startsWith('INSERT INTO ACCOUNTS')) {
      const id = String(params[0]);
      this.accounts.set(id, {
        id,
        code: String(params[1]),
        name: String(params[2]),
        type: String(params[3]),
        currency: String(params[4]),
        balance: String(params[5]),
        held_balance: String(params[6]),
        status: String(params[7]),
        allow_negative_balance: Boolean(params[8]),
        version: Number(params[9]),
        created_at: params[10],
        updated_at: params[11],
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE ACCOUNTS SET BALANCE = $1')) {
      const acc = this.accounts.get(String(params[4]));
      if (!acc) return { rows: [], rowCount: 0 };
      acc.balance = String(params[0]);
      acc.held_balance = String(params[1]);
      acc.version = Number(params[2]);
      acc.updated_at = params[3];
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE ID = $1')) {
      const acc = this.accounts.get(String(params[0]));
      return acc ? { rows: [{ ...acc }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE CODE = $1')) {
      const match = Array.from(this.accounts.values()).find((a) => a.code === String(params[0]));
      return match ? { rows: [{ ...match }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE ID = ANY($1)')) {
      const ids = new Set(params[0] as string[]);
      const rows = Array.from(this.accounts.values())
        .filter((a) => ids.has(String(a.id)))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((a) => ({ ...a }));
      return { rows, rowCount: rows.length };
    }

    // Holds
    if (upper.startsWith('INSERT INTO HOLDS')) {
      const id = String(params[0]);
      const ex = this.holds.get(id);
      this.holds.set(id, {
        id,
        account_id: ex ? ex.account_id : String(params[1]),
        destination_account_id: params[2] ?? null,
        currency: ex ? ex.currency : String(params[3]),
        amount: ex ? ex.amount : String(params[4]),
        captured_amount: String(params[5]),
        capture_transaction_id: params[6] ?? null,
        status: String(params[7]),
        idempotency_key: ex ? ex.idempotency_key : String(params[8]),
        description: ex ? ex.description : (params[9] ?? null),
        expires_at: ex ? ex.expires_at : (params[10] ?? null),
        metadata: ex ? ex.metadata : {},
        created_at: ex ? ex.created_at : params[12],
        updated_at: params[13],
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM HOLDS WHERE ID = $1')) {
      const h = this.holds.get(String(params[0]));
      return h ? { rows: [{ ...h }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }

    // Transactions & Entries
    if (upper.startsWith('INSERT INTO TRANSACTIONS')) {
      const id = String(params[0]);
      const ex = this.transactions.get(id);
      this.transactions.set(id, {
        id,
        idempotency_key: ex ? ex.idempotency_key : String(params[1]),
        type: ex ? ex.type : String(params[2]),
        status: String(params[3]),
        description: ex ? ex.description : String(params[4]),
        reverses_transaction_id: ex ? ex.reverses_transaction_id : (params[5] ?? null),
        posted_at: params[6] ?? null,
        created_at: ex ? ex.created_at : params[7],
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.startsWith('INSERT INTO ENTRIES')) {
      const id = String(params[0]);
      if (!this.entries.some((e) => e.id === id)) {
        this.entries.push({
          id,
          transaction_id: String(params[1]),
          account_id: String(params[2]),
          direction: String(params[3]),
          amount: String(params[4]),
          sequence: Number(params[5]),
          description: params[6] ?? null,
          created_at: params[7],
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM TRANSACTIONS WHERE ID = $1')) {
      const tx = this.transactions.get(String(params[0]));
      return tx ? { rows: [{ ...tx }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM ENTRIES E JOIN ACCOUNTS A ON E.ACCOUNT_ID = A.ID WHERE E.TRANSACTION_ID = $1')) {
      const txId = String(params[0]);
      const rows = this.entries
        .filter((e) => e.transaction_id === txId)
        .sort((a, b) => Number(a.sequence) - Number(b.sequence))
        .map((e) => ({ ...e, currency: this.accounts.get(String(e.account_id))?.currency ?? 'USD' }));
      return { rows, rowCount: rows.length };
    }

    if (upper.startsWith('SELECT PG_ADVISORY_XACT_LOCK')) {
      return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    }
    if (upper.includes('FROM LEDGER_AUDIT_HEAD')) {
      return { rows: [{ latest_sequence: '0', latest_hash: '0'.repeat(64) }], rowCount: 1 };
    }
    if (upper.startsWith('INSERT INTO LEDGER_AUDIT_CHAIN') || upper.startsWith('UPDATE LEDGER_AUDIT_HEAD')) {
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unhandled SQL in OutboxPostgresSimulator: ${normalized}`);
  }
}

const TEST_CONFIG: EnvConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  HOST: '127.0.0.1',
  LOG_LEVEL: 'error',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/aegis_ledger',
  DB_HOST: 'localhost',
  DB_PORT: 5432,
  DB_USER: 'postgres',
  DB_PASSWORD: 'postgres',
  DB_NAME: 'aegis_ledger',
  DB_POOL_MAX: 5,
  DB_IDLE_TIMEOUT_MS: 30000,
  DB_STATEMENT_TIMEOUT_MS: 5000,
  PESSIMISTIC_LOCK_TIMEOUT_MS: 5000,
};

describe('Phase 2 Transactional Outbox Integration & Rollback Safety', () => {
  let sim: OutboxPostgresSimulator;
  let publisher: InMemoryEventPublisher;
  let app: FastifyInstance;
  let cashId: string;
  let walletId: string;

  beforeEach(async () => {
    sim = new OutboxPostgresSimulator();
    publisher = new InMemoryEventPublisher();
    app = buildApp(TEST_CONFIG, { pool: sim.createPool(), eventPublisher: publisher });

    cashId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: {
        code: 'OUTBOX-CASH',
        name: 'Treasury Cash',
        type: 'ASSET',
        currency: 'USD',
        initialBalance: '50000',
      },
    })).json().data.accountId;

    walletId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: {
        code: 'OUTBOX-WALLET',
        name: 'Customer Wallet',
        type: 'LIABILITY',
        currency: 'USD',
        initialBalance: '10000',
      },
    })).json().data.accountId;
  });

  it('should emit outbox events for Post, Reversal, PlaceHold, CaptureHold, VoidHold and flush via POST /api/outbox/relay', async () => {
    // 1. PostTransaction -> TransactionPosted
    const txRes = await app.inject({
      method: 'POST',
      url: '/v1/transactions',
      headers: { 'idempotency-key': 'outbox-tx-1' },
      payload: {
        description: 'Top up wallet',
        entries: [
          { accountId: cashId, direction: 'DEBIT', amount: '5000', currency: 'USD' },
          { accountId: walletId, direction: 'CREDIT', amount: '5000', currency: 'USD' },
        ],
      },
    });
    expect(txRes.statusCode).toBe(201);
    const txId = txRes.json().data.transactionId;

    // 2. ReverseTransaction -> TransactionReversed
    const revRes = await app.inject({
      method: 'POST',
      url: `/v1/transactions/${txId}/reversal`,
      headers: { 'idempotency-key': 'outbox-rev-1' },
      payload: { reason: 'Duplicate order' },
    });
    expect(revRes.statusCode).toBe(200);

    // 3. PlaceHold -> HoldPlaced & CaptureHold -> HoldCaptured
    const h1 = (await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'outbox-hold-1' },
      payload: { accountId: walletId, destinationAccountId: cashId, amount: '2000', currency: 'USD' },
    })).json().data.hold.holdId;

    await app.inject({
      method: 'POST',
      url: `/api/holds/${h1}/capture`,
      payload: {},
    });

    // 4. PlaceHold -> HoldPlaced & VoidHold -> HoldVoided
    const h2 = (await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'outbox-hold-2' },
      payload: { accountId: walletId, destinationAccountId: cashId, amount: '1500', currency: 'USD' },
    })).json().data.hold.holdId;

    await app.inject({
      method: 'POST',
      url: `/api/holds/${h2}/void`,
      payload: { reason: 'Cancelled' },
    });

    const pendingRes = await app.inject({ method: 'GET', url: '/api/outbox/events?status=PENDING' });
    expect(pendingRes.statusCode).toBe(200);
    const eventTypes = pendingRes.json().data.events.map((e: { eventType: string }) => e.eventType);
    expect(eventTypes).toContain('TransactionPosted');
    expect(eventTypes).toContain('TransactionReversed');
    expect(eventTypes).toContain('HoldPlaced');
    expect(eventTypes).toContain('HoldCaptured');
    expect(eventTypes).toContain('HoldVoided');
    expect(pendingRes.json().data.count).toBe(6);

    // Flush via relay endpoint
    const relayRes = await app.inject({
      method: 'POST',
      url: '/api/outbox/relay',
      payload: { batchSize: 10 },
    });
    expect(relayRes.statusCode).toBe(200);
    expect(relayRes.json().data.publishedCount).toBe(6);
    expect(publisher.getPublishedEvents()).toHaveLength(6);

    const remainingPending = await app.inject({ method: 'GET', url: '/api/outbox/events?status=PENDING' });
    expect(remainingPending.json().data.count).toBe(0);
  });

  it('ROLLBACK SAFETY: rolled-back business transactions must leave ZERO ghost events in outbox_events', async () => {
    // Attempt overdraft transfer exceeding $100 wallet balance -> fails inside UoW -> PostgreSQL ROLLBACK
    const badTxRes = await app.inject({
      method: 'POST',
      url: '/v1/transactions',
      headers: { 'idempotency-key': 'outbox-rollback-tx' },
      payload: {
        description: 'Overdraft attempt',
        entries: [
          { accountId: walletId, direction: 'DEBIT', amount: '999999', currency: 'USD' },
          { accountId: cashId, direction: 'CREDIT', amount: '999999', currency: 'USD' },
        ],
      },
    });
    expect(badTxRes.statusCode).toBe(422);

    // Attempt over-hold exceeding wallet balance -> fails inside UoW -> PostgreSQL ROLLBACK
    const badHoldRes = await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'outbox-rollback-hold' },
      payload: {
        accountId: walletId,
        destinationAccountId: cashId,
        amount: '888888',
        currency: 'USD',
      },
    });
    expect(badHoldRes.statusCode).toBe(422);

    const outboxRes = await app.inject({ method: 'GET', url: '/api/outbox/events' });
    expect(outboxRes.statusCode).toBe(200);
    expect(outboxRes.json().data.count).toBe(0);
    expect(outboxRes.json().data.events).toEqual([]);
  });
});
