import { Hold, HoldStatus } from '../../domain/entities/hold.entity.js';
import { Account } from '../../domain/entities/account.entity.js';

export interface PlaceHoldInput {
  idempotencyKey: string;
  accountId: string;
  destinationAccountId?: string | undefined;
  amount: string;
  currency: string;
  description?: string | undefined;
  expiresAt?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface HoldOutput {
  holdId: string;
  accountId: string;
  destinationAccountId?: string | undefined;
  currency: string;
  amountMinorUnits: string;
  amountFormatted: string;
  capturedAmountMinorUnits: string;
  capturedAmountFormatted: string;
  captureTransactionId?: string | undefined;
  status: HoldStatus;
  idempotencyKey: string;
  description?: string | undefined;
  expiresAt?: string | undefined;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PlaceHoldOutput {
  hold: HoldOutput;
  accountBalances: {
    accountId: string;
    postedBalanceMinorUnits: string;
    heldBalanceMinorUnits: string;
    availableBalanceMinorUnits: string;
  };
}

export interface CaptureHoldInput {
  holdId: string;
  idempotencyKey?: string | undefined;
  destinationAccountId?: string | undefined;
  amount?: string | undefined;
  description?: string | undefined;
}

export interface CaptureHoldOutput {
  hold: HoldOutput;
  transactionId: string;
  capturedAmountMinorUnits: string;
  excessReleasedMinorUnits: string;
  sourceAccountBalances: {
    accountId: string;
    postedBalanceMinorUnits: string;
    heldBalanceMinorUnits: string;
    availableBalanceMinorUnits: string;
  };
}

export interface VoidHoldInput {
  holdId: string;
  idempotencyKey?: string | undefined;
  reason?: string | undefined;
}

export interface VoidHoldOutput {
  hold: HoldOutput;
  releasedAmountMinorUnits: string;
  sourceAccountBalances: {
    accountId: string;
    postedBalanceMinorUnits: string;
    heldBalanceMinorUnits: string;
    availableBalanceMinorUnits: string;
  };
}

export interface ListHoldsInput {
  accountId?: string | undefined;
  status?: HoldStatus | undefined;
  limit?: number | undefined;
}

export interface ListHoldsOutput {
  holds: HoldOutput[];
  count: number;
}

export function formatHoldOutput(hold: Hold): HoldOutput {
  return {
    holdId: hold.id,
    accountId: hold.accountId,
    destinationAccountId: hold.destinationAccountId,
    currency: hold.amount.currency.code,
    amountMinorUnits: hold.amount.amount.toString(),
    amountFormatted: hold.amount.toDecimalString(),
    capturedAmountMinorUnits: hold.capturedAmount.amount.toString(),
    capturedAmountFormatted: hold.capturedAmount.toDecimalString(),
    captureTransactionId: hold.captureTransactionId,
    status: hold.status,
    idempotencyKey: hold.idempotencyKey,
    description: hold.description,
    expiresAt: hold.expiresAt?.toISOString(),
    metadata: hold.metadata,
    createdAt: hold.createdAt.toISOString(),
    updatedAt: hold.updatedAt.toISOString(),
  };
}

export function formatAccountHoldSnapshot(account: Account) {
  return {
    accountId: account.id,
    postedBalanceMinorUnits: account.postedBalance.amount.toString(),
    heldBalanceMinorUnits: account.heldBalance.amount.toString(),
    availableBalanceMinorUnits: account.availableBalance.amount.toString(),
  };
}
