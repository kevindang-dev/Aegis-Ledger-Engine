import { describe, it, expect, beforeEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../src/main/app.js';
import { EnvConfig } from '../../src/main/config/env.config.js';

interface DbAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  currency: string;
  balance: string;
  held_balance: string;
  status: string;
  allow_negative_balance: boolean;
  version: number;
  created_at: Date;
  updated_at: Date;
}

interface DbHold {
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

interface DbTx {
  id: string;
  idempotency_key: string;
  type: string;
  status: string;
  description: string;
  reverses_transaction_id: string | null;
  posted_at: Date | null;
  created_at: Date;
}

interface DbEntry {
  id: string;
  transaction_id: string;
  account_id: string;
  direction: string;
  amount: string;
  sequence: number;
  description: string | null;
  created_at: Date;
}

interface DbIdempotency {
  key: string;
  request_hash: string;
  status: string;
  response_payload: unknown;
  transaction_id: string | null;
  created_at: Date;
  updated_at: Date;
}

class InMemoryPostgresSimulator {
  public accounts = new Map<string, DbAccount>();
  public holds = new Map<string, DbHold>();
  public transactions = new Map<string, DbTx>();
  public entries: DbEntry[] = [];
  public idempotencyKeys = new Map<string, DbIdempotency>();
  private txLock = Promise.resolve();

