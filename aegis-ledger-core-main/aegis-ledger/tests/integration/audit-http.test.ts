import { describe, it, expect, beforeEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../src/main/app.js';
import { EnvConfig } from '../../src/main/config/env.config.js';
import { GENESIS_AUDIT_HASH } from '../../src/ledger/domain/services/audit-hash.service.js';

interface AuditRow {
  sequence_no: string;
  transaction_id: string;
  prev_hash: string;
  entry_hash: string;
  canonical_payload: unknown;
  created_at: Date;
}

class AuditPostgresSimulator {
  public accounts = new Map<string, Record<string, unknown>>();
  public transactions = new Map<string, Record<string, unknown>>();
  public entries: Array<Record<string, unknown>> = [];
  public idempotencyKeys = new Map<string, Record<string, unknown>>();
  public auditHead = { latest_sequence: '0', latest_hash: GENESIS_AUDIT_HASH };
  public auditChain: AuditRow[] = [];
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
    if (upper.startsWith('SELECT PG_ADVISORY_XACT_LOCK')) {
      return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    }

    // Raw SQL tampering paths used explicitly by tamper-detection tests
    if (upper === 'UPDATE ENTRIES SET AMOUNT = $1 WHERE TRANSACTION_ID = $2 AND SEQUENCE = 0') {
      const target = this.entries.find((e) => e.transaction_id === String(params[1]) && e.sequence === 0);
      if (target) target.amount = String(params[0]);
      return { rows: [], rowCount: target ? 1 : 0 };
    }
    if (upper === 'UPDATE TRANSACTIONS SET DESCRIPTION = $1 WHERE ID = $2') {
      const tx = this.transactions.get(String(params[1]));
      if (tx) tx.description = String(params[0]);
      return { rows: [], rowCount: tx ? 1 : 0 };
    }
    if (upper === 'UPDATE LEDGER_AUDIT_CHAIN SET ENTRY_HASH = $1 WHERE SEQUENCE_NO = $2') {
      const row = this.auditChain.find((r) => Number(r.sequence_no) === Number(params[1]));
      if (row) row.entry_hash = String(params[0]);
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    // Outbox
    if (upper.startsWith('INSERT INTO OUTBOX_EVENTS')) {
      return { rows: [], rowCount: 1 };
    }

    // Audit Hash Chain SQL
    if (upper.includes('FROM LEDGER_AUDIT_HEAD WHERE ID = 1')) {
      return { rows: [{ ...this.auditHead }], rowCount: 1 };
    }
    if (upper.startsWith('INSERT INTO LEDGER_AUDIT_CHAIN')) {
      const payload = typeof params[4] === 'string' ? JSON.parse(params[4]) : params[4];
      this.auditChain.push({
        sequence_no: String(params[0]),
        transaction_id: String(params[1]),
        prev_hash: String(params[2]),
        entry_hash: String(params[3]),
        canonical_payload: payload,
        created_at: params[5] as Date,
      });
      return { rows: [], rowCount: 1 };
    }
    if (upper.startsWith('UPDATE LEDGER_AUDIT_HEAD')) {
      this.auditHead.latest_sequence = String(params[0]);
      this.auditHead.latest_hash = String(params[1]);
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM LEDGER_AUDIT_CHAIN ORDER BY SEQUENCE_NO ASC')) {
      const rows = [...this.auditChain].sort((a, b) => Number(a.sequence_no) - Number(b.sequence_no));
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
    if (upper.includes('FROM TRANSACTIONS WHERE ID = ANY($1)')) {
      const ids = new Set(params[0] as string[]);
      const rows = Array.from(this.transactions.values())
        .filter((t) => ids.has(String(t.id)))
        .map((t) => ({ ...t }));
      return { rows, rowCount: rows.length };
    }
    if (upper.includes('FROM ENTRIES E JOIN ACCOUNTS A ON E.ACCOUNT_ID = A.ID WHERE E.TRANSACTION_ID = ANY($1)')) {
      const ids = new Set(params[0] as string[]);
      const rows = this.entries
        .filter((e) => ids.has(String(e.transaction_id)))
        .sort(
          (a, b) =>
            String(a.transaction_id).localeCompare(String(b.transaction_id)) ||
            Number(a.sequence) - Number(b.sequence)
        )
        .map((e) => ({ ...e, currency: this.accounts.get(String(e.account_id))?.currency ?? 'USD' }));
      return { rows, rowCount: rows.length };
    }

    throw new Error(`Unhandled SQL in AuditPostgresSimulator: ${normalized}`);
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

describe('Phase 3 Audit Hash Chain Tamper Detection (/api/audit/verify)', () => {
  let sim: AuditPostgresSimulator;
  let pool: pg.Pool;
  let app: FastifyInstance;
  let cashId: string;
  let userId: string;
  let txIds: string[];

  beforeEach(async () => {
    sim = new AuditPostgresSimulator();
    pool = sim.createPool();
    app = buildApp(TEST_CONFIG, { pool });

    cashId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: { code: 'AUDIT-CASH', name: 'Cash', type: 'ASSET', currency: 'USD', initialBalance: '100000' },
    })).json().data.accountId;

    userId = (await app.inject({
      method: 'POST',
      url: '/v1/accounts',
      payload: { code: 'AUDIT-USER', name: 'User', type: 'LIABILITY', currency: 'USD', initialBalance: '0' },
    })).json().data.accountId;

    txIds = [];
    for (let i = 1; i <= 3; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/transactions',
        headers: { 'idempotency-key': `audit-tx-${i}` },
        payload: {
          description: `Audit payment #${i}`,
          entries: [
            { accountId: cashId, direction: 'DEBIT', amount: `${i * 1000}`, currency: 'USD' },
            { accountId: userId, direction: 'CREDIT', amount: `${i * 1000}`, currency: 'USD' },
          ],
        },
      });
      expect(res.statusCode).toBe(201);
      txIds.push(res.json().data.transactionId);
    }
  });

  it('should return valid: true across 3 chained transactions and then pinpoint sequence_no on raw SQL entry tamper', async () => {
    const cleanRes = await app.inject({
      method: 'GET',
      url: '/api/audit/verify?includeLinks=true',
    });
    expect(cleanRes.statusCode).toBe(200);
    const clean = cleanRes.json().data;
    expect(clean.valid).toBe(true);
    expect(clean.checkedCount).toBe(3);
    expect(clean.latestSequence).toBe(3);
    expect(clean.firstCorruptedSequence).toBeNull();
    expect(clean.links).toHaveLength(3);
    expect(clean.links[0].prevHash).toBe(GENESIS_AUDIT_HASH);
    expect(clean.links[1].prevHash).toBe(clean.links[0].entryHash);
    expect(clean.links[2].prevHash).toBe(clean.links[1].entryHash);

    // Simulate direct SQL attack changing 1 cent ($20.00 -> $20.01) in transaction #2's entry row
    await pool.query('UPDATE entries SET amount = $1 WHERE transaction_id = $2 AND sequence = 0', [
      '2001',
      txIds[1],
    ]);

    const tamperedRes = await app.inject({
      method: 'GET',
      url: '/api/audit/verify?includeLinks=true',
    });
    expect(tamperedRes.statusCode).toBe(200);
    const tampered = tamperedRes.json().data;
    expect(tampered.valid).toBe(false);
    expect(tampered.firstCorruptedSequence).toBe(2);
    expect(tampered.reason).toContain('sequence_no 2');
    expect(tampered.links[0].valid).toBe(true);
    expect(tampered.links[1].valid).toBe(false);
  });

  it('should detect raw SQL metadata/description mutation on transaction #1 immediately', async () => {
    await pool.query('UPDATE transactions SET description = $1 WHERE id = $2', [
      'Audit payment #1 TAMPERED',
      txIds[0],
    ]);

    const res = await app.inject({ method: 'GET', url: '/api/audit/verify' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.valid).toBe(false);
    expect(data.firstCorruptedSequence).toBe(1);
    expect(data.reason).toContain('sequence_no 1');
  });

  it('should detect broken prevHash / manipulated entry_hash in ledger_audit_chain', async () => {
    await pool.query('UPDATE ledger_audit_chain SET entry_hash = $1 WHERE sequence_no = $2', [
      'f'.repeat(64),
      2,
    ]);

    const res = await app.inject({ method: 'GET', url: '/api/audit/verify' });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.valid).toBe(false);
    expect(data.firstCorruptedSequence).toBe(2);
    expect(data.reason).toContain('SHA-256 digest mismatch');
  });
});
