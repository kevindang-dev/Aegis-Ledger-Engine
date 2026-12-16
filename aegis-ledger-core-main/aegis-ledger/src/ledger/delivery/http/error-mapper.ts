import {
  AccountFrozenError,
  AccountNotFoundError,
  CannotReverseReversalError,
  CurrencyMismatchError,
  DuplicateAccountCodeError,
  DuplicateHoldError,
  DuplicateTransactionError,
  HoldAlreadyFinalizedError,
  HoldExpiredError,
  HoldNotFoundError,
  IdempotencyConflictError,
  InsufficientFundsError,
  InvalidEntryError,
  InvalidHoldAmountError,
  TransactionAlreadyPostedError,
  TransactionAlreadyReversedError,
  TransactionNotFoundError,
  UnbalancedTransactionError,
  ValidationDomainError,
  ConcurrentIdempotencyRequestError,
} from '../../domain/exceptions/ledger.exceptions.js';

export function mapDomainErrorToStatusCode(err: Error): number {
  if (err instanceof ValidationDomainError) return 400;
  if (err instanceof UnbalancedTransactionError) return 422;
  if (err instanceof InsufficientFundsError) return 422;
  if (err instanceof InvalidEntryError) return 422;
  if (err instanceof InvalidHoldAmountError) return 422;
  if (err instanceof CurrencyMismatchError) return 422;
  if (err instanceof CannotReverseReversalError) return 422;
  if (err instanceof AccountFrozenError) return 403;
  if (err instanceof AccountNotFoundError) return 404;
  if (err instanceof TransactionNotFoundError) return 404;
  if (err instanceof HoldNotFoundError) return 404;
  if (err instanceof DuplicateTransactionError) return 409;
  if (err instanceof DuplicateHoldError) return 409;
  if (err instanceof IdempotencyConflictError) return 409;
  if (err instanceof ConcurrentIdempotencyRequestError) return 409;
  if (err instanceof TransactionAlreadyPostedError) return 409;
  if (err instanceof TransactionAlreadyReversedError) return 409;
  if (err instanceof HoldAlreadyFinalizedError) return 409;
  if (err instanceof HoldExpiredError) return 409;
  if (err instanceof DuplicateAccountCodeError) return 409;
  if (err.message.includes('Concurrent request')) return 409;

  const pgCode = (err as { code?: string }).code;
  if (pgCode === '55P03' || pgCode === '40P01') return 409;
  if (pgCode === '22P02') return 400;

  return 500;
}
