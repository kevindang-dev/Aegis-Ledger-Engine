import { describe, it, expect, beforeEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../src/main/app.js';
import { EnvConfig } from '../../src/main/config/env.config.js';
import { GENESIS_AUDIT_HASH } from '../../src/ledger/domain/services/audit-hash.service.js';

class ReconciliationPostgresSimulator {
  public accounts = new Map<string, Record<string, unknown>>();
  public holds = new Map<string, Record<string, unknown>>();
  public transactions = new Map<string, Record<string, unknown>>();
  public entries: Array<Record<string, unknown>> = [];
  public idempotencyKeys = new Map<string, Record<string, unknown>>();
  public snapshots: Array<Record<string, unknown>> = [];
  public reconciliationRuns: Array<Record<string, unknown>> = [];
  public auditHead = { latest_sequence: '0', latest_hash: GENESIS_AUDIT_HASH };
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

        return {
          query: async (sql: string, params: unknown[] = []) => {
            const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();
            if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK' || upper.startsWith('SET LOCAL')) {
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
    if (upper.startsWith('SELECT PG_ADVISORY_XACT_LOCK')) return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    if (upper.startsWith('INSERT INTO OUTBOX_EVENTS')) return { rows: [], rowCount: 1 };
    if (upper.startsWith('INSERT INTO LEDGER_AUDIT_CHAIN')) return { rows: [], rowCount: 1 };

    // Drift injection raw SQL commands for verification tests
    if (upper === 'UPDATE ACCOUNTS SET BALANCE = $1 WHERE ID = $2') {
      const acc = this.accounts.get(String(params[1]));
      if (acc) acc.balance = String(params[0]);
      return { rows: [], rowCount: acc ? 1 : 0 };
    }
    if (upper === 'UPDATE ACCOUNTS SET HELD_BALANCE = $1 WHERE ID = $2') {
      const acc = this.accounts.get(String(params[1]));
      if (acc) acc.held_balance = String(params[0]);
      return { rows: [], rowCount: acc ? 1 : 0 };
    }

    // Audit head
    if (upper.includes('FROM LEDGER_AUDIT_HEAD WHERE ID = 1')) {
      return { rows: [{ ...this.auditHead }], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE LEDGER_AUDIT_HEAD')) {
      this.auditHead.latest_sequence = String(params[0]);
      this.auditHead.latest_hash = String(params[1]);
      return { rows: [], rowCount: 1 };
    }

    // Snapshots & Reconciliation SQL
    if (upper.includes('FROM ACCOUNTS ORDER BY ID ASC FOR SHARE')) {
      const rows = Array.from(this.accounts.values())
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((a) => ({
          id: a.id,
          currency: a.currency,
          balance: a.balance,
          held_balance: a.held_balance,
        }));
      return { rows, rowCount: rows.length };
    }
    if (upper.startsWith('INSERT INTO BALANCE_SNAPSHOTS')) {
      this.snapshots.push({
        id: params[0],
        snapshot_batch_id: params[1],
        account_id: params[2],
        currency: params[3],
        posted_balance: String(params[4]),
        held_balance: String(params[5]),
        as_of_transaction_seq: String(params[6]),
        created_at: params[7],
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM BALANCE_SNAPSHOTS')) {
      const limit = Number(params[0] ?? 50);
      const rows = [...this.snapshots]
        .sort((a, b) => (b.created_at as Date).getTime() - (a.created_at as Date).getTime())
        .slice(0, limit);
      return { rows, rowCount: rows.length };
    }
    if (upper.includes('FROM ENTRIES E JOIN ACCOUNTS A ON E.ACCOUNT_ID = A.ID GROUP BY A.CURRENCY')) {
      const byCur = new Map<string, { debits: bigint; credits: bigint }>();
      for (const e of this.entries) {
        const acc = this.accounts.get(String(e.account_id));
        if (!acc) continue;
        const cur = String(acc.currency);
        const bucket = byCur.get(cur) ?? { debits: 0n, credits: 0n };
        if (e.direction === 'DEBIT') bucket.debits += BigInt(String(e.amount));
        else bucket.credits += BigInt(String(e.amount));
        byCur.set(cur, bucket);
      }
      const rows = Array.from(byCur.entries()).map(([currency, b]) => ({
        currency,
        total_debits: b.debits.toString(),
        total_credits: b.credits.toString(),
      }));
      return { rows, rowCount: rows.length };
    }
    if (upper.includes('WITH ENTRY_SUMS AS')) {
      const rows = Array.from(this.accounts.values())
        .sort((a, b) => String(a.code).localeCompare(String(b.code)))
        .map((acc) => {
          let sumDebit = 0n;
          let sumCredit = 0n;
          for (const e of this.entries) {
            if (e.account_id === acc.id) {
              if (e.direction === 'DEBIT') sumDebit += BigInt(String(e.amount));
              else sumCredit += BigInt(String(e.amount));
            }
          }
          let sumActiveHeld = 0n;
          for (const h of this.holds.values()) {
            if (h.account_id === acc.id && h.status === 'ACTIVE') {
              sumActiveHeld += BigInt(String(h.amount)) - BigInt(String(h.captured_amount));
            }
          }
          return {
            id: acc.id,
            code: acc.code,
            type: acc.type,
            currency: acc.currency,
            posted_balance: String(acc.balance),
            held_balance: String(acc.held_balance),
            sum_debit: sumDebit.toString(),
            sum_credit: sumCredit.toString(),
            sum_active_held: sumActiveHeld.toString(),
          };
        });
      return { rows, rowCount: rows.length };
    }
    if (upper.startsWith('INSERT INTO RECONCILIATION_RUNS')) {
      this.reconciliationRuns.push({
        id: params[0],
        status: params[1],
        checked_accounts: params[2],
        checked_currencies: params[3],
        as_of_transaction_seq: String(params[4]),
        currency_totals: typeof params[5] === 'string' ? JSON.parse(params[5]) : params[5],
        discrepancies: typeof params[6] === 'string' ? JSON.parse(params[6]) : params[6],
        created_at: params[7],
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM RECONCILIATION_RUNS')) {
      const limit = Number(params[0] ?? 25);
      const rows = [...this.reconciliationRuns]
        .sort((a, b) => (b.created_at as Date).getTime() - (a.created_at as Date).getTime())
        .slice(0, limit);
      return { rows, rowCount: rows.length };
    }

    // Idempotency
    if (upper.includes('FROM IDEMPOTENCY_KEYS')) {
      const rec = this.idempotencyKeys.get(String(params[0]));
      return rec ? { rows: [rec], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (upper.startsWith('INSERT INTO IDEMPOTENCY_KEYS')) {
      const key = String(params[0]);
      if (this.idempotencyKeys.has(key)) return { rows: [], rowCount: 0 };
      this.idempotencyKeys.set(key, {
        key,
        request_hash: String(params[1]),
        status: 'PROCESSING',
        response_payload: null,
        transaction_id: null,
        created_at: new Date(),
        updated_at: new Date(),
      });
      return { rows: [{ key }], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE IDEMPOTENCY_KEYS')) {
      const key = String(params[params.length - 1]);
      const rec = this.idempotencyKeys.get(key);
      if (!rec) return { rows: [], rowCount: 0 };
      rec.status = upper.includes("STATUS = 'COMPLETED'") ? 'COMPLETED' : 'FAILED';
      rec.response_payload = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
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
        metadata: {},
        created_at: ex ? ex.created_at : params[12],
        updated_at: params[13],
      });
      return { rows: [], rowCount: 1 };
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

    throw new Error(`Unhandled SQL in ReconciliationPostgresSimulator: ${normalized}`);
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

describe('Phase 4 Snapshots & Automated Reconciliation HTTP Integration', () => {
  let sim: ReconciliationPostgresSimulator;
  let pool: pg.Pool;
  let app: FastifyInstance;
  let cashId: string;
  let userId: string;
  let merchantId: string;

  beforeEach(async () => {
    sim = new ReconciliationPostgresSimulator();
    pool = sim.createPool();
    app = buildApp(TEST_CONFIG, { pool });

    cashId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: { code: 'REC-CASH', name: 'Bank Cash Asset', type: 'ASSET', currency: 'USD', initialBalance: '0' },
    })).json().data.accountId;

    userId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: { code: 'REC-USER', name: 'User Wallet Liability', type: 'LIABILITY', currency: 'USD', initialBalance: '0' },
    })).json().data.accountId;

    merchantId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: { code: 'REC-MERCH', name: 'Merchant Liability', type: 'LIABILITY', currency: 'USD', initialBalance: '0' },
    })).json().data.accountId;

    // Customer deposits $200.00 -> DEBIT Asset (+20000), CREDIT Liability (+20000), zero negative balances
    const depositRes = await app.inject({
      method: 'POST',
      url: '/v1/transactions',
      headers: { 'idempotency-key': 'rec-deposit-1' },
      payload: {
        description: 'Customer bank deposit',
        entries: [
          { accountId: cashId, direction: 'DEBIT', amount: '20000', currency: 'USD' },
          { accountId: userId, direction: 'CREDIT', amount: '20000', currency: 'USD' },
        ],
      },
    });
    expect(depositRes.statusCode).toBe(201);

    // Place an active $75.00 hold on customer wallet
    const holdRes = await app.inject({
      method: 'POST',
      url: '/api/holds',
      headers: { 'idempotency-key': 'rec-hold-1' },
      payload: {
        accountId: userId,
        destinationAccountId: merchantId,
        amount: '7500',
        currency: 'USD',
      },
    });
    expect(holdRes.statusCode).toBe(201);
  });

  it('should create balance snapshots and return status BALANCED on clean 3-invariant reconciliation', async () => {
    const snapRes = await app.inject({ method: 'POST', url: '/api/snapshots' });
    expect(snapRes.statusCode).toBe(201);
    const snapData = snapRes.json().data;
    expect(snapData.count).toBe(3);
    expect(snapData.asOfTransactionSeq).toBe(1);

    const listSnapRes = await app.inject({ method: 'GET', url: '/api/snapshots' });
    expect(listSnapRes.statusCode).toBe(200);
    expect(listSnapRes.json().data.count).toBe(3);

    const recRes = await app.inject({ method: 'POST', url: '/api/reconciliation/run' });
    expect(recRes.statusCode).toBe(200);
    const run = recRes.json().data;
    expect(run.status).toBe('BALANCED');
    expect(run.checkedAccounts).toBe(3);
    expect(run.checkedCurrencies).toBe(1);
    expect(run.discrepancies).toHaveLength(0);
    expect(run.currencyTotals[0]).toEqual({
      currency: 'USD',
      totalDebitsMinorUnits: '20000',
      totalCreditsMinorUnits: '20000',
      balanced: true,
    });
  });

  it('should return DISCREPANCY_DETECTED with exact drifted accounts when DB balances are tampered directly', async () => {
    // Inject synthetic posted drift (+500) on REC-USER and held drift (-2500) on REC-CASH
    await pool.query('UPDATE accounts SET balance = $1 WHERE id = $2', ['20500', userId]);
    await pool.query('UPDATE accounts SET held_balance = $1 WHERE id = $2', ['999', cashId]);

    const recRes = await app.inject({ method: 'POST', url: '/api/reconciliation/run' });
    expect(recRes.statusCode).toBe(200);
    const run = recRes.json().data;
    expect(run.status).toBe('DISCREPANCY_DETECTED');
    expect(run.discrepancies).toHaveLength(2);

    const userDrift = run.discrepancies.find((d: { accountId?: string }) => d.accountId === userId);
    expect(userDrift.kind).toBe('ACCOUNT_POSTED_BALANCE_MISMATCH');
    expect(userDrift.expectedMinorUnits).toBe('20000');
    expect(userDrift.actualMinorUnits).toBe('20500');

    const cashDrift = run.discrepancies.find((d: { accountId?: string }) => d.accountId === cashId);
    expect(cashDrift.kind).toBe('ACCOUNT_HELD_BALANCE_MISMATCH');
    expect(cashDrift.expectedMinorUnits).toBe('0');
    expect(cashDrift.actualMinorUnits).toBe('999');

    const runsList = await app.inject({ method: 'GET', url: '/api/reconciliation/runs' });
    expect(runsList.statusCode).toBe(200);
    expect(runsList.json().data.count).toBe(1);
    expect(runsList.json().data.runs[0].status).toBe('DISCREPANCY_DETECTED');
  });
});
