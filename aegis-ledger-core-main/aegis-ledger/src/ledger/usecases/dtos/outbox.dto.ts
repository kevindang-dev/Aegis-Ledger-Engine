import { OutboxAggregateType, OutboxEventRecord, OutboxEventStatus } from '../ports/outbox-repository.port.js';

export interface OutboxEventOutput {
  id: string;
  aggregateType: OutboxAggregateType;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  retryCount: number;
  lastError?: string | undefined;
  createdAt: string;
  publishedAt?: string | undefined;
}

export interface ListOutboxEventsInput {
  status?: OutboxEventStatus | undefined;
  eventType?: string | undefined;
  limit?: number | undefined;
}

export interface ListOutboxEventsOutput {
  events: OutboxEventOutput[];
  count: number;
}

export interface RelayFailureDetail {
  eventId: string;
  eventType: string;
  retryCount: number;
  status: OutboxEventStatus;
  error: string;
}

export interface RelayBatchOutput {
  claimedCount: number;
  publishedCount: number;
  retriedCount: number;
  failedCount: number;
  publishedEventIds: string[];
  failures: RelayFailureDetail[];
}

export function formatOutboxEventOutput(evt: OutboxEventRecord): OutboxEventOutput {
  return {
    id: evt.id,
    aggregateType: evt.aggregateType,
    aggregateId: evt.aggregateId,
    eventType: evt.eventType,
    payload: evt.payload,
    status: evt.status,
    retryCount: evt.retryCount,
    lastError: evt.lastError,
    createdAt: evt.createdAt.toISOString(),
    publishedAt: evt.publishedAt ? evt.publishedAt.toISOString() : undefined,
  };
}
