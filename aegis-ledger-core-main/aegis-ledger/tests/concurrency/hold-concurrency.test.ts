import { describe, it, expect } from 'vitest';
import { Account } from '../../src/ledger/domain/entities/account.entity.js';
import { Hold, HoldStatus } from '../../src/ledger/domain/entities/hold.entity.js';
import { Transaction } from '../../src/ledger/domain/entities/transaction.entity.js';
import { Currency } from '../../src/ledger/domain/value-objects/currency.vo.js';
import { Money } from '../../src/ledger/domain/value-objects/money.vo.js';
import { ILedgerRepository, LedgerTotals } from '../../src/ledger/usecases/ports/ledger-repository.port.js';
import { IHoldRepository, ListHoldsFilter } from '../../src/ledger/usecases/ports/hold-repository.port.js';
import { IIdempotencyStore, IdempotencyRecord } from '../../src/ledger/usecases/ports/idempotency-store.port.js';
import { IUnitOfWork, UnitOfWorkRepositories } from '../../src/ledger/usecases/ports/unit-of-work.port.js';
import { PlaceHoldUseCase } from '../../src/ledger/usecases/place-hold.usecase.js';
import { CaptureHoldUseCase } from '../../src/ledger/usecases/capture-hold.usecase.js';
import { VoidHoldUseCase } from '../../src/ledger/usecases/void-hold.usecase.js';
import {
  HoldAlreadyFinalizedError,
  InsufficientFundsError,
} from '../../src/ledger/domain/exceptions/ledger.exceptions.js';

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

class ConcurrentHoldBackingStore implements ILedgerRepository, IHoldRepository, IIdempotencyStore {
  public accounts = new Map<string, Account>();
  public holds = new Map<string, Hold>();
  public transactions = new Map<string, Transaction>();
  public idempotency = new Map<string, IdempotencyRecord>();
  private lockQueue = Promise.resolve();

  async runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.lockQueue;
    let release!: () => void;
    this.lockQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;

    const accSnap = new Map(Array.from(this.accounts.entries()).map(([k, v]) => [k, cloneAccount(v)]));
    const holdSnap = new Map(Array.from(this.holds.entries()).map(([k, v]) => [k, cloneHold(v)]));
    const txSnap = new Map(this.transactions);

    try {
      const result = await fn();
      return result;
    } catch (err) {
      this.accounts = accSnap;
      this.holds = holdSnap;
      this.transactions = txSnap;
      throw err;
    } finally {
      release();
    }
  }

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

class SimulatedMutexUnitOfWork implements IUnitOfWork {
  constructor(private readonly store: ConcurrentHoldBackingStore) {}

  async execute<T>(work: (repositories: UnitOfWorkRepositories) => Promise<T>): Promise<T> {
    return this.store.runSerialized(async () => {
      // Simulate async DB latency before lock acquisition settles
      await Promise.resolve();
      return work({
        ledgerRepo: this.store,
        idempotencyStore: this.store,
        holdRepo: this.store,
      });
    });
  }
}

