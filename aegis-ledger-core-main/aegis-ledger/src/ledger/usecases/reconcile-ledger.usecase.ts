import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import {
  IReconciliationRepository,
  ReconciliationCurrencySummary,
  ReconciliationDiscrepancy,
  ReconciliationRunRecord,
} from './ports/reconciliation-repository.port.js';
import {
  ListReconciliationRunsOutput,
  ReconciliationRunOutput,
  formatReconciliationRunOutput,
} from './dtos/reconciliation.dto.js';

export class ReconcileLedgerUseCase {
  constructor(private readonly unitOfWork: IUnitOfWork) {}

  public async execute(): Promise<Result<ReconciliationRunOutput, Error>> {
    try {
      const runRecord = await this.unitOfWork.execute(async ({ reconciliationRepo }) => {
        if (!reconciliationRepo) {
          throw new Error('Reconciliation repository is not configured in UnitOfWork.');
        }

        const dataset = await reconciliationRepo.getReconciliationDataset();
        const discrepancies: ReconciliationDiscrepancy[] = [];
        const currencySummaries: ReconciliationCurrencySummary[] = [];

        // Invariant 1: Global SUM(DEBIT) == SUM(CREDIT) per currency
        for (const curTotal of dataset.currencyTotals) {
          const balanced = curTotal.totalDebits === curTotal.totalCredits;
          currencySummaries.push({
            currency: curTotal.currency,
            totalDebitsMinorUnits: curTotal.totalDebits.toString(),
            totalCreditsMinorUnits: curTotal.totalCredits.toString(),
            balanced,
          });

          if (!balanced) {
            const delta = curTotal.totalDebits - curTotal.totalCredits;
            discrepancies.push({
              kind: 'GLOBAL_CURRENCY_IMBALANCE',
              currency: curTotal.currency,
              expectedMinorUnits: curTotal.totalDebits.toString(),
              actualMinorUnits: curTotal.totalCredits.toString(),
              deltaMinorUnits: delta.toString(),
              message: `Global double-entry imbalance for ${curTotal.currency}: debits=${curTotal.totalDebits}, credits=${curTotal.totalCredits}.`,
            });
          }
        }

        // Invariants 2 & 3: Per-account posted_balance == SUM(entries) AND held_balance == SUM(active holds)
        for (const acc of dataset.accounts) {
          if (acc.postedBalance !== acc.computedEntriesBalance) {
            const delta = acc.postedBalance - acc.computedEntriesBalance;
            discrepancies.push({
              kind: 'ACCOUNT_POSTED_BALANCE_MISMATCH',
              currency: acc.currency,
              accountId: acc.accountId,
              accountCode: acc.accountCode,
              expectedMinorUnits: acc.computedEntriesBalance.toString(),
              actualMinorUnits: acc.postedBalance.toString(),
              deltaMinorUnits: delta.toString(),
              message: `Account ${acc.accountCode} (${acc.accountId}) posted_balance=${acc.postedBalance} diverges from SUM(entries)=${acc.computedEntriesBalance}.`,
            });
          }

          if (acc.heldBalance !== acc.computedActiveHeldBalance) {
            const delta = acc.heldBalance - acc.computedActiveHeldBalance;
            discrepancies.push({
              kind: 'ACCOUNT_HELD_BALANCE_MISMATCH',
              currency: acc.currency,
              accountId: acc.accountId,
              accountCode: acc.accountCode,
              expectedMinorUnits: acc.computedActiveHeldBalance.toString(),
              actualMinorUnits: acc.heldBalance.toString(),
              deltaMinorUnits: delta.toString(),
              message: `Account ${acc.accountCode} (${acc.accountId}) held_balance=${acc.heldBalance} diverges from active holds sum=${acc.computedActiveHeldBalance}.`,
            });
          }
        }

        const record: ReconciliationRunRecord = {
          id: randomUUID(),
          status: discrepancies.length === 0 ? 'BALANCED' : 'DISCREPANCY_DETECTED',
          checkedAccounts: dataset.accounts.length,
          checkedCurrencies: dataset.currencyTotals.length,
          asOfTransactionSeq: dataset.asOfTransactionSeq,
          currencyTotals: currencySummaries,
          discrepancies,
          createdAt: new Date(),
        };

        await reconciliationRepo.saveReconciliationRun(record);
        return record;
      });

      return Result.ok(formatReconciliationRunOutput(runRecord));
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}

export class ListReconciliationRunsUseCase {
  constructor(private readonly reconciliationRepo: IReconciliationRepository) {}

  public async execute(limit: number = 25): Promise<Result<ListReconciliationRunsOutput, Error>> {
    try {
      const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
      const runs = await this.reconciliationRepo.listReconciliationRuns(safeLimit);
      const formatted = runs.map(formatReconciliationRunOutput);
      return Result.ok({
        runs: formatted,
        count: formatted.length,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