  public createPool(): pg.Pool {
    const queryFn = async (sql: string, params: unknown[] = []) => this.executeQuery(sql, params);

    const mockPool = {
      query: queryFn,
      connect: async () => {
        // Serialize BEGIN..COMMIT transactions deterministically like PostgreSQL row locks
        const prev = this.txLock;
        let releaseTx!: () => void;
        this.txLock = new Promise<void>((res) => {
          releaseTx = res;
        });
        await prev;

        let snapshot: {
          accounts: Map<string, DbAccount>;
          holds: Map<string, DbHold>;
          transactions: Map<string, DbTx>;
          entries: DbEntry[];
        } | null = null;

        return {
          query: async (sql: string, params: unknown[] = []) => {
            const upper = sql.trim().toUpperCase();
            if (upper === 'BEGIN') {
              snapshot = {
                accounts: new Map(Array.from(this.accounts.entries()).map(([k, v]) => [k, { ...v }])),
                holds: new Map(Array.from(this.holds.entries()).map(([k, v]) => [k, { ...v }])),
                transactions: new Map(Array.from(this.transactions.entries()).map(([k, v]) => [k, { ...v }])),
                entries: this.entries.map((e) => ({ ...e })),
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

    if (upper === 'SELECT 1') {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }

    // Idempotency store SQL
    if (upper.includes('FROM IDEMPOTENCY_KEYS')) {
      const rec = this.idempotencyKeys.get(String(params[0]));
      return rec ? { rows: [rec], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.startsWith('INSERT INTO IDEMPOTENCY_KEYS')) {
      const key = String(params[0]);
      if (this.idempotencyKeys.has(key)) {
        return { rows: [], rowCount: 0 };
      }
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
      if (upper.includes("STATUS = 'COMPLETED'")) {
        const key = String(params[params.length - 1]);
        const existing = this.idempotencyKeys.get(key);
        if (existing) {
          const payload = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
          const txId = params.length >= 3 ? (params[1] as string | null) : null;
          this.idempotencyKeys.set(key, {
            ...existing,
            status: 'COMPLETED',
            response_payload: payload,
            transaction_id: txId ?? null,
            updated_at: new Date(),
          });
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      if (upper.includes("STATUS = 'FAILED'")) {
        const key = String(params[params.length - 1]);
        const existing = this.idempotencyKeys.get(key);
        if (existing) {
          const payload = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
          this.idempotencyKeys.set(key, {
            ...existing,
            status: 'FAILED',
            response_payload: payload,
            updated_at: new Date(),
          });
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
    }

    // Accounts SQL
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
        created_at: params[10] as Date,
        updated_at: params[11] as Date,
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE ACCOUNTS SET BALANCE = $1')) {
      const id = String(params[4]);
      const acc = this.accounts.get(id);
      if (!acc) return { rows: [], rowCount: 0 };
      acc.balance = String(params[0]);
      acc.held_balance = String(params[1]);
      acc.version = Number(params[2]);
      acc.updated_at = params[3] as Date;
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE ID = $1')) {
      const acc = this.accounts.get(String(params[0]));
      return acc ? { rows: [{ ...acc }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE CODE = $1')) {
      const code = String(params[0]);
      const match = Array.from(this.accounts.values()).find((a) => a.code === code);
      return match ? { rows: [{ ...match }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM ACCOUNTS WHERE ID = ANY($1)')) {
      const ids = new Set(params[0] as string[]);
      const rows = Array.from(this.accounts.values())
        .filter((a) => ids.has(a.id))
        .sort((a, b) => a.id.localeCompare(b.id));
      return { rows, rowCount: rows.length };
    }
    if (upper.includes('FROM ACCOUNTS ORDER BY CODE ASC')) {
      const rows = Array.from(this.accounts.values()).sort((a, b) => a.code.localeCompare(b.code));
      return { rows, rowCount: rows.length };
    }

    // Holds SQL
    if (upper.startsWith('INSERT INTO HOLDS')) {
      const id = String(params[0]);
      const existing = this.holds.get(id);
      const rawMeta = typeof params[11] === 'string' ? JSON.parse(params[11]) : params[11];
      this.holds.set(id, {
        id,
        account_id: existing ? existing.account_id : String(params[1]),
        destination_account_id: (params[2] as string | null) ?? null,
        currency: existing ? existing.currency : String(params[3]),
        amount: existing ? existing.amount : String(params[4]),
        captured_amount: String(params[5]),
        capture_transaction_id: (params[6] as string | null) ?? null,
        status: String(params[7]),
        idempotency_key: existing ? existing.idempotency_key : String(params[8]),
        description: existing ? existing.description : ((params[9] as string | null) ?? null),
        expires_at: existing ? existing.expires_at : ((params[10] as Date | null) ?? null),
        metadata: existing ? existing.metadata : rawMeta,
        created_at: existing ? existing.created_at : (params[12] as Date),
        updated_at: params[13] as Date,
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM HOLDS WHERE ID = $1')) {
      const h = this.holds.get(String(params[0]));
      return h ? { rows: [{ ...h }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM HOLDS WHERE IDEMPOTENCY_KEY = $1')) {
      const match = Array.from(this.holds.values()).find((h) => h.idempotency_key === String(params[0]));
      return match ? { rows: [{ ...match }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.includes('FROM HOLDS')) {
      let rows = Array.from(this.holds.values());
      let idx = 0;
      if (upper.includes('ACCOUNT_ID = $')) {
        const accountId = String(params[idx++]);
        rows = rows.filter((h) => h.account_id === accountId);
      }
      if (upper.includes('STATUS = $')) {
        const status = String(params[idx++]);
        rows = rows.filter((h) => h.status === status);
      }
      const limit = Number(params[idx] ?? 50);
      rows = rows.sort((a, b) => b.created_at.getTime() - a.created_at.getTime()).slice(0, limit);
      return { rows, rowCount: rows.length };
    }

    // Transactions & Entries SQL
    if (upper.startsWith('INSERT INTO TRANSACTIONS')) {
      const id = String(params[0]);
      const existing = this.transactions.get(id);
      this.transactions.set(id, {
        id,
        idempotency_key: existing ? existing.idempotency_key : String(params[1]),
        type: existing ? existing.type : String(params[2]),
        status: String(params[3]),
        description: existing ? existing.description : String(params[4]),
        reverses_transaction_id: existing ? existing.reverses_transaction_id : ((params[5] as string | null) ?? null),
        posted_at: (params[6] as Date | null) ?? null,
        created_at: existing ? existing.created_at : (params[7] as Date),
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
          description: (params[6] as string | null) ?? null,
          created_at: params[7] as Date,
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('GROUP BY A.CURRENCY')) {
      const byCur = new Map<string, { debits: bigint; credits: bigint }>();
      for (const e of this.entries) {
        const acc = this.accounts.get(e.account_id);
        if (!acc) continue;
        const bucket = byCur.get(acc.currency) ?? { debits: 0n, credits: 0n };
        if (e.direction === 'DEBIT') bucket.debits += BigInt(e.amount);
        else bucket.credits += BigInt(e.amount);
        byCur.set(acc.currency, bucket);
      }
      const rows = Array.from(byCur.entries()).map(([currency, b]) => ({
        currency,
        total_debits: b.debits.toString(),
        total_credits: b.credits.toString(),
      }));
      return { rows, rowCount: rows.length };
    }

    if (upper.startsWith('INSERT INTO OUTBOX_EVENTS')) {
      return { rows: [], rowCount: 1 };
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

    throw new Error(`Unhandled SQL in test simulator: ${normalized}`);
  }
}

const TEST_CONFIG: EnvConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  HOST: '127.0.0.1',
  LOG_LEVEL: 'silent',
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

describe('Phase 1 Hold HTTP API Integration (/api/holds, /api/v1/holds, /v1/holds)', () => {
  let app: FastifyInstance;
  let sim: InMemoryPostgresSimulator;
  let sourceId: string;
  let destId: string;

  beforeEach(async () => {
    sim = new InMemoryPostgresSimulator();
    app = buildApp(TEST_CONFIG, { pool: sim.createPool() });

    const sRes = await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: {
        code: 'HOLD-SRC',
        name: 'Hold Source Wallet',
        type: 'LIABILITY',
        currency: 'USD',
        initialBalance: '30000',
      },
    });
    expect(sRes.statusCode).toBe(201);
    sourceId = sRes.json().data.accountId;

    const dRes = await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: {
        code: 'HOLD-DST',
        name: 'Hold Destination Merchant',
        type: 'LIABILITY',
        currency: 'USD',
        initialBalance: '0',
      },
    });
    expect(dRes.statusCode).toBe(201);
    destId = dRes.json().data.accountId;
  });

  it('should execute Place -> Partial Capture -> List -> Verify Posted/Held/Available via /api/holds', async () => {
    const placeRes = await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'http-hold-1' },
      payload: {
        accountId: sourceId,
        destinationAccountId: destId,
        amount: '10000',
        currency: 'USD',
        description: 'Pre-auth test',
      },
    });
    expect(placeRes.statusCode).toBe(201);
    const placed = placeRes.json().data;
    expect(placed.hold.status).toBe('ACTIVE');
    expect(placed.accountBalances.postedBalanceMinorUnits).toBe('30000');
    expect(placed.accountBalances.heldBalanceMinorUnits).toBe('10000');
    expect(placed.accountBalances.availableBalanceMinorUnits).toBe('20000');

    // Check GET /v1/accounts/:id/balance exposes posted/held/available
    const balRes = await app.inject({ method: 'GET', url: `/v1/accounts/${sourceId}/balance` });
    expect(balRes.statusCode).toBe(200);
    expect(balRes.json().data.postedBalanceMinorUnits).toBe('30000');
    expect(balRes.json().data.heldBalanceMinorUnits).toBe('10000');
    expect(balRes.json().data.availableBalanceMinorUnits).toBe('20000');

    // Partial capture $60.00 -> automatically frees $40.00 excess hold
    const capRes = await app.inject({
      method: 'POST',
      url: `/api/holds/${placed.hold.holdId}/capture`,
      payload: { amount: '6000' },
    });
    expect(capRes.statusCode).toBe(200);
    const capData = capRes.json().data;
    expect(capData.hold.status).toBe('CAPTURED');
    expect(capData.capturedAmountMinorUnits).toBe('6000');
    expect(capData.excessReleasedMinorUnits).toBe('4000');
    expect(capData.sourceAccountBalances.postedBalanceMinorUnits).toBe('24000');
    expect(capData.sourceAccountBalances.heldBalanceMinorUnits).toBe('0');
    expect(capData.sourceAccountBalances.availableBalanceMinorUnits).toBe('24000');

    // List holds filtered by status
    const listRes = await app.inject({
      method: 'GET',
      url: `/api/v1/holds?accountId=${sourceId}&status=CAPTURED`,
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().data.count).toBe(1);
    expect(listRes.json().data.holds[0].holdId).toBe(placed.hold.holdId);
  });

  it('should allow concurrent Capture vs Void via HTTP and return exactly one 200 and one 409', async () => {
    const placeRes = await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'http-race-place' },
      payload: {
        accountId: sourceId,
        destinationAccountId: destId,
        amount: '8000',
        currency: 'USD',
      },
    });
    const holdId = placeRes.json().data.hold.holdId;

    const [capRes, voidRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/holds/${holdId}/capture`,
        payload: {},
      }),
      app.inject({
        method: 'POST',
        url: `/api/holds/${holdId}/void`,
        payload: { reason: 'User cancelled' },
      }),
    ]);

    const codes = [capRes.statusCode, voidRes.statusCode].sort();
    expect(codes).toEqual([200, 409]);

    const accountsRes = await app.inject({ method: 'GET', url: '/v1/accounts' });
    expect(accountsRes.statusCode).toBe(200);
    expect(accountsRes.json().data.isBalanced).toBe(true);
  });

  it('should enforce Idempotency-Key header on POST /api/holds', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/holds',
      payload: {
        accountId: sourceId,
        amount: '1000',
        currency: 'USD',
      },
    });
    expect(res.statusCode).toBe(400);
  });
});
