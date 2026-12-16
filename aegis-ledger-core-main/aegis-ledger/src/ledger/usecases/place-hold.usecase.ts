import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import { IIdempotencyStore } from './ports/idempotency-store.port.js';
import { Currency } from '../domain/value-objects/currency.vo.js';
import { Money } from '../domain/value-objects/money.vo.js';
import { Hold } from '../domain/entities/hold.entity.js';
import {
  AccountFrozenError,
  AccountNotFoundError,
  CurrencyMismatchError,
  ValidationDomainError,
} from '../domain/exceptions/ledger.exceptions.js';
import {
  PlaceHoldInput,
  PlaceHoldOutput,
  formatAccountHoldSnapshot,
  formatHoldOutput,
} from './dtos/hold.dto.js';
import {
  acquireOrReplayIdempotency,
  computeCanonicalHash,
  mapPgPersistenceError,
  safeFailIdempotency,
} from './shared/idempotency-helper.js';

export class PlaceHoldUseCase {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly idempotencyStore: IIdempotencyStore
  ) {}

  public async execute(input: PlaceHoldInput): Promise<Result<PlaceHoldOutput, Error>> {
    const requestHash = computeCanonicalHash({
      accountId: input.accountId.trim(),
      destinationAccountId: input.destinationAccountId?.trim() ?? null,
      amount: input.amount.trim(),
      currency: input.currency.trim().toUpperCase(),
      description: input.description?.trim() ?? null,
      expiresAt: input.expiresAt?.trim() ?? null,
      metadata: input.metadata ?? {},
    });

    const guard = await acquireOrReplayIdempotency<PlaceHoldOutput>(
      this.idempotencyStore,
      input.idempotencyKey,
      requestHash,
      'hold'
    );
    if (guard.status === 'RETURN') {
      return guard.result;
    }

    try {
      const currencyRes = Currency.create(input.currency);
      if (currencyRes.isFailure) {
        await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, currencyRes.getError().message);
        return Result.fail(currencyRes.getError());
      }
      const currency = currencyRes.getValue();

      const amountRes = Money.create(input.amount, currency);
      if (amountRes.isFailure) {
        await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, amountRes.getError().message);
        return Result.fail(amountRes.getError());
      }

      let expiresAtDate: Date | undefined;
      if (input.expiresAt !== undefined) {
        expiresAtDate = new Date(input.expiresAt);
        if (Number.isNaN(expiresAtDate.getTime())) {
          const err = new ValidationDomainError(`Invalid expiresAt timestamp: "${input.expiresAt}".`);
          await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, err.message);
          return Result.fail(err);
        }
        if (expiresAtDate.getTime() <= Date.now()) {
          const err = new ValidationDomainError('Hold expiresAt must be in the future.');
          await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, err.message);
          return Result.fail(err);
        }
      }

      const holdId = randomUUID();
      const holdRes = Hold.create(
        {
          accountId: input.accountId,
          destinationAccountId: input.destinationAccountId,
          amount: amountRes.getValue(),
          idempotencyKey: input.idempotencyKey,
          description: input.description,
          expiresAt: expiresAtDate,
          metadata: input.metadata,
          emitPlacedEvent: true,
        },
        holdId
      );

      if (holdRes.isFailure) {
        await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, holdRes.getError().message);
        return Result.fail(holdRes.getError());
      }
      const hold = holdRes.getValue();

      const output = await this.unitOfWork.execute(async ({ ledgerRepo, idempotencyStore, holdRepo, outboxRepo }) => {
        if (!holdRepo) {
          throw new Error('Hold repository is not configured in UnitOfWork.');
        }

        const idsToLock = hold.destinationAccountId
          ? [hold.accountId, hold.destinationAccountId].sort()
          : [hold.accountId];
        const lockedAccounts = await ledgerRepo.findAccountsByIds(idsToLock, true);
        const accountMap = new Map(lockedAccounts.map((a) => [a.id, a]));

        const sourceAccount = accountMap.get(hold.accountId);
        if (!sourceAccount) {
          throw new AccountNotFoundError(hold.accountId);
        }

        if (hold.destinationAccountId) {
          const destAccount = accountMap.get(hold.destinationAccountId);
          if (!destAccount) {
            throw new AccountNotFoundError(hold.destinationAccountId);
          }
          if (destAccount.status !== 'ACTIVE') {
            throw new AccountFrozenError(destAccount.id);
          }
          if (!destAccount.currency.equals(currency)) {
            throw new CurrencyMismatchError(currency.code, destAccount.currency.code);
          }
        }

        const placeRes = sourceAccount.placeHold(hold.amount);
        if (placeRes.isFailure) {
          throw placeRes.getError();
        }

        await ledgerRepo.updateAccountBalance(sourceAccount);
        await holdRepo.saveHold(hold);

        if (outboxRepo) {
          await outboxRepo.enqueue({
            id: randomUUID(),
            aggregateType: 'Hold',
            aggregateId: hold.id,
            eventType: 'HoldPlaced',
            payload: {
              holdId: hold.id,
              accountId: hold.accountId,
              destinationAccountId: hold.destinationAccountId ?? null,
              amountMinorUnits: hold.amount.amount.toString(),
              currency: hold.amount.currency.code,
              expiresAt: hold.expiresAt?.toISOString() ?? null,
            },
          });
        }

        const resultOutput: PlaceHoldOutput = {
          hold: formatHoldOutput(hold),
          accountBalances: formatAccountHoldSnapshot(sourceAccount),
        };

        await idempotencyStore.complete(input.idempotencyKey, resultOutput);
        return resultOutput;
      });

      return Result.ok(output);
    } catch (error) {
      const mappedErr = mapPgPersistenceError(error as Error, input.idempotencyKey, 'hold');
      await safeFailIdempotency(this.idempotencyStore, input.idempotencyKey, mappedErr.message);
      return Result.fail(mappedErr);
    }
  }
}
