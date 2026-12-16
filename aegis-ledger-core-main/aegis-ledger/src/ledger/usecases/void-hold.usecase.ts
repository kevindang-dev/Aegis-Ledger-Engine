import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import { IIdempotencyStore } from './ports/idempotency-store.port.js';
import { AccountNotFoundError, HoldNotFoundError } from '../domain/exceptions/ledger.exceptions.js';
import {
  VoidHoldInput,
  VoidHoldOutput,
  formatAccountHoldSnapshot,
  formatHoldOutput,
} from './dtos/hold.dto.js';
import {
  acquireOrReplayIdempotency,
  computeCanonicalHash,
  mapPgPersistenceError,
  safeFailIdempotency,
} from './shared/idempotency-helper.js';

export class VoidHoldUseCase {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly idempotencyStore: IIdempotencyStore
  ) {}

  public async execute(input: VoidHoldInput): Promise<Result<VoidHoldOutput, Error>> {
    const idempKey = input.idempotencyKey?.trim();
    if (idempKey) {
      const requestHash = computeCanonicalHash({
        action: 'VOID_HOLD',
        holdId: input.holdId.trim(),
        reason: input.reason?.trim() ?? null,
      });

      const guard = await acquireOrReplayIdempotency<VoidHoldOutput>(
        this.idempotencyStore,
        idempKey,
        requestHash,
        'hold'
      );
      if (guard.status === 'RETURN') {
        return guard.result;
      }
    }

    try {
      const output = await this.unitOfWork.execute(async ({ ledgerRepo, idempotencyStore, holdRepo, outboxRepo }) => {
        if (!holdRepo) {
          throw new Error('Hold repository is not configured in UnitOfWork.');
        }

        const hold = await holdRepo.findHoldById(input.holdId, true);
        if (!hold) {
          throw new HoldNotFoundError(input.holdId);
        }

        const lockedAccounts = await ledgerRepo.findAccountsByIds([hold.accountId], true);
        const sourceAccount = lockedAccounts[0];
        if (!sourceAccount) {
          throw new AccountNotFoundError(hold.accountId);
        }

        const voidRes = hold.void();
        if (voidRes.isFailure) {
          throw voidRes.getError();
        }
        const releasedAmount = voidRes.getValue();

        const releaseRes = sourceAccount.releaseHold(releasedAmount);
        if (releaseRes.isFailure) {
          throw releaseRes.getError();
        }

        await ledgerRepo.updateAccountBalance(sourceAccount);
        await holdRepo.saveHold(hold);

        if (outboxRepo) {
          await outboxRepo.enqueue({
            id: randomUUID(),
            aggregateType: 'Hold',
            aggregateId: hold.id,
            eventType: 'HoldVoided',
            payload: {
              holdId: hold.id,
              accountId: hold.accountId,
              releasedAmountMinorUnits: releasedAmount.amount.toString(),
              currency: hold.amount.currency.code,
              reason: input.reason?.trim() ?? null,
            },
          });
        }

        const resultOutput: VoidHoldOutput = {
          hold: formatHoldOutput(hold),
          releasedAmountMinorUnits: releasedAmount.amount.toString(),
          sourceAccountBalances: formatAccountHoldSnapshot(sourceAccount),
        };

        if (idempKey) {
          await idempotencyStore.complete(idempKey, resultOutput);
        }

        return resultOutput;
      });

      return Result.ok(output);
    } catch (error) {
      const mappedErr = mapPgPersistenceError(error as Error, idempKey ?? input.holdId, 'hold');
      if (idempKey) {
        await safeFailIdempotency(this.idempotencyStore, idempKey, mappedErr.message);
      }
      return Result.fail(mappedErr);
    }
  }
}
