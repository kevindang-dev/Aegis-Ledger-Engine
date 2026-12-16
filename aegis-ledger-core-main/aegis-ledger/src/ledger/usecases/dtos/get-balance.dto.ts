export interface GetAccountBalanceInput {
  accountId: string;
}

export interface GetAccountBalanceOutput {
  accountId: string;
  code: string;
  name: string;
  type: string;
  currency: string;
  balanceMinorUnits: string;
  balanceFormatted: string;
  postedBalanceMinorUnits: string;
  postedBalanceFormatted: string;
  heldBalanceMinorUnits: string;
  heldBalanceFormatted: string;
  availableBalanceMinorUnits: string;
  availableBalanceFormatted: string;
  status: string;
  version: number;
  updatedAt: string;
}
