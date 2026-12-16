import { describe, it, expect } from 'vitest';
import { Hold } from '../../../src/ledger/domain/entities/hold.entity.js';
import { Account } from '../../../src/ledger/domain/entities/account.entity.js';
import { Entry } from '../../../src/ledger/domain/entities/entry.entity.js';
import { Currency } from '../../../src/ledger/domain/value-objects/currency.vo.js';
import { Money } from '../../../src/ledger/domain/value-objects/money.vo.js';
import {
  AccountFrozenError,
  HoldAlreadyFinalizedError,
  HoldExpiredError,
  InsufficientFundsError,
  InvalidHoldAmountError,
  ValidationDomainError,
} from '../../../src/ledger/domain/exceptions/ledger.exceptions.js';

describe('Hold Entity & Account Hold Balance Invariants', () => {
  const usd = Currency.USD();

  const createWallet = (initialCents: bigint, allowNegative = false): Account => {
    return Account.create(
      {
        code: 'WALLET-01',
        name: 'User Wallet',
        type: 'LIABILITY',
        currency: usd,
        initialBalance: Money.create(initialCents, usd).getValue(),
        allowNegativeBalance: allowNegative,
      },
      'acc-src-1'
    ).getValue();
  };

  it('should compute availableBalance = postedBalance - heldBalance and prevent overdraft into held funds', () => {
    const account = createWallet(10000n); // $100.00
    expect(account.postedBalance.amount).toBe(10000n);
    expect(account.heldBalance.amount).toBe(0n);
    expect(account.availableBalance.amount).toBe(10000n);

    const holdRes = account.placeHold(Money.create(4000n, usd).getValue());
    expect(holdRes.isSuccess).toBe(true);
    expect(account.postedBalance.amount).toBe(10000n);
    expect(account.heldBalance.amount).toBe(4000n);
    expect(account.availableBalance.amount).toBe(6000n);

    // Attempt hold exceeding remaining availableBalance ($60.00) must fail
    const secondHoldRes = account.placeHold(Money.create(7000n, usd).getValue());
    expect(secondHoldRes.isFailure).toBe(true);
    expect(secondHoldRes.getError()).toBeInstanceOf(InsufficientFundsError);
    expect(account.heldBalance.amount).toBe(4000n);

    // Attempt DEBIT entry on LIABILITY account reducing posted balance into held funds ($60 available < $70 debit)
    const debitEntry = Entry.create(
      {
        transactionId: 'tx-1',
        accountId: account.id,
        direction: 'DEBIT',
        amount: Money.create(7000n, usd).getValue(),
        sequence: 0,
      },
      'entry-1'
    ).getValue();

    const applyRes = account.applyEntry(debitEntry);
    expect(applyRes.isFailure).toBe(true);
    expect(applyRes.getError()).toBeInstanceOf(InsufficientFundsError);

    // Releasing hold restores availableBalance
    const releaseRes = account.releaseHold(Money.create(4000n, usd).getValue());
    expect(releaseRes.isSuccess).toBe(true);
    expect(account.heldBalance.amount).toBe(0n);
    expect(account.availableBalance.amount).toBe(10000n);
  });

  it('should reject hold placement on frozen account and over-release of held balance', () => {
    const account = createWallet(5000n);
    account.freeze();

    const frozenHold = account.placeHold(Money.create(1000n, usd).getValue());
    expect(frozenHold.isFailure).toBe(true);
    expect(frozenHold.getError()).toBeInstanceOf(AccountFrozenError);

    account.unfreeze();
    const overRelease = account.releaseHold(Money.create(500n, usd).getValue());
    expect(overRelease.isFailure).toBe(true);
    expect(overRelease.getError()).toBeInstanceOf(InvalidHoldAmountError);
  });

  it('should handle full capture and partial capture transitions while emitting domain events', () => {
    const hold = Hold.create(
      {
        accountId: 'acc-src-1',
        destinationAccountId: 'acc-dst-1',
        amount: Money.create(10000n, usd).getValue(),
        idempotencyKey: 'hold-key-1',
        emitPlacedEvent: true,
      },
      'hold-1'
    ).getValue();

    expect(hold.status).toBe('ACTIVE');
    expect(hold.activeHeldAmount.amount).toBe(10000n);
    expect(hold.domainEvents.map((e) => e.eventName)).toEqual(['HoldPlaced']);

    // Partial capture of $65.00 out of $100.00 hold -> automatically releases $35.00 excess
    const capRes = hold.capture(
      Money.create(6500n, usd).getValue(),
      'acc-dst-1',
      'tx-cap-1'
    );
    expect(capRes.isSuccess).toBe(true);
    const outcome = capRes.getValue();
    expect(outcome.capturedAmount.amount).toBe(6500n);
    expect(outcome.releasedHoldAmount.amount).toBe(10000n);
    expect(outcome.excessReleasedAmount.amount).toBe(3500n);
    expect(hold.status).toBe('CAPTURED');
    expect(hold.activeHeldAmount.amount).toBe(0n);
    expect(hold.captureTransactionId).toBe('tx-cap-1');
    expect(hold.domainEvents.map((e) => e.eventName)).toEqual(['HoldPlaced', 'HoldCaptured']);

    // Further capture or void on finalized hold must fail
    const secondCap = hold.capture(undefined, 'acc-dst-1', 'tx-cap-2');
    expect(secondCap.isFailure).toBe(true);
    expect(secondCap.getError()).toBeInstanceOf(HoldAlreadyFinalizedError);

    const voidAfterCapture = hold.void();
    expect(voidAfterCapture.isFailure).toBe(true);
    expect(voidAfterCapture.getError()).toBeInstanceOf(HoldAlreadyFinalizedError);
  });

  it('should void an active hold and forbid subsequent capture', () => {
    const hold = Hold.create(
      {
        accountId: 'acc-src-1',
        amount: Money.create(2500n, usd).getValue(),
        idempotencyKey: 'hold-void-1',
      },
      'hold-2'
    ).getValue();

    const voidRes = hold.void();
    expect(voidRes.isSuccess).toBe(true);
    expect(voidRes.getValue().amount).toBe(2500n);
    expect(hold.status).toBe('VOIDED');
    expect(hold.activeHeldAmount.amount).toBe(0n);

    const capAfterVoid = hold.capture(undefined, 'acc-dst-1', 'tx-cap-x');
    expect(capAfterVoid.isFailure).toBe(true);
    expect(capAfterVoid.getError()).toBeInstanceOf(HoldAlreadyFinalizedError);
  });

  it('should reject capturing an expired hold and invalid hold creation parameters', () => {
    const expiredHold = Hold.create(
      {
        accountId: 'acc-src-1',
        destinationAccountId: 'acc-dst-1',
        amount: Money.create(1000n, usd).getValue(),
        idempotencyKey: 'hold-exp-1',
        expiresAt: new Date(Date.now() - 60_000),
      },
      'hold-exp'
    ).getValue();

    const capRes = expiredHold.capture(undefined, 'acc-dst-1', 'tx-cap-exp');
    expect(capRes.isFailure).toBe(true);
    expect(capRes.getError()).toBeInstanceOf(HoldExpiredError);

    const zeroHold = Hold.create(
      {
        accountId: 'acc-src-1',
        amount: Money.zero(usd),
        idempotencyKey: 'hold-zero',
      },
      'hold-z'
    );
    expect(zeroHold.isFailure).toBe(true);
    expect(zeroHold.getError()).toBeInstanceOf(InvalidHoldAmountError);

    const selfDestHold = Hold.create(
      {
        accountId: 'acc-src-1',
        destinationAccountId: 'acc-src-1',
        amount: Money.create(100n, usd).getValue(),
        idempotencyKey: 'hold-self',
      },
      'hold-s'
    );
    expect(selfDestHold.isFailure).toBe(true);
    expect(selfDestHold.getError()).toBeInstanceOf(ValidationDomainError);
  });
});
