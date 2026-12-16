import { AccountType } from '../../domain/entities/account.entity.js';

export type ReconciliationStatus = 'BALANCED' | 'DISCREPANCY_DETECTED';

export type DiscrepancyKind =
  | 'GLOBAL_CURRENCY_IMBALANCE'
  | 'ACCOUNT_POSTED_BALANCE_MISMATCH'
  | 'ACCOUNT_HELD_BALANCE_MISMATCH';

export interface BalanceSnapshotRecord {
  id: string;
  snapshotBatchId: string;
  accountId: string;
  currency: string;
  postedBalance: bigint;
  heldBalance: bigint;
  asOfTransactionSeq: number;
  createdAt: Date;
}

export interface CurrencyEntryTotalInput {
  currency: string;
  totalDebits: bigint;
  totalCredits: bigint;
}

export interface AccountReconciliationRow {
  accountId: string;
  accountCode: string;
  accountType: AccountType;
  currency: string;
  postedBalance: bigint;
  heldBalance: bigint;
  computedEntriesBalance: bigint;
  computedActiveHeldBalance: bigint;
}

export interface ReconciliationDataset {
  asOfTransactionSeq: number;
  currencyTotals: CurrencyEntryTotalInput[];
  accounts: AccountReconciliationRow[];
}

export interface ReconciliationDiscrepancy {
  kind: DiscrepancyKind;
  currency: string;
  accountId?: string | undefined;
  accountCode?: string | undefined;
  expectedMinorUnits: string;
  actualMinorUnits: string;
  deltaMinorUnits: string;
  message: string;
}

export interface ReconciliationCurrencySummary {
  currency: string;
  totalDebitsMinorUnits: string;
  totalCreditsMinorUnits: string;
  balanced: boolean;
}

export interface ReconciliationRunRecord {
  id: string;
  status: ReconciliationStatus;
  checkedAccounts: number;
  checkedCurrencies: number;
  asOfTransactionSeq: number;
  currencyTotals: ReconciliationCurrencySummary[];
  discrepancies: ReconciliationDiscrepancy[];
  createdAt: Date;
}

export interface IReconciliationRepository {
  captureConsistentSnapshots(snapshotBatchId: string, createdAt?: Date): Promise<BalanceSnapshotRecord[]>;
  listSnapshots(limit?: number): Promise<BalanceSnapshotRecord[]>;
  getReconciliationDataset(): Promise<ReconciliationDataset>;
  saveReconciliationRun(run: ReconciliationRunRecord): Promise<void>;
  listReconciliationRuns(limit?: number): Promise<ReconciliationRunRecord[]>;
}
