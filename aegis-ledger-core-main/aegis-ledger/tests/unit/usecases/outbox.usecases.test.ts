import { describe, it, expect, beforeEach } from 'vitest';
import {
  EnqueueOutboxEventInput,
  IOutboxRepository,
  ListOutboxEventsFilter,
  OutboxEventRecord,
  OutboxEventStatus,
} from '../../../src/ledger/usecases/ports/outbox-repository.port.js';
import { IEventPublisher } from '../../../src/ledger/usecases/ports/event-publisher.port.js';
import { ILedgerRepository } from '../../../src/ledger/usecases/ports/ledger-repository.port.js';
import { IIdempotencyStore } from '../../../src/ledger/usecases/ports/idempotency-store.port.js';
import { IUnitOfWork, UnitOfWorkRepositories } from '../../../src/ledger/usecases/ports/unit-of-work.port.js';
import { OutboxRelayService } from '../../../src/ledger/usecases/outbox-relay.service.js';
import { ListOutboxEventsUseCase } from '../../../src/ledger/usecases/list-outbox-events.usecase.js';
import { InMemoryEventPublisher } from '../../../src/ledger/infrastructure/messaging/event-publishers.js';

class InMemoryOutboxStore implements IOutboxRepository {
  public events = new Map<string, OutboxEventRecord>();
  private lockedIds = new Set<string>();

  async enqueue(event: EnqueueOutboxEventInput): Promise<void> {
    this.events.set(event.id, {
      id: event.id,
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      eventType: event.eventType,
      payload: { ...event.payload },
      status: 'PENDING',
      retryCount: 0,
      createdAt: event.createdAt ?? new Date(),
    });
  }

  async claimPendingBatch(limit: number): Promise<OutboxEventRecord[]> {
    const claimed: OutboxEventRecord[] = [];
    const sorted = Array.from(this.events.values()).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    );
    for (const evt of sorted) {
      if (evt.status === 'PENDING' && !this.lockedIds.has(evt.id)) {
        this.lockedIds.add(evt.id);
        claimed.push({ ...evt, payload: { ...evt.payload } });
        if (claimed.length >= limit) break;
      }
    }
    return claimed;
  }

  releaseClaimLocks(): void {
    this.lockedIds.clear();
  }

  async markPublished(id: string, publishedAt: Date = new Date()): Promise<void> {
    const evt = this.events.get(id);
    if (!evt) return;
    evt.status = 'PUBLISHED';
    evt.publishedAt = publishedAt;
    evt.lastError = undefined;
  }

  async markRetryOrFailed(
    id: string,
    errorMessage: string,
    maxRetries: number
  ): Promise<{ status: OutboxEventStatus; retryCount: number }> {
    const evt = this.events.get(id)!;
    evt.retryCount += 1;
    evt.lastError = errorMessage;
    evt.status = evt.retryCount >= maxRetries ? 'FAILED' : 'PENDING';
    return { status: evt.status, retryCount: evt.retryCount };
  }

  async listEvents(filter: ListOutboxEventsFilter = {}): Promise<OutboxEventRecord[]> {
    return Array.from(this.events.values())
      .filter((e) => (!filter.status || e.status === filter.status) && (!filter.eventType || e.eventType === filter.eventType))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, filter.limit ?? 50);
  }
}

class SimpleOutboxUow implements IUnitOfWork {
  constructor(private readonly outboxRepo: InMemoryOutboxStore) {}

  async execute<T>(work: (repositories: UnitOfWorkRepositories) => Promise<T>): Promise<T> {
    try {
      return await work({
        ledgerRepo: {} as ILedgerRepository,
        idempotencyStore: {} as IIdempotencyStore,
        outboxRepo: this.outboxRepo,
      });
    } finally {
      this.outboxRepo.releaseClaimLocks();
    }
  }
}

