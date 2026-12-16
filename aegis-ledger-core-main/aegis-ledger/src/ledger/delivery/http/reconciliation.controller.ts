import { FastifyReply, FastifyRequest } from 'fastify';
import { CreateSnapshotsUseCase, ListSnapshotsUseCase } from '../../usecases/create-snapshots.usecase.js';
import { ListReconciliationRunsUseCase, ReconcileLedgerUseCase } from '../../usecases/reconcile-ledger.usecase.js';
import { LedgerPresenter } from '../presenters/ledger.presenter.js';
import { mapDomainErrorToStatusCode } from './error-mapper.js';

export class ReconciliationController {
  constructor(
    private readonly createSnapshotsUseCase: CreateSnapshotsUseCase,
    private readonly listSnapshotsUseCase: ListSnapshotsUseCase,
    private readonly reconcileLedgerUseCase: ReconcileLedgerUseCase,
    private readonly listReconciliationRunsUseCase: ListReconciliationRunsUseCase
  ) {}

  public createSnapshots = async (_request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await this.createSnapshotsUseCase.execute();
    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('CREATE_SNAPSHOTS_FAILED', err.message));
      return;
    }

    reply.status(201).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public listSnapshots = async (
    request: FastifyRequest<{ Querystring: { limit?: string } }>,
    reply: FastifyReply
  ): Promise<void> => {
    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;
    const result = await this.listSnapshotsUseCase.execute(
      Number.isFinite(parsedLimit) ? parsedLimit : undefined
    );

    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('LIST_SNAPSHOTS_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public runReconciliation = async (_request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await this.reconcileLedgerUseCase.execute();
    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('RECONCILIATION_RUN_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };

  public listReconciliationRuns = async (
    request: FastifyRequest<{ Querystring: { limit?: string } }>,
    reply: FastifyReply
  ): Promise<void> => {
    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;
    const result = await this.listReconciliationRunsUseCase.execute(
      Number.isFinite(parsedLimit) ? parsedLimit : undefined
    );

    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('LIST_RECONCILIATION_RUNS_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };
}
