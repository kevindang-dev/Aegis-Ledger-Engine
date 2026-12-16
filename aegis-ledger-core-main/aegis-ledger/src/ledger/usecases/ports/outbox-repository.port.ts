export type OutboxEventStatus = 'PENDING' | 'PUBLISHED' | 'FAILED';

export type OutboxAggregateType = 'Transaction' | 'Hold';

export type OutboxEventType =
  | 'TransactionPosted'
  | 'TransactionReversed'
  | 'HoldPlaced'
  | 'HoldCaptured'
  | 'HoldVoided';

export interface OutboxEventRecord {
  id: string;
  aggregateType: OutboxAggregateType;
  aggregateId: string;
  eventType: OutboxEventType | string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  retryCount: number;
  lastError?: string | undefined;
  createdAt: Date;
  publishedAt?: Date | undefined;
}

export interface EnqueueOutboxEventInput {
  id: string;
  aggregateType: OutboxAggregateType;
  aggregateId: string;
  eventType: OutboxEventType | string;
  payload: Record<string, unknown>;
  createdAt?: Date | undefined;
}

export interface ListOutboxEventsFilter {
  status?: OutboxEventStatus | undefined;
  eventType?: string | undefined;
  limit?: number | undefined;
}

export interface IOutboxRepository {
  enqueue(event: EnqueueOutboxEventInput): Promise<void>;
  claimPendingBatch(limit: number): Promise<OutboxEventRecord[]>;
  markPublished(id: string, publishedAt?: Date): Promise<void>;
  markRetryOrFailed(
    id: string,
    errorMessage: string,
    maxRetries: number
  ): Promise<{ status: OutboxEventStatus; retryCount: number }>;
  listEvents(filter?: ListOutboxEventsFilter): Promise<OutboxEventRecord[]>;
}
