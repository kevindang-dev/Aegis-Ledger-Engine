import pg from 'pg';
import {
  AuditChainLink,
  AuditChainVerificationRecord,
  AuditHeadState,
  IAuditRepository,
} from '../../usecases/ports/audit-repository.port.js';
import { Transaction, TransactionStatus, TransactionType } from '../../domain/entities/transaction.entity.js';
import { Entry, EntryDirection } from '../../domain/entities/entry.entity.js';
import { Currency } from '../../domain/value-objects/currency.vo.js';
import { Money } from '../../domain/value-objects/money.vo.js';
import {
  CanonicalTransactionAuditPayload,
  GENESIS_AUDIT_HASH,
  buildCanonicalTransactionAuditPayload,
  computeAuditEntryHash,
} from '../../domain/services/audit-hash.service.js';

const AUDIT_CHAIN_ADVISORY_LOCK_KEY = 20250401;

interface AuditChainDbRow {
  sequence_no: string;
  transaction_id: string;
  prev_hash: string;
  entry_hash: string;
  canonical_payload: unknown;
  created_at: Date;
}

interface TransactionHeaderRow {
  id: string;
  idempotency_key: string;
  type: string;
  status: string;
  description: string;
  reverses_transaction_id: string | null;
  posted_at: Date | null;
  created_at: Date;
}

interface AuditEntryRow {
  id: string;
  transaction_id: string;
  account_id: string;
  direction: string;
  amount: string;
  currency: string;
  sequence: number;
  description: string | null;
  created_at: Date;
}

/**
 * Concurrency & Throughput Trade-off Note:
 * Appending a linear SHA-256 hash chain (`prev_hash -> entry_hash`) strictly requires
 * serializing the tail pointer across concurrent writers. We acquire `pg_advisory_xact_lock`
 * plus `FOR UPDATE` on `ledger_audit_head` at the final step of `UnitOfWork` (right before COMMIT)
 * so account locks and business validations execute cleanly beforehand, keeping the global
 * serialization window minimal. In ultra-high-throughput multi-tenant systems, hash chains can
 * be sharded per tenant/partition key if sub-millisecond global ordering is not required.
 */
export class PostgresAuditRepository implements IAuditRepository {
  constructor(private readonly client: pg.PoolClient | pg.Pool) {}

