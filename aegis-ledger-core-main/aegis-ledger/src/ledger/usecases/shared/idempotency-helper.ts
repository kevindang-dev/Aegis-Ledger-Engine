import { createHash } from 'crypto';
import { Result } from '../../../common/domain/result.js';
import { IIdempotencyStore } from '../ports/idempotency-store.port.js';
import {
  ConcurrentIdempotencyRequestError,
  DuplicateHoldError,
  DuplicateTransactionError,
  IdempotencyConflictError,
  ValidationDomainError,
} from '../../domain/exceptions/ledger.exceptions.js';

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const prop = obj[key];
      if (prop !== undefined) {
        sorted[key] = canonicalizeValue(prop);
      }
    }
    return sorted;
  }
  return value;
}

export function computeCanonicalHash(payload: unknown): string {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  return createHash('sha256').update(canonicalJson).digest('hex');
}

export async function acquireOrReplayIdempotency<T>(
  idempotencyStore: IIdempotencyStore,
  key: string,
  requestHash: string,
  duplicateKind: 'transaction' | 'hold' = 'hold'
): Promise<{ status: 'PROCEED' } | { status: 'RETURN'; result: Result<T, Error> }> {
  const acquireResult = await idempotencyStore.acquire(key, requestHash);
  if (acquireResult === 'ACQUIRED') {
    return { status: 'PROCEED' };
  }

  const existing = await idempotencyStore.get(key);
  if (!existing) {
    return { status: 'RETURN', result: Result.fail(new ConcurrentIdempotencyRequestError(key)) };
  }
  if (existing.requestHash !== requestHash) {
    return { status: 'RETURN', result: Result.fail(new IdempotencyConflictError(key)) };
  }
  if (existing.status === 'COMPLETED' && existing.responsePayload !== undefined) {
    return { status: 'RETURN', result: Result.ok(existing.responsePayload as T) };
  }
  if (existing.status === 'PROCESSING') {
    return { status: 'RETURN', result: Result.fail(new ConcurrentIdempotencyRequestError(key)) };
  }

  const dupError =
    duplicateKind === 'transaction'
      ? new DuplicateTransactionError(key)
      : new DuplicateHoldError(key);
  return { status: 'RETURN', result: Result.fail(dupError) };
}

export async function safeFailIdempotency(
  idempotencyStore: IIdempotencyStore,
  key: string,
  reason: string
): Promise<void> {
  try {
    await idempotencyStore.fail(key, reason);
  } catch {
    // Preserve primary domain/execution error if secondary idempotency fail update errors
  }
}

export function mapPgPersistenceError(
  err: Error,
  idempotencyKey: string,
  duplicateKind: 'transaction' | 'hold' = 'hold'
): Error {
  const pgCode = (err as { code?: string }).code;
  if (pgCode === '23505') {
    return duplicateKind === 'transaction'
      ? new DuplicateTransactionError(idempotencyKey)
      : new DuplicateHoldError(idempotencyKey);
  }
  if (pgCode === '22P02') {
    return new ValidationDomainError(`Invalid identifier syntax: ${err.message}`);
  }
  return err;
}
