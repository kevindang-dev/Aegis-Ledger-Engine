import { FastifyRequest, FastifyReply } from 'fastify';
import { PostTransactionUseCase } from '../../usecases/post-transaction.usecase.js';
import { ReverseTransactionUseCase } from '../../usecases/reverse-transaction.usecase.js';
import { GetAccountBalanceUseCase } from '../../usecases/get-balance.usecase.js';
import { CreateAccountUseCase } from '../../usecases/create-account.usecase.js';
import { ListAccountsUseCase } from '../../usecases/list-accounts.usecase.js';
import { ListTransactionsUseCase } from '../../usecases/list-transactions.usecase.js';
import { LedgerPresenter } from '../presenters/ledger.presenter.js';
import { AccountType } from '../../domain/entities/account.entity.js';
import { mapDomainErrorToStatusCode } from './error-mapper.js';

interface CreateAccountBody {
  code: string;
  name: string;
  type: AccountType;
  currency: string;
  initialBalance?: string;
  allowNegativeBalance?: boolean;
}

interface PostTransactionBody {
  description: string;
  entries: {
    accountId: string;
    direction: 'DEBIT' | 'CREDIT';
    amount: string;
    currency: string;
    description?: string;
  }[];
}

interface ReverseTransactionBody {
  reason: string;
}

export class TransactionController {
  constructor(
    private readonly postTransactionUseCase: PostTransactionUseCase,
    private readonly reverseTransactionUseCase: ReverseTransactionUseCase,
    private readonly getAccountBalanceUseCase: GetAccountBalanceUseCase,
    private readonly createAccountUseCase?: CreateAccountUseCase,
    private readonly listAccountsUseCase?: ListAccountsUseCase,
    private readonly listTransactionsUseCase?: ListTransactionsUseCase
  ) {}

  public createAccount = async (
    request: FastifyRequest<{ Body: CreateAccountBody }>,
    reply: FastifyReply
  ): Promise<void> => {
    if (!this.createAccountUseCase) {
      reply.status(501).send(LedgerPresenter.toError('NOT_IMPLEMENTED', 'CreateAccountUseCase is not configured.'));
      return;
    }

    const result = await this.createAccountUseCase.execute(request.body);
    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'ACCOUNT_CREATION_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(201).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public listAccounts = async (_request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!this.listAccountsUseCase) {
      reply.status(501).send(LedgerPresenter.toError('NOT_IMPLEMENTED', 'ListAccountsUseCase is not configured.'));
      return;
    }

    const result = await this.listAccountsUseCase.execute();
    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'ACCOUNT_LIST_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public listTransactions = async (
    request: FastifyRequest<{ Querystring: { limit?: string } }>,
    reply: FastifyReply
  ): Promise<void> => {
    if (!this.listTransactionsUseCase) {
      reply.status(501).send(LedgerPresenter.toError('NOT_IMPLEMENTED', 'ListTransactionsUseCase is not configured.'));
      return;
    }

    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;
    const result = await this.listTransactionsUseCase.execute({
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'TRANSACTION_LIST_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public postTransaction = async (
    request: FastifyRequest<{
      Body: PostTransactionBody;
      Headers: { 'idempotency-key'?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const idempotencyKey = request.headers['idempotency-key'];
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      reply.status(400).send(
        LedgerPresenter.toError('MISSING_IDEMPOTENCY_KEY', 'Header "Idempotency-Key" is required for financial transactions.')
      );
      return;
    }

    const { description, entries } = request.body;

    const result = await this.postTransactionUseCase.execute({
      idempotencyKey,
      description,
      entries,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'TRANSACTION_EXECUTION_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(201).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public reverseTransaction = async (
    request: FastifyRequest<{
      Params: { id: string };
      Body: ReverseTransactionBody;
      Headers: { 'idempotency-key'?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const idempotencyKey = request.headers['idempotency-key'];
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      reply.status(400).send(
        LedgerPresenter.toError('MISSING_IDEMPOTENCY_KEY', 'Header "Idempotency-Key" is required for reversal transactions.')
      );
      return;
    }

    const { id: transactionId } = request.params;
    const { reason } = request.body;

    const result = await this.reverseTransactionUseCase.execute({
      transactionId,
      reversalIdempotencyKey: idempotencyKey,
      reason: reason || `Reversal requested for transaction ${transactionId}`,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'REVERSAL_EXECUTION_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public getBalance = async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ): Promise<void> => {
    const { id: accountId } = request.params;

    const result = await this.getAccountBalanceUseCase.execute({ accountId });

    if (result.isFailure) {
      const err = result.getError();
      const status = this.mapErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError(
          (err as { code?: string }).code ?? 'BALANCE_LOOKUP_FAILED',
          err.message
        )
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  private mapErrorToStatusCode(err: Error): number {
    return mapDomainErrorToStatusCode(err);
  }
}
