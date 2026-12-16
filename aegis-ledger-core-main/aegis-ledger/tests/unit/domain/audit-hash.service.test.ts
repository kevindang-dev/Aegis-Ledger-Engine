import { describe, it, expect } from 'vitest';
import { Currency } from '../../../src/ledger/domain/value-objects/currency.vo.js';
import { Money } from '../../../src/ledger/domain/value-objects/money.vo.js';
import { Entry } from '../../../src/ledger/domain/entities/entry.entity.js';
import { Transaction } from '../../../src/ledger/domain/entities/transaction.entity.js';
import {
  GENESIS_AUDIT_HASH,
  buildCanonicalTransactionAuditPayload,
  computeAuditEntryHash,
  stableCanonicalJson,
} from '../../../src/ledger/domain/services/audit-hash.service.js';

describe('Phase 3 Deterministic Audit Hash Chain Service', () => {
  const usd = Currency.USD();

  it('should produce identical SHA-256 hashes regardless of JSON key order or input entry order', () => {
    const fixedDate = new Date('2026-01-15T12:00:00.000Z');
    const e0 = Entry.create(
      {
        transactionId: 'tx-det-1',
        accountId: 'acc-a',
        direction: 'DEBIT',
        amount: Money.create(5000n, usd).getValue(),
        sequence: 0,
        description: 'Debit leg',
        createdAt: fixedDate,
      },
      'entry-0'
    ).getValue();
    const e1 = Entry.create(
      {
        transactionId: 'tx-det-1',
        accountId: 'acc-b',
        direction: 'CREDIT',
        amount: Money.create(5000n, usd).getValue(),
        sequence: 1,
        description: 'Credit leg',
        createdAt: fixedDate,
      },
      'entry-1'
    ).getValue();

    const txNormalOrder = Transaction.create(
      {
        idempotencyKey: 'idem-det-1',
        description: 'Settlement',
        type: 'STANDARD',
        entries: [e0, e1],
        status: 'POSTED',
        postedAt: fixedDate,
        createdAt: fixedDate,
      },
      'tx-det-1'
    ).getValue();

    const txReversedOrder = Transaction.create(
      {
        idempotencyKey: 'idem-det-1',
        description: 'Settlement',
        type: 'STANDARD',
        entries: [e1, e0],
        status: 'POSTED',
        postedAt: fixedDate,
        createdAt: fixedDate,
      },
      'tx-det-1'
    ).getValue();

    const p1 = buildCanonicalTransactionAuditPayload(txNormalOrder);
    const p2 = buildCanonicalTransactionAuditPayload(txReversedOrder);

    expect(stableCanonicalJson({ b: 2, a: { d: 4, c: 3 } })).toBe('{"a":{"c":3,"d":4},"b":2}');
    expect(computeAuditEntryHash(GENESIS_AUDIT_HASH, p1)).toBe(
      computeAuditEntryHash(GENESIS_AUDIT_HASH, p2)
    );
  });

  it('should detect 1-minor-unit or 1-character tampering cleanly', () => {
    const fixedDate = new Date('2026-01-15T12:00:00.000Z');
    const tx = Transaction.create(
      {
        idempotencyKey: 'idem-sens-1',
        description: 'Wire transfer',
        type: 'STANDARD',
        entries: [
          Entry.create(
            {
              transactionId: 'tx-sens-1',
              accountId: 'acc-1',
              direction: 'DEBIT',
              amount: Money.create(10000n, usd).getValue(),
              sequence: 0,
            },
            'e1'
          ).getValue(),
          Entry.create(
            {
              transactionId: 'tx-sens-1',
              accountId: 'acc-2',
              direction: 'CREDIT',
              amount: Money.create(10000n, usd).getValue(),
              sequence: 1,
            },
            'e2'
          ).getValue(),
        ],
        status: 'POSTED',
        postedAt: fixedDate,
      },
      'tx-sens-1'
    ).getValue();

    const payload = buildCanonicalTransactionAuditPayload(tx);
    const baseline = computeAuditEntryHash(GENESIS_AUDIT_HASH, payload);
    expect(baseline).toMatch(/^[0-9a-f]{64}$/);

    const mutatedAmountPayload = {
      ...payload,
      entries: [
        { ...payload.entries[0]!, amountMinorUnits: '10001' },
        payload.entries[1]!,
      ],
    };
    expect(computeAuditEntryHash(GENESIS_AUDIT_HASH, mutatedAmountPayload)).not.toBe(baseline);

    const mutatedDescPayload = { ...payload, description: 'Wire transfeR' };
    expect(computeAuditEntryHash(GENESIS_AUDIT_HASH, mutatedDescPayload)).not.toBe(baseline);
  });
});
