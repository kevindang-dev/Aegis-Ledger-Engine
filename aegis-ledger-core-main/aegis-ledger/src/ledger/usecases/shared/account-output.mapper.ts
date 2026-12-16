import { Account } from '../../domain/entities/account.entity.js';
import { AccountSummaryOutput } from '../dtos/list-accounts.dto.js';

export function formatAccountSummary(account: Account): AccountSummaryOutput {
  return {
    accountId: account.id,
    code: account.code,
    name: account.name,
    type: account.type,
    currency: account.currency.code,
    balanceMinorUnits: account.postedBalance.amount.toString(),
    balanceFormatted: account.postedBalance.toDecimalString(),
    postedBalanceMinorUnits: account.postedBalance.amount.toString(),
    postedBalanceFormatted: account.postedBalance.toDecimalString(),
    heldBalanceMinorUnits: account.heldBalance.amount.toString(),
    heldBalanceFormatted: account.heldBalance.toDecimalString(),
    availableBalanceMinorUnits: account.availableBalance.amount.toString(),
    availableBalanceFormatted: account.availableBalance.toDecimalString(),
    status: account.status,
    allowNegativeBalance: account.allowNegativeBalance,
    version: account.version,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}
