import { describe, it, expect, beforeEach } from 'vitest';
import { Account } from '../../../src/ledger/domain/entities/account.entity.js';
import { Hold, HoldStatus } from '../../../src/ledger/domain/entities/hold.entity.js';
import { Transaction } from '../../../src/ledger/domain/entities/transaction.entity.js';
import { Currency } from '../../../src/ledger/domain/value-objects/currency.vo.js';
import { Money } from '../../../src/ledger/domain/value-objects/money.vo.js';
import { ILedgerRepository, LedgerTotals } from '../../../src/ledger/usecases/ports/ledger-repository.port.js';
import { IHoldRepository, ListHoldsFilter } from '../../../src/ledger/usecases/ports/hold-repository.port.js';
import { IIdempotencyStore, IdempotencyRecord } from '../../../src/ledger/usecases/ports/idempotency-store.port.js';
import { IUnitOfWork, UnitOfWorkRepositories } from '../../../src/ledger/usecases/ports/unit-of-work.port.js';
import { PlaceHoldUseCase } from '../../../src/ledger/usecases/place-hold.usecase.js';
import { CaptureHoldUseCase } from '../../../src/ledger/usecases/capture-hold.usecase.js';
import { VoidHoldUseCase } from '../../../src/ledger/usecases/void-hold.usecase.js';
import { ListHoldsUseCase } from '../../../src/ledger/usecases/list-holds.usecase.js';
import {
  HoldAlreadyFinalizedError,
  IdempotencyConflictError,
  InsufficientFundsError,
  ValidationDomainError,
} from '../../../src/ledger/domain/exceptions/ledger.exceptions.js';

function cloneAccount(acc: Account): Account {
  return Account.create(
    {
      code: acc.code,
      name: acc.name,
      type: acc.type,
      currency: acc.currency,
      initialBalance: Money.create(acc.postedBalance.amount, acc.currency).getValue(),
      heldBalance: Money.create(acc.heldBalance.amount, acc.currency).getValue(),
      status: acc.status,
      allowNegativeBalance: acc.allowNegativeBalance,
      version: acc.version,
      createdAt: new Date(acc.createdAt),
      updatedAt: new Date(acc.updatedAt),
    },
    acc.id
  ).getValue();
}

function cloneHold(hold: Hold): Hold {
  return Hold.create(
    {
      accountId: hold.accountId,
      destinationAccountId: hold.destinationAccountId,
      amount: hold.amount,
      capturedAmount: hold.capturedAmount,
      captureTransactionId: hold.captureTransactionId,
      status: hold.status,
      idempotencyKey: hold.idempotencyKey,
      description: hold.description,
      expiresAt: hold.expiresAt ? new Date(hold.expiresAt) : undefined,
      metadata: hold.metadata,
      createdAt: new Date(hold.createdAt),
      updatedAt: new Date(hold.updatedAt),
    },
    hold.id
  ).getValue();
}

class InMemoryHoldTestStore implements ILedgerRepository, IHoldRepository, IIdempotencyStore {
  public accounts = new Map<string, Account>();
  public holds = new Map<string, Hold>();
  public transactions = new Map<string, Transaction>();
  public idempotency = new Map<string, IdempotencyRecord>();

