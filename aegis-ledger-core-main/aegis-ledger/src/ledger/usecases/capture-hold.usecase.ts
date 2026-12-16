import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import { IIdempotencyStore } from './ports/idempotency-store.port.js';
import { Money } from '../domain/value-objects/money.vo.js';
import { Entry, EntryDirection } from '../domain/entities/entry.entity.js';
import { Transaction } from '../domain/entities/transaction.entity.js';
import {
  AccountFrozenError,
  AccountNotFoundError,
  CurrencyMismatchError,
  HoldNotFoundError,
  ValidationDomainError,
} from '../domain/exceptions/ledger.exceptions.js';
import {
  CaptureHoldInput,
  CaptureHoldOutput,
  formatAccountHoldSnapshot,
  formatHoldOutput,
} from './dtos/hold.dto.js';
import {
  acquireOrReplayIdempotency,
  computeCanonicalHash,
  mapPgPersistenceError,
  safeFailIdempotency,
} from './shared/idempotency-helper.js';

export class CaptureHoldUseCase {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly idempotencyStore: IIdempotencyStore
  ) {}

  public async execute(input: CaptureHoldInput): Promise<Result<CaptureHoldOutput, Error>> {
    const idempKey = input.idempotencyKey?.trim();
    if (idempKey) {
      const requestHash = computeCanonicalHash({
        action: 'CAPTURE_HOLD',
        holdId: input.holdId.trim(),
        destinationAccountId: input.destinationAccountId?.trim() ?? null,
        amount: input.amount?.trim() ?? null,
        description: input.description?.trim() ?? null,
      });

      const guard = await acquireOrReplayIdempotency<CaptureHoldOutput>(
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
      const output = await this.unitOfWork.execute(async ({ ledgerRepo, idempotencyStore, holdRepo, outboxRepo, auditRepo }) => {
        if (!holdRepo) {
          throw new Error('Hold repository is not configured in UnitOfWork.');
        }

        // Lock hold row first so concurrent Capture vs Void serialize cleanly
        const hold = await holdRepo.findHoldById(input.holdId, true);
        if (!hold) {
          throw new HoldNotFoundError(input.holdId);
        }

        const destAccountId = input.destinationAccountId?.trim() || hold.destinationAccountId;
        if (!destAccountId) {
          throw new ValidationDomainError(
            'destinationAccountId must be specified either on the hold or in the capture request.'
          );
        }

        // Canonical ascending lock order on accounts prevents deadlocks
        const accountIds = Array.from(new Set([hold.accountId, destAccountId])).sort();
        const lockedAccounts = await ledgerRepo.findAccountsByIds(accountIds, true);
        const accountMap = new Map(lockedAccounts.map((a) => [a.id, a]));

        const sourceAccount = accountMap.get(hold.accountId);
        if (!sourceAccount) {
          throw new AccountNotFoundError(hold.accountId);
        }
        const destAccount = accountMap.get(destAccountId);
        if (!destAccount) {
          throw new AccountNotFoundError(destAccountId);
        }

        if (sourceAccount.status !== 'ACTIVE') {
          throw new AccountFrozenError(sourceAccount.id);
        }
        if (destAccount.status !== 'ACTIVE') {
          throw new AccountFrozenError(destAccount.id);
        }
        if (!destAccount.currency.equals(sourceAccount.currency)) {
          throw new CurrencyMismatchError(sourceAccount.currency.code, destAccount.currency.code);
        }

        let requestedCaptureMoney: Money | undefined;
        if (input.amount !== undefined) {
          const moneyRes = Money.create(input.amount, hold.amount.currency);
          if (moneyRes.isFailure) {
            throw moneyRes.getError();
          }
          requestedCaptureMoney = moneyRes.getValue();
        }

        const captureTxId = randomUUID();
        const captureRes = hold.capture(requestedCaptureMoney, destAccount.id, captureTxId);
        if (captureRes.isFailure) {
          throw captureRes.getError();
        }
        const outcome = captureRes.getValue();

        // Release the full held amount first (partial excess returns to available_balance)
        const releaseRes = sourceAccount.releaseHold(outcome.releasedHoldAmount);
        if (releaseRes.isFailure) {
          throw releaseRes.getError();
        }

        // Build balanced double-entry transaction for the captured amount
        const sourceDirection: EntryDirection = sourceAccount.isNormalDebit() ? 'CREDIT' : 'DEBIT';
        const destDirection: EntryDirection = sourceDirection === 'CREDIT' ? 'DEBIT' : 'CREDIT';

        const txDescription =
          input.description?.trim() ||
          hold.description ||
          `Capture of hold ${hold.id}`;

        const entry0Res = Entry.create(
          {
            transactionId: captureTxId,
            accountId: sourceAccount.id,
            direction: sourceDirection,
            amount: outcome.capturedAmount,
            sequence: 0,
            description: `Hold capture debit/outflow (${hold.id})`,
          },
          randomUUID()
        );
        if (entry0Res.isFailure) throw entry0Res.getError();

        const entry1Res = Entry.create(
          {
            transactionId: captureTxId,
            accountId: destAccount.id,
            direction: destDirection,
            amount: outcome.capturedAmount,
            sequence: 1,
            description: `Hold capture credit/inflow (${hold.id})`,
          },
          randomUUID()
        );
        if (entry1Res.isFailure) throw entry1Res.getError();

        const txIdempotencyKey = idempKey ? `hold-capture:${idempKey}` : `hold-capture:${hold.id}:${captureTxId}`;
        const txRes = Transaction.create(
          {
            idempotencyKey: txIdempotencyKey,
            description: txDescription,
            entries: [entry0Res.getValue(), entry1Res.getValue()],
            type: 'STANDARD',
            status: 'DRAFT',
          },
          captureTxId
        );
        if (txRes.isFailure) throw txRes.getError();
        const transaction = txRes.getValue();

        const applySrcRes = sourceAccount.applyEntry(entry0Res.getValue());
        if (applySrcRes.isFailure) throw applySrcRes.getError();

        const applyDstRes = destAccount.applyEntry(entry1Res.getValue());
        if (applyDstRes.isFailure) throw applyDstRes.getError();

        const postRes = transaction.post();
        if (postRes.isFailure) throw postRes.getError();

        await ledgerRepo.saveTransaction(transaction);
        for (const accId of accountIds) {
          await ledgerRepo.updateAccountBalance(accountMap.get(accId)!);
        }
        await holdRepo.saveHold(hold);

        if (auditRepo) {
          await auditRepo.appendTransaction(transaction);
        }

        if (outboxRepo) {
          await outboxRepo.enqueue({
            id: randomUUID(),
            aggregateType: 'Hold',
            aggregateId: hold.id,
            eventType: 'HoldCaptured',
            payload: {
              holdId: hold.id,
              accountId: hold.accountId,
              destinationAccountId: destAccount.id,
              capturedAmountMinorUnits: outcome.capturedAmount.amount.toString(),
              excessReleasedMinorUnits: outcome.excessReleasedAmount.amount.toString(),
              captureTransactionId: transaction.id,
              currency: hold.amount.currency.code,
            },
          });
        }

        const resultOutput: CaptureHoldOutput = {
          hold: formatHoldOutput(hold),
          transactionId: transaction.id,
          capturedAmountMinorUnits: outcome.capturedAmount.amount.toString(),
          excessReleasedMinorUnits: outcome.excessReleasedAmount.amount.toString(),
          sourceAccountBalances: formatAccountHoldSnapshot(sourceAccount),
        };

        if (idempKey) {
          await idempotencyStore.complete(idempKey, resultOutput, transaction.id);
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
