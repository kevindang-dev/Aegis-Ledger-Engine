import { createHash } from 'crypto';
import { Transaction } from '../entities/transaction.entity.js';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export interface CanonicalEntryAuditPayload {
  entryId: string;
  accountId: string;
  direction: 'DEBIT' | 'CREDIT';
  amountMinorUnits: string;
  currency: string;
  sequence: number;
  description: string | null;
}

export interface CanonicalTransactionAuditPayload {
  transactionId: string;
  idempotencyKey: string;
  type: 'STANDARD' | 'REVERSAL';
  description: string;
  reversesTransactionId: string | null;
  postedAt: string | null;
  entries: CanonicalEntryAuditPayload[];
}

export function stableCanonicalJson(value: unknown): string {
  const canonicalize = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map(canonicalize);
    }
    if (node !== null && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(obj).sort()) {
        const val = obj[key];
        if (val !== undefined) {
          sorted[key] = canonicalize(val);
        }
      }
      return sorted;
    }
    return node;
  };

  return JSON.stringify(canonicalize(value));
}

export function buildCanonicalTransactionAuditPayload(
  transaction: Transaction
): CanonicalTransactionAuditPayload {
  const sortedEntries = [...transaction.entries].sort(
    (a, b) => a.sequence - b.sequence || a.id.localeCompare(b.id)
  );

  return {
    transactionId: transaction.id,
    idempotencyKey: transaction.idempotencyKey,
    type: transaction.type,
    description: transaction.description,
    reversesTransactionId: transaction.reversesTransactionId ?? null,
    postedAt: transaction.postedAt ? transaction.postedAt.toISOString() : null,
    entries: sortedEntries.map((entry) => ({
      entryId: entry.id,
      accountId: entry.accountId,
      direction: entry.direction,
      amountMinorUnits: entry.amount.amount.toString(),
      currency: entry.amount.currency.code,
      sequence: entry.sequence,
      description: entry.description ?? null,
    })),
  };
}

export function computeAuditEntryHash(
  prevHash: string,
  payload: CanonicalTransactionAuditPayload
): string {
  const canonicalPayloadJson = stableCanonicalJson(payload);
  return createHash('sha256').update(`${prevHash}|${canonicalPayloadJson}`, 'utf8').digest('hex');
}