  async findAccountById(id: string): Promise<Account | null> {
    const a = this.accounts.get(id);
    return a ? cloneAccount(a) : null;
  }
  async findAccountByCode(code: string): Promise<Account | null> {
    for (const a of this.accounts.values()) {
      if (a.code === code.trim().toUpperCase()) return cloneAccount(a);
    }
    return null;
  }
  async findAccountsByIds(ids: string[]): Promise<Account[]> {
    return [...new Set(ids)]
      .sort()
      .map((id) => this.accounts.get(id))
      .filter((a): a is Account => a !== undefined)
      .map(cloneAccount);
  }
  async listAccounts(): Promise<Account[]> {
    return Array.from(this.accounts.values()).map(cloneAccount);
  }
  async saveAccount(account: Account): Promise<void> {
    this.accounts.set(account.id, cloneAccount(account));
  }
  async updateAccountBalance(account: Account): Promise<void> {
    this.accounts.set(account.id, cloneAccount(account));
  }
  async saveTransaction(transaction: Transaction): Promise<void> {
    this.transactions.set(transaction.id, transaction);
  }
  async findTransactionById(id: string): Promise<Transaction | null> {
    return this.transactions.get(id) ?? null;
  }
  async findTransactionByIdempotencyKey(key: string): Promise<Transaction | null> {
    for (const tx of this.transactions.values()) {
      if (tx.idempotencyKey === key) return tx;
    }
    return null;
  }
  async listTransactions(limit = 50): Promise<Transaction[]> {
    return Array.from(this.transactions.values()).slice(0, limit);
  }
  async getLedgerTotals(): Promise<LedgerTotals> {
    let totalDebits = 0n;
    let totalCredits = 0n;
    for (const tx of this.transactions.values()) {
      for (const e of tx.entries) {
        if (e.direction === 'DEBIT') totalDebits += e.amount.amount;
        else totalCredits += e.amount.amount;
      }
    }
    return {
      totalDebits,
      totalCredits,
      byCurrency: totalDebits || totalCredits ? [{ currency: 'USD', totalDebits, totalCredits }] : [],
    };
  }

  async saveHold(hold: Hold): Promise<void> {
    this.holds.set(hold.id, cloneHold(hold));
  }
  async findHoldById(id: string): Promise<Hold | null> {
    const h = this.holds.get(id);
    return h ? cloneHold(h) : null;
  }
  async findHoldByIdempotencyKey(key: string): Promise<Hold | null> {
    for (const h of this.holds.values()) {
      if (h.idempotencyKey === key) return cloneHold(h);
    }
    return null;
  }
  async listHolds(filter: ListHoldsFilter = {}): Promise<Hold[]> {
    return Array.from(this.holds.values())
      .filter((h) => (!filter.accountId || h.accountId === filter.accountId) && (!filter.status || h.status === filter.status))
      .slice(0, filter.limit ?? 50)
      .map(cloneHold);
  }

