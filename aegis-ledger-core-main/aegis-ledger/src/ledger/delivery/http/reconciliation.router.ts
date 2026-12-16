import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { ReconciliationController } from './reconciliation.controller.js';

export function createReconciliationRouter(controller: ReconciliationController): FastifyPluginAsync {
  return async (fastify: FastifyInstance): Promise<void> => {
    fastify.post('/snapshots', controller.createSnapshots);

    fastify.get(
      '/snapshots',
      {
        schema: {
          querystring: {
            type: 'object',
            properties: {
              limit: { type: 'string', pattern: '^[0-9]+$' },
            },
          },
        },
      },
      controller.listSnapshots
    );

    fastify.post('/reconciliation/run', controller.runReconciliation);

    fastify.get(
      '/reconciliation/runs',
      {
        schema: {
          querystring: {
            type: 'object',
            properties: {
              limit: { type: 'string', pattern: '^[0-9]+$' },
            },
          },
        },
      },
      controller.listReconciliationRuns
    );
  };
}
