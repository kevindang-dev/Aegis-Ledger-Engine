import { FastifyRequest, FastifyReply } from 'fastify';
import { PlaceHoldUseCase } from '../../usecases/place-hold.usecase.js';
import { CaptureHoldUseCase } from '../../usecases/capture-hold.usecase.js';
import { VoidHoldUseCase } from '../../usecases/void-hold.usecase.js';
import { ListHoldsUseCase } from '../../usecases/list-holds.usecase.js';
import { HoldStatus } from '../../domain/entities/hold.entity.js';
import { LedgerPresenter } from '../presenters/ledger.presenter.js';
import { mapDomainErrorToStatusCode } from './error-mapper.js';

interface PlaceHoldBody {
  accountId: string;
  destinationAccountId?: string;
  amount: string;
  currency: string;
  description?: string;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

interface CaptureHoldBody {
  destinationAccountId?: string;
  amount?: string;
  description?: string;
}

interface VoidHoldBody {
  reason?: string;
}

export class HoldController {
  constructor(
    private readonly placeHoldUseCase: PlaceHoldUseCase,
    private readonly captureHoldUseCase: CaptureHoldUseCase,
    private readonly voidHoldUseCase: VoidHoldUseCase,
    private readonly listHoldsUseCase: ListHoldsUseCase
  ) {}

  public placeHold = async (
    request: FastifyRequest<{
      Body: PlaceHoldBody;
      Headers: { 'idempotency-key'?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const idempotencyKey = request.headers['idempotency-key'];
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      reply.status(400).send(
        LedgerPresenter.toError(
          'MISSING_IDEMPOTENCY_KEY',
          'Header "Idempotency-Key" is required for placing holds.'
        )
      );
      return;
    }

    const result = await this.placeHoldUseCase.execute({
      idempotencyKey,
      accountId: request.body.accountId,
      destinationAccountId: request.body.destinationAccountId,
      amount: request.body.amount,
      currency: request.body.currency,
      description: request.body.description,
      expiresAt: request.body.expiresAt,
      metadata: request.body.metadata,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = mapDomainErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError((err as { code?: string }).code ?? 'HOLD_CREATION_FAILED', err.message)
      );
      return;
    }

    reply.status(201).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public captureHold = async (
    request: FastifyRequest<{
      Params: { id: string };
      Body?: CaptureHoldBody;
      Headers: { 'idempotency-key'?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const idempotencyKey =
      typeof request.headers['idempotency-key'] === 'string'
        ? request.headers['idempotency-key']
        : undefined;

    const result = await this.captureHoldUseCase.execute({
      holdId: request.params.id,
      idempotencyKey,
      destinationAccountId: request.body?.destinationAccountId,
      amount: request.body?.amount,
      description: request.body?.description,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = mapDomainErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError((err as { code?: string }).code ?? 'HOLD_CAPTURE_FAILED', err.message)
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public voidHold = async (
    request: FastifyRequest<{
      Params: { id: string };
      Body?: VoidHoldBody;
      Headers: { 'idempotency-key'?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const idempotencyKey =
      typeof request.headers['idempotency-key'] === 'string'
        ? request.headers['idempotency-key']
        : undefined;

    const result = await this.voidHoldUseCase.execute({
      holdId: request.params.id,
      idempotencyKey,
      reason: request.body?.reason,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = mapDomainErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError((err as { code?: string }).code ?? 'HOLD_VOID_FAILED', err.message)
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public listHolds = async (
    request: FastifyRequest<{
      Querystring: { accountId?: string; status?: HoldStatus; limit?: string };
    }>,
    reply: FastifyReply
  ): Promise<void> => {
    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;
    const result = await this.listHoldsUseCase.execute({
      accountId: request.query.accountId,
      status: request.query.status,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    if (result.isFailure) {
      const err = result.getError();
      const status = mapDomainErrorToStatusCode(err);
      reply.status(status).send(
        LedgerPresenter.toError((err as { code?: string }).code ?? 'HOLD_LIST_FAILED', err.message)
      );
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };
}