  async acquire(key: string, requestHash: string): Promise<'ACQUIRED' | 'DUPLICATE'> {
    if (this.idempotency.has(key)) return 'DUPLICATE';
    this.idempotency.set(key, {
      key,
      requestHash,
      status: 'PROCESSING',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return 'ACQUIRED';
  }
  async get(key: string): Promise<IdempotencyRecord | null> {
    return this.idempotency.get(key) ?? null;
  }
  async complete(key: string, responsePayload: unknown, transactionId?: string): Promise<void> {
    const rec = this.idempotency.get(key);
    if (!rec) return;
    this.idempotency.set(key, {
      ...rec,
      status: 'COMPLETED',
      responsePayload,
      transactionId,
      updatedAt: new Date(),
    });
  }
  async fail(key: string, reason: string): Promise<void> {
    const rec = this.idempotency.get(key);
    if (!rec) return;
    this.idempotency.set(key, {
      ...rec,
      status: 'FAILED',
      responsePayload: { error: reason },
      updatedAt: new Date(),
    });
  }
}

class RollbackSafeUnitOfWork implements IUnitOfWork {
  constructor(private readonly store: InMemoryHoldTestStore) {}

  async execute<T>(work: (repositories: UnitOfWorkRepositories) => Promise<T>): Promise<T> {
    const accBackup = new Map(Array.from(this.store.accounts.entries()).map(([k, v]) => [k, cloneAccount(v)]));
    const holdBackup = new Map(Array.from(this.store.holds.entries()).map(([k, v]) => [k, cloneHold(v)]));
    const txBackup = new Map(this.store.transactions);

    try {
      return await work({
        ledgerRepo: this.store,
        idempotencyStore: this.store,
        holdRepo: this.store,
      });
    } catch (err) {
      this.store.accounts = accBackup;
      this.store.holds = holdBackup;
      this.store.transactions = txBackup;
      throw err;
    }
  }
}

describe('Hold UseCases (Place / Capture / Void / List)', () => {
  const usd = Currency.USD();
  let store: InMemoryHoldTestStore;
  let uow: RollbackSafeUnitOfWork;
  let placeHold: PlaceHoldUseCase;
  let captureHold: CaptureHoldUseCase;
  let voidHold: VoidHoldUseCase;
  let listHolds: ListHoldsUseCase;

  beforeEach(async () => {
    store = new InMemoryHoldTestStore();
    uow = new RollbackSafeUnitOfWork(store);
    placeHold = new PlaceHoldUseCase(uow, store);
    captureHold = new CaptureHoldUseCase(uow, store);
    voidHold = new VoidHoldUseCase(uow, store);
    listHolds = new ListHoldsUseCase(store);

    await store.saveAccount(
      Account.create(
        {
          code: 'ALICE-WALLET',
          name: 'Alice Wallet',
          type: 'LIABILITY',
          currency: usd,
          initialBalance: Money.create(50000n, usd).getValue(), // $500.00
        },
        'acc-alice'
      ).getValue()
    );
    await store.saveAccount(
      Account.create(
        {
          code: 'MERCHANT-REV',
          name: 'Merchant Settlement',
          type: 'LIABILITY',
          currency: usd,
          initialBalance: Money.zero(usd),
        },
        'acc-merchant'
      ).getValue()
    );
  });

  it('should place hold, support idempotent replay & detect conflict on mismatched payload', async () => {
    const res1 = await placeHold.execute({
      idempotencyKey: 'idem-hold-1',
      accountId: 'acc-alice',
      destinationAccountId: 'acc-merchant',
      amount: '15000',
      currency: 'USD',
      description: 'Hotel pre-auth',
    });

    expect(res1.isSuccess).toBe(true);
    const out1 = res1.getValue();
    expect(out1.hold.status).toBe('ACTIVE');
    expect(out1.accountBalances.postedBalanceMinorUnits).toBe('50000');
    expect(out1.accountBalances.heldBalanceMinorUnits).toBe('15000');
    expect(out1.accountBalances.availableBalanceMinorUnits).toBe('35000');

    // Replay same key & payload returns identical output without double holding
    const replay = await placeHold.execute({
      idempotencyKey: 'idem-hold-1',
      accountId: 'acc-alice',
      destinationAccountId: 'acc-merchant',
      amount: '15000',
      currency: 'USD',
      description: 'Hotel pre-auth',
    });
    expect(replay.isSuccess).toBe(true);
    expect(replay.getValue().hold.holdId).toBe(out1.hold.holdId);
    expect((await store.findAccountById('acc-alice'))!.heldBalance.amount).toBe(15000n);

    // Different amount with same idempotency key fails with conflict
    const conflict = await placeHold.execute({
      idempotencyKey: 'idem-hold-1',
      accountId: 'acc-alice',
      destinationAccountId: 'acc-merchant',
      amount: '20000',
      currency: 'USD',
      description: 'Hotel pre-auth',
    });
    expect(conflict.isFailure).toBe(true);
    expect(conflict.getError()).toBeInstanceOf(IdempotencyConflictError);
  });

  it('should reject hold exceeding available balance without altering heldBalance', async () => {
    const res = await placeHold.execute({
      idempotencyKey: 'idem-over-1',
      accountId: 'acc-alice',
      amount: '60000',
      currency: 'USD',
    });

    expect(res.isFailure).toBe(true);
    expect(res.getError()).toBeInstanceOf(InsufficientFundsError);
    const alice = await store.findAccountById('acc-alice');
    expect(alice!.heldBalance.amount).toBe(0n);
  });

  it('should perform partial capture, release excess hold back to availableBalance, and create balanced transaction', async () => {
    const holdRes = await placeHold.execute({
      idempotencyKey: 'idem-partial-1',
      accountId: 'acc-alice',
      amount: '20000',
      currency: 'USD',
      description: 'Car rental pre-auth',
    });
    const holdId = holdRes.getValue().hold.holdId;

    const capRes = await captureHold.execute({
      holdId,
      destinationAccountId: 'acc-merchant',
      amount: '12500',
    });

    expect(capRes.isSuccess).toBe(true);
    const capOut = capRes.getValue();
    expect(capOut.hold.status).toBe('CAPTURED');
    expect(capOut.capturedAmountMinorUnits).toBe('12500');
    expect(capOut.excessReleasedMinorUnits).toBe('7500');
    expect(capOut.sourceAccountBalances.postedBalanceMinorUnits).toBe('37500');
    expect(capOut.sourceAccountBalances.heldBalanceMinorUnits).toBe('0');
    expect(capOut.sourceAccountBalances.availableBalanceMinorUnits).toBe('37500');

    const merchant = await store.findAccountById('acc-merchant');
    expect(merchant!.postedBalance.amount).toBe(12500n);

    const tx = await store.findTransactionById(capOut.transactionId);
    expect(tx).not.toBeNull();
    expect(tx!.status).toBe('POSTED');

    const totals = await store.getLedgerTotals();
    expect(totals.totalDebits).toBe(12500n);
    expect(totals.totalCredits).toBe(12500n);
  });

  it('should fail capture when destinationAccountId is missing everywhere without mutating account', async () => {
    const holdRes = await placeHold.execute({
      idempotencyKey: 'idem-nodest-1',
      accountId: 'acc-alice',
      amount: '5000',
      currency: 'USD',
    });
    const holdId = holdRes.getValue().hold.holdId;

    const capRes = await captureHold.execute({ holdId });
    expect(capRes.isFailure).toBe(true);
    expect(capRes.getError()).toBeInstanceOf(ValidationDomainError);
    expect((await store.findAccountById('acc-alice'))!.heldBalance.amount).toBe(5000n);
  });

  it('should void active hold cleanly, list by status, and reject subsequent capture', async () => {
    const h1 = (await placeHold.execute({
      idempotencyKey: 'idem-v1',
      accountId: 'acc-alice',
      destinationAccountId: 'acc-merchant',
      amount: '10000',
      currency: 'USD',
    })).getValue();

    const h2 = (await placeHold.execute({
      idempotencyKey: 'idem-v2',
      accountId: 'acc-alice',
      destinationAccountId: 'acc-merchant',
      amount: '5000',
      currency: 'USD',
    })).getValue();

    const voidRes = await voidHold.execute({ holdId: h1.hold.holdId, reason: 'Order cancelled' });
    expect(voidRes.isSuccess).toBe(true);
    expect(voidRes.getValue().hold.status).toBe('VOIDED');
    expect(voidRes.getValue().releasedAmountMinorUnits).toBe('10000');
    expect(voidRes.getValue().sourceAccountBalances.heldBalanceMinorUnits).toBe('5000');
    expect(voidRes.getValue().sourceAccountBalances.availableBalanceMinorUnits).toBe('45000');

    const activeList = (await listHolds.execute({ accountId: 'acc-alice', status: 'ACTIVE' as HoldStatus })).getValue();
    expect(activeList.count).toBe(1);
    expect(activeList.holds[0]?.holdId).toBe(h2.hold.holdId);

    const doubleVoid = await voidHold.execute({ holdId: h1.hold.holdId });
    expect(doubleVoid.isFailure).toBe(true);
    expect(doubleVoid.getError()).toBeInstanceOf(HoldAlreadyFinalizedError);
  });
});
