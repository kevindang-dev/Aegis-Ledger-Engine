import { Result } from '../../common/domain/result.js';
import { ILedgerRepository } from './ports/ledger-repository.port.js';
import { AccountSummaryOutput, ListAccountsOutput } from './dtos/list-accounts.dto.js';
import { formatAccountSummary } from './shared/account-output.mapper.js';

export class ListAccountsUseCase {
  constructor(private readonly ledgerRepository: ILedgerRepository) {}

  public async execute(): Promise<Result<ListAccountsOutput, Error>> {
    try {
      const [accounts, totals] = await Promise.all([
        this.ledgerRepository.listAccounts(),
        this.ledgerRepository.getLedgerTotals(),
      ]);

      const formattedAccounts: AccountSummaryOutput[] = accounts.map(formatAccountSummary);

      const byCurrency = totals.byCurrency.map((item) => ({
        currency: item.currency,
        totalDebits: item.totalDebits.toString(),
        totalCredits: item.totalCredits.toString(),
        isBalanced: item.totalDebits === item.totalCredits,
      }));

      const isBalanced =
        totals.totalDebits === totals.totalCredits &&
        byCurrency.every((item) => item.isBalanced);

      return Result.ok({
        accounts: formattedAccounts,
        totalDebits: totals.totalDebits.toString(),
        totalCredits: totals.totalCredits.toString(),
        isBalanced,
        byCurrency,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
