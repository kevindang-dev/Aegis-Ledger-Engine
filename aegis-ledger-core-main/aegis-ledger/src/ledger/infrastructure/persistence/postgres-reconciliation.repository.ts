import { randomUUID } from 'crypto';
import pg from 'pg';
import { AccountType } from '../../domain/entities/account.entity.js';
import {
  AccountReconciliationRow,
  BalanceSnapshotRecord,
  CurrencyEntryTotalInput,
  IReconciliationRepository,
  ReconciliationCurrencySummary,
  ReconciliationDataset,
  ReconciliationDiscrepancy,
  ReconciliationRunRecord,
  ReconciliationStatus,
} from '../../usecases/ports/reconciliation-repository.port.js';

interface SnapshotDbRow {
  id: string;
  snapshot_batch_id: string;
  account_id: string;
  currency: string;
  posted_balance: string;
  held_balance: string;
  as_of_transaction_seq: string;
  created_at: Date;
}

interface ReconciliationAccountDbRow {
  id: string;
  code: string;
  type: string;
  currency: string;
  posted_balance: string;
  held_balance: string;
  sum_debit: string;
  sum_credit: string;
  sum_active_held: string;
}

interface ReconciliationRunDbRow {
  id: string;
  status: string;
  checked_accounts: number;
  checked_currencies: number;
  as_of_transaction_seq: string;
  currency_totals: unknown;
  discrepancies: unknown;
  created_at: Date;
}

export class PostgresReconciliationRepository implements IReconciliationRepository {
  constructor(private readonly client: pg.PoolClient | pg.Pool) {}

