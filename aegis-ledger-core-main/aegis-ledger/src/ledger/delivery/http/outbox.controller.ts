import { FastifyReply, FastifyRequest } from 'fastify';
import { OutboxEventStatus } from '../../usecases/ports/outbox-repository.port.js';
import { ListOutboxEventsUseCase } from '../../usecases/list-outbox-events.usecase.js';
import { OutboxRelayService } from '../../usecases/outbox-relay.service.js';
import { LedgerPresenter } from '../presenters/ledger.presenter.js';
import { mapDomainErrorToStatusCode } from './error-mapper.js';

interface ListOutboxQuery {
  status?: OutboxEventStatus;
  eventType?: string;
  limit?: string;
}

interface RelayBody {
  batchSize?: number;
}

export class OutboxController {
  constructor(
    private readonly listOutboxEventsUseCase: ListOutboxEventsUseCase,
    private readonly outboxRelayService: OutboxRelayService
  ) {}

  public listEvents = async (
    request: FastifyRequest<{ Querystring: ListOutboxQuery }>,
    reply: FastifyReply
  ): Promise<void> => {
    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;
    const result = await this.listOutboxEventsUseCase.execute({
      status: request.query.status,
      eventType: request.query.eventType,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('LIST_OUTBOX_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public relayBatch = async (
    request: FastifyRequest<{ Body?: RelayBody }>,
    reply: FastifyReply
  ): Promise<void> => {
    const batchSize = request.body?.batchSize ?? 25;
    const result = await this.outboxRelayService.relayPendingBatch(batchSize);

    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('OUTBOX_RELAY_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };
}
