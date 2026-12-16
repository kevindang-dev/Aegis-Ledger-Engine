import {
  BalanceSnapshotRecord,
  ReconciliationCurrencySummary,
  ReconciliationDiscrepancy,
  ReconciliationRunRecord,
  ReconciliationStatus,
} from '../ports/reconciliation-repository.port.js';

export interface BalanceSnapshotOutput {
  id: string;
  snapshotBatchId: string;
  accountId: string;
  currency: string;
  postedBalanceMinorUnits: string;
  heldBalanceMinorUnits: string;
  availableBalanceMinorUnits: string;
  asOfTransactionSeq: number;
  createdAt: string;
}

export interface CreateSnapshotsOutput {
  snapshotBatchId: string;
  asOfTransactionSeq: number;
  count: number;
  createdAt: string;
  snapshots: BalanceSnapshotOutput[];
}

export interface ReconciliationRunOutput {
  runId: string;
  status: ReconciliationStatus;
  checkedAccounts: number;
  checkedCurrencies: number;
  asOfTransactionSeq: number;
  currencyTotals: ReconciliationCurrencySummary[];
  discrepancies: ReconciliationDiscrepancy[];
  createdAt: string;
}

export interface ListReconciliationRunsOutput {
  runs: ReconciliationRunOutput[];
  count: number;
}

export function formatBalanceSnapshotOutput(s: BalanceSnapshotRecord): BalanceSnapshotOutput {
  return {
    id: s.id,
    snapshotBatchId: s.snapshotBatchId,
    accountId: s.accountId,
    currency: s.currency,
    postedBalanceMinorUnits: s.postedBalance.toString(),
    heldBalanceMinorUnits: s.heldBalance.toString(),
    availableBalanceMinorUnits: (s.postedBalance - s.heldBalance).toString(),
    asOfTransactionSeq: s.asOfTransactionSeq,
    createdAt: s.createdAt.toISOString(),
  };
}

export function formatReconciliationRunOutput(run: ReconciliationRunRecord): ReconciliationRunOutput {
  return {
    runId: run.id,
    status: run.status,
    checkedAccounts: run.checkedAccounts,
    checkedCurrencies: run.checkedCurrencies,
    asOfTransactionSeq: run.asOfTransactionSeq,
    currencyTotals: run.currencyTotals,
    discrepancies: run.discrepancies,
    createdAt: run.createdAt.toISOString(),
  };
}
