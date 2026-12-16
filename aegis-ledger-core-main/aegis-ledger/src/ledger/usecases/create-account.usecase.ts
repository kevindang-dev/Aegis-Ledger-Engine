import { randomUUID } from 'crypto';
import { Result } from '../../common/domain/result.js';
import { ILedgerRepository } from './ports/ledger-repository.port.js';
import { CreateAccountInput, CreateAccountOutput } from './dtos/create-account.dto.js';
import { Currency } from '../domain/value-objects/currency.vo.js';
import { Money } from '../domain/value-objects/money.vo.js';
import { Account } from '../domain/entities/account.entity.js';
import { DuplicateAccountCodeError } from '../domain/exceptions/ledger.exceptions.js';
import { formatAccountSummary } from './shared/account-output.mapper.js';

export class CreateAccountUseCase {
  constructor(private readonly ledgerRepository: ILedgerRepository) {}

  public async execute(input: CreateAccountInput): Promise<Result<CreateAccountOutput, Error>> {
    try {
      const normalizedCode = input.code.trim().toUpperCase();
      const existing = await this.ledgerRepository.findAccountByCode(normalizedCode);
      if (existing) {
        return Result.fail(new DuplicateAccountCodeError(normalizedCode));
      }

      const currencyRes = Currency.create(input.currency);
      if (currencyRes.isFailure) {
        return Result.fail(currencyRes.getError());
      }
      const currency = currencyRes.getValue();

      const initialBalanceRes = Money.create(input.initialBalance ?? '0', currency);
      if (initialBalanceRes.isFailure) {
        return Result.fail(initialBalanceRes.getError());
      }

      const accountRes = Account.create(
        {
          code: normalizedCode,
          name: input.name,
          type: input.type,
          currency,
          initialBalance: initialBalanceRes.getValue(),
          allowNegativeBalance: input.allowNegativeBalance ?? false,
        },
        randomUUID()
      );

      if (accountRes.isFailure) {
        return Result.fail(accountRes.getError());
      }

      const account = accountRes.getValue();
      await this.ledgerRepository.saveAccount(account);

      const summary = formatAccountSummary(account);
      return Result.ok({
        ...summary,
        type: account.type,
      });
    } catch (err) {
      const pgErr = err as { code?: string };
      if (pgErr.code === '23505') {
        return Result.fail(new DuplicateAccountCodeError(input.code.trim().toUpperCase()));
      }
      return Result.fail(err as Error);
    }
  }
}
