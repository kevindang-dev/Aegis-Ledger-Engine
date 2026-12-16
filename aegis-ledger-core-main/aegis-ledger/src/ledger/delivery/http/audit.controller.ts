import { FastifyReply, FastifyRequest } from 'fastify';
import { VerifyAuditChainUseCase } from '../../usecases/verify-audit-chain.usecase.js';
import { LedgerPresenter } from '../presenters/ledger.presenter.js';
import { mapDomainErrorToStatusCode } from './error-mapper.js';

interface VerifyAuditQuery {
  includeLinks?: string;
  limit?: string;
}

export class AuditController {
  constructor(private readonly verifyAuditChainUseCase: VerifyAuditChainUseCase) {}

  public verifyChain = async (
    request: FastifyRequest<{ Querystring: VerifyAuditQuery }>,
    reply: FastifyReply
  ): Promise<void> => {
    const includeLinks = request.query.includeLinks === 'true' || request.query.includeLinks === '1';
    const parsedLimit = request.query.limit ? Number(request.query.limit) : undefined;

    const result = await this.verifyAuditChainUseCase.execute({
      includeLinks,
      linkPreviewLimit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });

    if (result.isFailure) {
      const err = result.getError();
      reply
        .status(mapDomainErrorToStatusCode(err))
        .send(LedgerPresenter.toError('AUDIT_VERIFY_FAILED', err.message));
      return;
    }

    reply.status(200).send(LedgerPresenter.toSuccess(result.getValue()));
  };
}
