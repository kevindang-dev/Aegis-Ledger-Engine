import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'crypto';
import {
  BalanceSnapshotRecord,
  IReconciliationRepository,
  ReconciliationDataset,
  ReconciliationRunRecord,
} from '../../../src/ledger/usecases/ports/reconciliation-repository.port.js';
import { ILedgerRepository } from '../../../src/ledger/usecases/ports/ledger-repository.port.js';
import { IIdempotencyStore } from '../../../src/ledger/usecases/ports/idempotency-store.port.js';
import { IUnitOfWork, UnitOfWorkRepositories } from '../../../src/ledger/usecases/ports/unit-of-work.port.js';
import {
  CreateSnapshotsUseCase,
  ListSnapshotsUseCase,
} from '../../../src/ledger/usecases/create-snapshots.usecase.js';
import {
  ListReconciliationRunsUseCase,
  ReconcileLedgerUseCase,
} from '../../../src/ledger/usecases/reconcile-ledger.usecase.js';

class InMemoryReconciliationRepo implements IReconciliationRepository {
  public dataset: ReconciliationDataset = {
    asOfTransactionSeq: 5,
    currencyTotals: [],
    accounts: [],
  };
  public snapshots: BalanceSnapshotRecord[] = [];
  public runs: ReconciliationRunRecord[] = [];

  async captureConsistentSnapshots(batchId: string, createdAt = new Date()): Promise<BalanceSnapshotRecord[]> {
    const batch = this.dataset.accounts.map((a) => ({
      id: randomUUID(),
      snapshotBatchId: batchId,
      accountId: a.accountId,
      currency: a.currency,
      postedBalance: a.postedBalance,
      heldBalance: a.heldBalance,
      asOfTransactionSeq: this.dataset.asOfTransactionSeq,
      createdAt,
    }));
    this.snapshots.unshift(...batch);
    return batch;
  }

  async listSnapshots(limit = 50): Promise<BalanceSnapshotRecord[]> {
    return this.snapshots.slice(0, limit);
  }

  async getReconciliationDataset(): Promise<ReconciliationDataset> {
    return this.dataset;
  }

  async saveReconciliationRun(run: ReconciliationRunRecord): Promise<void> {
    this.runs.unshift(run);
  }

  async listReconciliationRuns(limit = 25): Promise<ReconciliationRunRecord[]> {
    return this.runs.slice(0, limit);
  }
}

class ReconciliationUnitOfWork implements IUnitOfWork {
  constructor(private readonly repo: InMemoryReconciliationRepo) {}

  async execute<T>(work: (repositories: UnitOfWorkRepositories) => Promise<T>): Promise<T> {
    return work({
      ledgerRepo: {} as ILedgerRepository,
      idempotencyStore: {} as IIdempotencyStore,
      reconciliationRepo: this.repo,
    });
  }
}

describe('Phase 4 Balance Snapshots & 3-Invariant Reconciliation UseCases', () => {
  let repo: InMemoryReconciliationRepo;
  let uow: ReconciliationUnitOfWork;
  let createSnapshots: CreateSnapshotsUseCase;
  let listSnapshots: ListSnapshotsUseCase;
  let reconcileLedger: ReconcileLedgerUseCase;
  let listRuns: ListReconciliationRunsUseCase;

  beforeEach(() => {
    repo = new InMemoryReconciliationRepo();
    uow = new ReconciliationUnitOfWork(repo);
    createSnapshots = new CreateSnapshotsUseCase(uow);
    listSnapshots = new ListSnapshotsUseCase(repo);
    reconcileLedger = new ReconcileLedgerUseCase(uow);
    listRuns = new ListReconciliationRunsUseCase(repo);

    repo.dataset = {
      asOfTransactionSeq: 12,
      currencyTotals: [{ currency: 'USD', totalDebits: 50000n, totalCredits: 50000n }],
      accounts: [
        {
          accountId: 'acc-1',
          accountCode: 'TREASURY',
          accountType: 'ASSET',
          currency: 'USD',
          postedBalance: 50000n,
          heldBalance: 0n,
          computedEntriesBalance: 50000n,
          computedActiveHeldBalance: 0n,
        },
        {
          accountId: 'acc-2',
          accountCode: 'WALLET',
          accountType: 'LIABILITY',
          currency: 'USD',
          postedBalance: 50000n,
          heldBalance: 12000n,
          computedEntriesBalance: 50000n,
          computedActiveHeldBalance: 12000n,
        },
      ],
    };
  });

  it('should create consistent balance snapshots and return BALANCED on clean ledger', async () => {
    const snapRes = await createSnapshots.execute();
    expect(snapRes.isSuccess).toBe(true);
    expect(snapRes.getValue().count).toBe(2);
    expect(snapRes.getValue().asOfTransactionSeq).toBe(12);
    expect(snapRes.getValue().snapshots[1]!.availableBalanceMinorUnits).toBe('38000');

    const storedSnaps = (await listSnapshots.execute()).getValue();
    expect(storedSnaps.count).toBe(2);

    const recRes = await reconcileLedger.execute();
    expect(recRes.isSuccess).toBe(true);
    expect(recRes.getValue().status).toBe('BALANCED');
    expect(recRes.getValue().discrepancies).toHaveLength(0);
    expect(recRes.getValue().checkedAccounts).toBe(2);
    expect(recRes.getValue().checkedCurrencies).toBe(1);
  });

  it('should detect all 3 discrepancy classes (GLOBAL_CURRENCY_IMBALANCE, ACCOUNT_POSTED_BALANCE_MISMATCH, ACCOUNT_HELD_BALANCE_MISMATCH)', async () => {
    // Inject global currency imbalance, posted drift on WALLET, and held drift on TREASURY
    repo.dataset.currencyTotals[0]!.totalCredits = 49000n;
    repo.dataset.accounts[1]!.postedBalance = 55000n;
    repo.dataset.accounts[0]!.heldBalance = 1500n;

    const recRes = await reconcileLedger.execute();
    expect(recRes.isSuccess).toBe(true);
    const out = recRes.getValue();
    expect(out.status).toBe('DISCREPANCY_DETECTED');
    expect(out.discrepancies).toHaveLength(3);

    const kinds = out.discrepancies.map((d) => d.kind);
    expect(kinds).toContain('GLOBAL_CURRENCY_IMBALANCE');
    expect(kinds).toContain('ACCOUNT_POSTED_BALANCE_MISMATCH');
    expect(kinds).toContain('ACCOUNT_HELD_BALANCE_MISMATCH');

    const runs = (await listRuns.execute()).getValue();
    expect(runs.count).toBe(1);
    expect(runs.runs[0]!.status).toBe('DISCREPANCY_DETECTED');
  });
});