  public async captureConsistentSnapshots(
    snapshotBatchId: string,
    createdAt: Date = new Date()
  ): Promise<BalanceSnapshotRecord[]> {
    const seqRes = await this.client.query<{ latest_sequence: string }>(
      'SELECT latest_sequence FROM ledger_audit_head WHERE id = 1'
    );
    const asOfSeq = seqRes.rows[0] ? Number(seqRes.rows[0].latest_sequence) : 0;

    const accountsRes = await this.client.query<{
      id: string;
      currency: string;
      balance: string;
      held_balance: string;
    }>(
      `SELECT id, currency, balance, held_balance
       FROM accounts
       ORDER BY id ASC
       FOR SHARE`
    );

    const results: BalanceSnapshotRecord[] = [];
    for (const acc of accountsRes.rows) {
      const id = randomUUID();
      await this.client.query(
        `INSERT INTO balance_snapshots (
           id, snapshot_batch_id, account_id, currency, posted_balance, held_balance, as_of_transaction_seq, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          snapshotBatchId,
          acc.id,
          acc.currency,
          acc.balance,
          acc.held_balance ?? '0',
          asOfSeq,
          createdAt,
        ]
      );

      results.push({
        id,
        snapshotBatchId,
        accountId: acc.id,
        currency: acc.currency,
        postedBalance: BigInt(acc.balance),
        heldBalance: BigInt(acc.held_balance ?? '0'),
        asOfTransactionSeq: asOfSeq,
        createdAt,
      });
    }

    return results;
  }

  public async listSnapshots(limit: number = 50): Promise<BalanceSnapshotRecord[]> {
    const res = await this.client.query<SnapshotDbRow>(
      `SELECT id, snapshot_batch_id, account_id, currency, posted_balance, held_balance, as_of_transaction_seq, created_at
       FROM balance_snapshots
       ORDER BY created_at DESC, account_id ASC
       LIMIT $1`,
      [limit]
    );

    return res.rows.map((r) => ({
      id: r.id,
      snapshotBatchId: r.snapshot_batch_id,
      accountId: r.account_id,
      currency: r.currency,
      postedBalance: BigInt(r.posted_balance),
      heldBalance: BigInt(r.held_balance),
      asOfTransactionSeq: Number(r.as_of_transaction_seq),
      createdAt: r.created_at,
    }));
  }

  public async getReconciliationDataset(): Promise<ReconciliationDataset> {
    const seqRes = await this.client.query<{ latest_sequence: string }>(
      'SELECT latest_sequence FROM ledger_audit_head WHERE id = 1'
    );
    const asOfTransactionSeq = seqRes.rows[0] ? Number(seqRes.rows[0].latest_sequence) : 0;

    const curRes = await this.client.query<{
      currency: string;
      total_debits: string;
      total_credits: string;
    }>(
      `SELECT
         a.currency,
         COALESCE(SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE 0 END), 0)::TEXT AS total_debits,
         COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount ELSE 0 END), 0)::TEXT AS total_credits
       FROM entries e
       JOIN accounts a ON e.account_id = a.id
       GROUP BY a.currency
       ORDER BY a.currency ASC`
    );

    const currencyTotals: CurrencyEntryTotalInput[] = curRes.rows.map((r) => ({
      currency: r.currency,
      totalDebits: BigInt(r.total_debits),
      totalCredits: BigInt(r.total_credits),
    }));

    const accRes = await this.client.query<ReconciliationAccountDbRow>(
      `WITH entry_sums AS (
         SELECT
           e.account_id,
           SUM(CASE WHEN e.direction = 'DEBIT' THEN e.amount ELSE 0 END)::TEXT AS sum_debit,
           SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount ELSE 0 END)::TEXT AS sum_credit
         FROM entries e
         GROUP BY e.account_id
       ),
       active_hold_sums AS (
         SELECT
           h.account_id,
           COALESCE(SUM(h.amount - h.captured_amount), 0)::TEXT AS sum_active_held
         FROM holds h
         WHERE h.status = 'ACTIVE'
         GROUP BY h.account_id
       )
       SELECT
         a.id,
         a.code,
         a.type,
         a.currency,
         a.balance::TEXT AS posted_balance,
         COALESCE(a.held_balance, 0)::TEXT AS held_balance,
         COALESCE(es.sum_debit, '0') AS sum_debit,
         COALESCE(es.sum_credit, '0') AS sum_credit,
         COALESCE(hs.sum_active_held, '0') AS sum_active_held
       FROM accounts a
       LEFT JOIN entry_sums es ON es.account_id = a.id
       LEFT JOIN active_hold_sums hs ON hs.account_id = a.id
       ORDER BY a.code ASC`
    );

    const accounts: AccountReconciliationRow[] = accRes.rows.map((r) => {
      const accountType = r.type as AccountType;
      const sumDebit = BigInt(r.sum_debit);
      const sumCredit = BigInt(r.sum_credit);
      const computedEntriesBalance =
        accountType === 'ASSET' || accountType === 'EXPENSE'
          ? sumDebit - sumCredit
          : sumCredit - sumDebit;

      return {
        accountId: r.id,
        accountCode: r.code,
        accountType,
        currency: r.currency,
        postedBalance: BigInt(r.posted_balance),
        heldBalance: BigInt(r.held_balance),
        computedEntriesBalance,
        computedActiveHeldBalance: BigInt(r.sum_active_held),
      };
    });

    return {
      asOfTransactionSeq,
      currencyTotals,
      accounts,
    };
  }

  public async saveReconciliationRun(run: ReconciliationRunRecord): Promise<void> {
    await this.client.query(
      `INSERT INTO reconciliation_runs (
         id, status, checked_accounts, checked_currencies, as_of_transaction_seq, currency_totals, discrepancies, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
      [
        run.id,
        run.status,
        run.checkedAccounts,
        run.checkedCurrencies,
        run.asOfTransactionSeq,
        JSON.stringify(run.currencyTotals),
        JSON.stringify(run.discrepancies),
        run.createdAt,
      ]
    );
  }

  public async listReconciliationRuns(limit: number = 25): Promise<ReconciliationRunRecord[]> {
    const res = await this.client.query<ReconciliationRunDbRow>(
      `SELECT id, status, checked_accounts, checked_currencies, as_of_transaction_seq, currency_totals, discrepancies, created_at
       FROM reconciliation_runs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );

    return res.rows.map((r) => ({
      id: r.id,
      status: r.status as ReconciliationStatus,
      checkedAccounts: Number(r.checked_accounts),
      checkedCurrencies: Number(r.checked_currencies),
      asOfTransactionSeq: Number(r.as_of_transaction_seq),
      currencyTotals: Array.isArray(r.currency_totals)
        ? (r.currency_totals as ReconciliationCurrencySummary[])
        : [],
      discrepancies: Array.isArray(r.discrepancies)
        ? (r.discrepancies as ReconciliationDiscrepancy[])
        : [],
      createdAt: r.created_at,
    }));
  }
}
