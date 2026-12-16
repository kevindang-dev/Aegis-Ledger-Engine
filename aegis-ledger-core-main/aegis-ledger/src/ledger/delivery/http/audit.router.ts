import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { AuditController } from './audit.controller.js';

export function createAuditRouter(controller: AuditController): FastifyPluginAsync {
  return async (fastify: FastifyInstance): Promise<void> => {
    fastify.get(
      '/audit/verify',
      {
        schema: {
          querystring: {
            type: 'object',
            properties: {
              includeLinks: { type: 'string', enum: ['true', 'false', '1', '0'] },
              limit: { type: 'string', pattern: '^[0-9]+$' },
            },
          },
        },
      },
      controller.verifyChain
    );
  };
}