  public async appendTransaction(transaction: Transaction): Promise<AuditChainLink> {
    await this.client.query('SELECT pg_advisory_xact_lock($1)', [AUDIT_CHAIN_ADVISORY_LOCK_KEY]);

    const headRes = await this.client.query<{ latest_sequence: string; latest_hash: string }>(
      'SELECT latest_sequence, latest_hash FROM ledger_audit_head WHERE id = 1 FOR UPDATE'
    );

    const prevSeq = headRes.rows[0] ? Number(headRes.rows[0].latest_sequence) : 0;
    const prevHash = headRes.rows[0]?.latest_hash.trim() || GENESIS_AUDIT_HASH;
    const nextSeq = prevSeq + 1;

    const canonicalPayload = buildCanonicalTransactionAuditPayload(transaction);
    const entryHash = computeAuditEntryHash(prevHash, canonicalPayload);
    const createdAt = transaction.postedAt ?? new Date();

    await this.client.query(
      `INSERT INTO ledger_audit_chain (
         sequence_no, transaction_id, prev_hash, entry_hash, canonical_payload, created_at
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [nextSeq, transaction.id, prevHash, entryHash, JSON.stringify(canonicalPayload), createdAt]
    );

    await this.client.query(
      `UPDATE ledger_audit_head
       SET latest_sequence = $1, latest_hash = $2, updated_at = NOW()
       WHERE id = 1`,
      [nextSeq, entryHash]
    );

    return {
      sequenceNo: nextSeq,
      transactionId: transaction.id,
      prevHash,
      entryHash,
      canonicalPayload,
      createdAt,
    };
  }

  public async getLatestHead(): Promise<AuditHeadState> {
    const res = await this.client.query<{ latest_sequence: string; latest_hash: string }>(
      'SELECT latest_sequence, latest_hash FROM ledger_audit_head WHERE id = 1'
    );
    if (res.rows.length === 0) {
      return { latestSequence: 0, latestHash: GENESIS_AUDIT_HASH };
    }
    return {
      latestSequence: Number(res.rows[0]!.latest_sequence),
      latestHash: res.rows[0]!.latest_hash.trim(),
    };
  }

  public async getChainForVerification(): Promise<AuditChainVerificationRecord[]> {
    const chainRes = await this.client.query<AuditChainDbRow>(
      `SELECT sequence_no, transaction_id, prev_hash, entry_hash, canonical_payload, created_at
       FROM ledger_audit_chain
       ORDER BY sequence_no ASC`
    );

    if (chainRes.rows.length === 0) {
      return [];
    }

    const txIds = chainRes.rows.map((r) => r.transaction_id);

    const txRes = await this.client.query<TransactionHeaderRow>(
      `SELECT id, idempotency_key, type, status, description, reverses_transaction_id, posted_at, created_at
       FROM transactions
       WHERE id = ANY($1)`,
      [txIds]
    );

    const entriesRes = await this.client.query<AuditEntryRow>(
      `SELECT e.id, e.transaction_id, e.account_id, e.direction, e.amount, e.sequence, e.description, e.created_at, a.currency
       FROM entries e
       JOIN accounts a ON e.account_id = a.id
       WHERE e.transaction_id = ANY($1)
       ORDER BY e.transaction_id ASC, e.sequence ASC`,
      [txIds]
    );

    const txMap = new Map(txRes.rows.map((r) => [r.id, r]));
    const entriesByTx = new Map<string, AuditEntryRow[]>();
    for (const row of entriesRes.rows) {
      const list = entriesByTx.get(row.transaction_id) ?? [];
      list.push(row);
      entriesByTx.set(row.transaction_id, list);
    }

    return chainRes.rows.map((row) => {
      const txRow = txMap.get(row.transaction_id);
      const liveTransaction = txRow
        ? this.reconstructTransaction(txRow, entriesByTx.get(row.transaction_id) ?? [])
        : null;

      return {
        link: {
          sequenceNo: Number(row.sequence_no),
          transactionId: row.transaction_id,
          prevHash: row.prev_hash.trim(),
          entryHash: row.entry_hash.trim(),
          canonicalPayload: row.canonical_payload as CanonicalTransactionAuditPayload,
          createdAt: row.created_at,
        },
        liveTransaction,
      };
    });
  }

  private reconstructTransaction(txRow: TransactionHeaderRow, entryRows: AuditEntryRow[]): Transaction | null {
    const entries: Entry[] = [];
    for (const er of entryRows) {
      const currencyRes = Currency.create(er.currency);
      if (currencyRes.isFailure) return null;
      const moneyRes = Money.create(BigInt(er.amount), currencyRes.getValue());
      if (moneyRes.isFailure) return null;

      const entryRes = Entry.create(
        {
          transactionId: er.transaction_id,
          accountId: er.account_id,
          direction: er.direction as EntryDirection,
          amount: moneyRes.getValue(),
          sequence: Number(er.sequence),
          description: er.description ?? undefined,
          createdAt: er.created_at,
        },
        er.id
      );
      if (entryRes.isFailure) return null;
      entries.push(entryRes.getValue());
    }

    const txRes = Transaction.create(
      {
        idempotencyKey: txRow.idempotency_key,
        description: txRow.description,
        type: txRow.type as TransactionType,
        reversesTransactionId: txRow.reverses_transaction_id ?? undefined,
        entries,
        status: txRow.status as TransactionStatus,
        postedAt: txRow.posted_at ?? undefined,
        createdAt: txRow.created_at,
      },
      txRow.id
    );

    return txRes.isSuccess ? txRes.getValue() : null;
  }
}
