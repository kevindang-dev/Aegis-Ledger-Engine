import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import { IReconciliationRepository } from './ports/reconciliation-repository.port.js';
import {
  BalanceSnapshotOutput,
  CreateSnapshotsOutput,
  formatBalanceSnapshotOutput,
} from './dtos/reconciliation.dto.js';

export class CreateSnapshotsUseCase {
  constructor(private readonly unitOfWork: IUnitOfWork) {}

  public async execute(): Promise<Result<CreateSnapshotsOutput, Error>> {
    try {
      const batchId = randomUUID();
      const createdAt = new Date();

      const records = await this.unitOfWork.execute(async ({ reconciliationRepo }) => {
        if (!reconciliationRepo) {
          throw new Error('Reconciliation repository is not configured in UnitOfWork.');
        }
        return reconciliationRepo.captureConsistentSnapshots(batchId, createdAt);
      });

      const asOfSeq = records.length > 0 ? records[0]!.asOfTransactionSeq : 0;
      const snapshots: BalanceSnapshotOutput[] = records.map(formatBalanceSnapshotOutput);

      return Result.ok({
        snapshotBatchId: batchId,
        asOfTransactionSeq: asOfSeq,
        count: snapshots.length,
        createdAt: createdAt.toISOString(),
        snapshots,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}

export class ListSnapshotsUseCase {
  constructor(private readonly reconciliationRepo: IReconciliationRepository) {}

  public async execute(limit: number = 50): Promise<Result<{ snapshots: BalanceSnapshotOutput[]; count: number }, Error>> {
    try {
      const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
      const rows = await this.reconciliationRepo.listSnapshots(safeLimit);
      const formatted = rows.map(formatBalanceSnapshotOutput);
      return Result.ok({ snapshots: formatted, count: formatted.length });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
