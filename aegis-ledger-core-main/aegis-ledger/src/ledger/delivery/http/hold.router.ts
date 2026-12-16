import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { HoldController } from './hold.controller.js';

export function createHoldRouter(controller: HoldController): FastifyPluginAsync {
  return async (fastify: FastifyInstance): Promise<void> => {
    fastify.post(
      '/holds',
      {
        schema: {
          headers: {
            type: 'object',
            properties: {
              'idempotency-key': { type: 'string', minLength: 1 },
            },
            required: ['idempotency-key'],
          },
          body: {
            type: 'object',
            required: ['accountId', 'amount', 'currency'],
            properties: {
              accountId: { type: 'string', minLength: 1 },
              destinationAccountId: { type: 'string', minLength: 1 },
              amount: { type: 'string', minLength: 1 },
              currency: { type: 'string', minLength: 3, maxLength: 5 },
              description: { type: 'string' },
              expiresAt: { type: 'string', minLength: 1 },
              metadata: { type: 'object', additionalProperties: true },
            },
          },
        },
      },
      controller.placeHold
    );

    fastify.get(
      '/holds',
      {
        schema: {
          querystring: {
            type: 'object',
            properties: {
              accountId: { type: 'string', minLength: 1 },
              status: { type: 'string', enum: ['ACTIVE', 'CAPTURED', 'VOIDED', 'EXPIRED'] },
              limit: { type: 'string', pattern: '^[0-9]+$' },
            },
          },
        },
      },
      controller.listHolds
    );

    fastify.post(
      '/holds/:id/capture',
      {
        schema: {
          params: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', minLength: 1 },
            },
          },
          body: {
            type: 'object',
            nullable: true,
            properties: {
              destinationAccountId: { type: 'string', minLength: 1 },
              amount: { type: 'string', minLength: 1 },
              description: { type: 'string' },
            },
          },
        },
      },
      controller.captureHold
    );

    fastify.post(
      '/holds/:id/void',
      {
        schema: {
          params: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', minLength: 1 },
            },
          },
          body: {
            type: 'object',
            nullable: true,
            properties: {
              reason: { type: 'string' },
            },
          },
        },
      },
      controller.voidHold
    );
  };
}