describe('Phase 2 Outbox Relay Service & Query UseCases', () => {
  let outboxStore: InMemoryOutboxStore;
  let uow: SimpleOutboxUow;

  beforeEach(async () => {
    outboxStore = new InMemoryOutboxStore();
    uow = new SimpleOutboxUow(outboxStore);
  });

  it('should relay pending batch in order, mark events PUBLISHED, and filter via ListOutboxEventsUseCase', async () => {
    await outboxStore.enqueue({
      id: 'evt-1',
      aggregateType: 'Transaction',
      aggregateId: 'tx-1',
      eventType: 'TransactionPosted',
      payload: { txId: 'tx-1' },
      createdAt: new Date(1000),
    });
    await outboxStore.enqueue({
      id: 'evt-2',
      aggregateType: 'Hold',
      aggregateId: 'hold-1',
      eventType: 'HoldPlaced',
      payload: { holdId: 'hold-1' },
      createdAt: new Date(2000),
    });

    const publisher = new InMemoryEventPublisher();
    const relayService = new OutboxRelayService(uow, publisher, 3);
    const listUseCase = new ListOutboxEventsUseCase(outboxStore);

    const pendingBefore = (await listUseCase.execute({ status: 'PENDING' })).getValue();
    expect(pendingBefore.count).toBe(2);

    const relayRes = await relayService.relayPendingBatch(10);
    expect(relayRes.isSuccess).toBe(true);
    const summary = relayRes.getValue();
    expect(summary.claimedCount).toBe(2);
    expect(summary.publishedCount).toBe(2);
    expect(summary.failedCount).toBe(0);
    expect(publisher.getPublishedEvents().map((e) => e.id)).toEqual(['evt-1', 'evt-2']);

    const publishedList = (await listUseCase.execute({ status: 'PUBLISHED', eventType: 'HoldPlaced' })).getValue();
    expect(publishedList.count).toBe(1);
    expect(publishedList.events[0]!.aggregateId).toBe('hold-1');
    expect(publishedList.events[0]!.publishedAt).toBeDefined();
  });

  it('should increment retry_count on transient publish failure and transition to FAILED at maxRetries', async () => {
    await outboxStore.enqueue({
      id: 'evt-fail-1',
      aggregateType: 'Transaction',
      aggregateId: 'tx-fail',
      eventType: 'TransactionPosted',
      payload: { txId: 'tx-fail' },
    });

    let shouldFail = true;
    const flakyPublisher: IEventPublisher = {
      async publish() {
        if (shouldFail) {
          throw new Error('Broker connection reset');
        }
      },
    };

    const relayService = new OutboxRelayService(uow, flakyPublisher, 2);

    // Attempt 1: retry_count=1, remains PENDING
    const res1 = (await relayService.relayPendingBatch(10)).getValue();
    expect(res1.retriedCount).toBe(1);
    expect(res1.failedCount).toBe(0);
    expect((await outboxStore.listEvents({ status: 'PENDING' })).length).toBe(1);

    // Attempt 2: reaches maxRetries=2 -> transitions to FAILED
    const res2 = (await relayService.relayPendingBatch(10)).getValue();
    expect(res2.retriedCount).toBe(0);
    expect(res2.failedCount).toBe(1);
    expect(res2.failures[0]!.status).toBe('FAILED');
    expect(res2.failures[0]!.error).toContain('Broker connection reset');

    shouldFail = false;
    const res3 = (await relayService.relayPendingBatch(10)).getValue();
    expect(res3.claimedCount).toBe(0); // FAILED events are not re-claimed
  });

  it('should simulate SKIP LOCKED safety when two relay batches run without claiming duplicate events', async () => {
    await outboxStore.enqueue({
      id: 'evt-a',
      aggregateType: 'Hold',
      aggregateId: 'h-a',
      eventType: 'HoldPlaced',
      payload: { idx: 1 },
      createdAt: new Date(1000),
    });
    await outboxStore.enqueue({
      id: 'evt-b',
      aggregateType: 'Hold',
      aggregateId: 'h-b',
      eventType: 'HoldVoided',
      payload: { idx: 2 },
      createdAt: new Date(2000),
    });

    const delivered: string[] = [];
    const slowPublisher: IEventPublisher = {
      async publish(evt) {
        await new Promise((r) => setTimeout(r, 15));
        delivered.push(evt.id);
      },
    };

    const relay1 = new OutboxRelayService(uow, slowPublisher, 3);
    const relay2 = new OutboxRelayService(uow, slowPublisher, 3);

    await Promise.all([relay1.relayPendingBatch(1), relay2.relayPendingBatch(1)]);
    expect(delivered.sort()).toEqual(['evt-a', 'evt-b']);
  });
});