describe('Phase 1 Hold Concurrency Guarantees', () => {
  const usd = Currency.USD();

  it('Scenario A: should strictly prevent double-holding beyond availableBalance under parallel PlaceHold storm', async () => {
    const store = new ConcurrentHoldBackingStore();
    const uow = new SimulatedMutexUnitOfWork(store);
    const placeHold = new PlaceHoldUseCase(uow, store);

    // Source wallet starts with $100.00 (10,000 cents)
    await store.saveAccount(
      Account.create(
        {
          code: 'WALLET-STORM',
          name: 'Wallet Under Hold Contention',
          type: 'LIABILITY',
          currency: usd,
          initialBalance: Money.create(10000n, usd).getValue(),
        },
        'acc-storm-src'
      ).getValue()
    );
    await store.saveAccount(
      Account.create(
        {
          code: 'MERCHANT-STORM',
          name: 'Merchant Account',
          type: 'LIABILITY',
          currency: usd,
        },
        'acc-storm-dst'
      ).getValue()
    );

    // Fire 10 simultaneous $30.00 hold requests ($300.00 total requested against $100.00 balance)
    const requests = Array.from({ length: 10 }, (_, idx) =>
      placeHold.execute({
        idempotencyKey: `storm-hold-${idx}`,
        accountId: 'acc-storm-src',
        destinationAccountId: 'acc-storm-dst',
        amount: '3000',
        currency: 'USD',
      })
    );

    const results = await Promise.all(requests);
    const succeeded = results.filter((r) => r.isSuccess);
    const failed = results.filter((r) => r.isFailure);

    expect(succeeded).toHaveLength(3); // floor(100 / 30) = 3 holds ($90.00)
    expect(failed).toHaveLength(7);
    for (const f of failed) {
      expect(f.getError()).toBeInstanceOf(InsufficientFundsError);
    }

    const srcAccount = await store.findAccountById('acc-storm-src');
    expect(srcAccount!.postedBalance.amount).toBe(10000n);
    expect(srcAccount!.heldBalance.amount).toBe(9000n);
    expect(srcAccount!.availableBalance.amount).toBe(1000n);
    expect(srcAccount!.availableBalance.amount >= 0n).toBe(true);

    const activeHolds = await store.listHolds({ accountId: 'acc-storm-src', status: 'ACTIVE' as HoldStatus });
    expect(activeHolds).toHaveLength(3);
  });

  it('Scenario B: concurrent CaptureHold vs VoidHold on same holdId must allow strictly 1 winner and return HoldAlreadyFinalizedError to loser', async () => {
    const store = new ConcurrentHoldBackingStore();
    const uow = new SimulatedMutexUnitOfWork(store);
    const placeHold = new PlaceHoldUseCase(uow, store);
    const captureHold = new CaptureHoldUseCase(uow, store);
    const voidHold = new VoidHoldUseCase(uow, store);

    await store.saveAccount(
      Account.create(
        {
          code: 'BUYER-RACE',
          name: 'Buyer Race Account',
          type: 'LIABILITY',
          currency: usd,
          initialBalance: Money.create(20000n, usd).getValue(), // $200.00
        },
        'acc-race-buyer'
      ).getValue()
    );
    await store.saveAccount(
      Account.create(
        {
          code: 'SELLER-RACE',
          name: 'Seller Race Account',
          type: 'LIABILITY',
          currency: usd,
        },
        'acc-race-seller'
      ).getValue()
    );

    const placed = await placeHold.execute({
      idempotencyKey: 'race-place-1',
      accountId: 'acc-race-buyer',
      destinationAccountId: 'acc-race-seller',
      amount: '7500',
      currency: 'USD',
    });
    expect(placed.isSuccess).toBe(true);
    const holdId = placed.getValue().hold.holdId;

    const [capResult, voidResult] = await Promise.all([
      captureHold.execute({ holdId, idempotencyKey: 'race-cap-1' }),
      voidHold.execute({ holdId, idempotencyKey: 'race-void-1', reason: 'Concurrent void' }),
    ]);

    const outcomes = [capResult, voidResult];
    const wins = outcomes.filter((r) => r.isSuccess);
    const losses = outcomes.filter((r) => r.isFailure);

    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    expect(losses[0]!.getError()).toBeInstanceOf(HoldAlreadyFinalizedError);

    const buyer = await store.findAccountById('acc-race-buyer');
    const seller = await store.findAccountById('acc-race-seller');
    const finalHold = await store.findHoldById(holdId);
    expect(buyer!.heldBalance.amount).toBe(0n); // No held balance leak or double-release

    if (capResult.isSuccess) {
      expect(finalHold!.status).toBe('CAPTURED');
      expect(buyer!.postedBalance.amount).toBe(12500n);
      expect(seller!.postedBalance.amount).toBe(7500n);
      const totals = await store.getLedgerTotals();
      expect(totals.totalDebits).toBe(totals.totalCredits);
    } else {
      expect(finalHold!.status).toBe('VOIDED');
      expect(buyer!.postedBalance.amount).toBe(20000n);
      expect(seller!.postedBalance.amount).toBe(0n);
    }
  });
});
