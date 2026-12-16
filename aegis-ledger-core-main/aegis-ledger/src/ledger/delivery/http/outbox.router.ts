import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { OutboxController } from './outbox.controller.js';

export function createOutboxRouter(controller: OutboxController): FastifyPluginAsync {
  return async (fastify: FastifyInstance): Promise<void> => {
    fastify.get(
      '/outbox/events',
      {
        schema: {
          querystring: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['PENDING', 'PUBLISHED', 'FAILED'] },
              eventType: { type: 'string', minLength: 1 },
              limit: { type: 'string', pattern: '^[0-9]+$' },
            },
          },
        },
      },
      controller.listEvents
    );

    fastify.post(
      '/outbox/relay',
      {
        schema: {
          body: {
            type: 'object',
            nullable: true,
            properties: {
              batchSize: { type: 'integer', minimum: 1, maximum: 200 },
            },
          },
        },
      },
      controller.relayBatch
    );
  };
}
