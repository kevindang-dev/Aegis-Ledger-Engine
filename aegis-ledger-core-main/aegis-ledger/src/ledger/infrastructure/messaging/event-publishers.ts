import { IEventPublisher } from '../../usecases/ports/event-publisher.port.js';
import { OutboxEventRecord } from '../../usecases/ports/outbox-repository.port.js';

export class InMemoryEventPublisher implements IEventPublisher {
  private readonly published: OutboxEventRecord[] = [];

  public async publish(event: OutboxEventRecord): Promise<void> {
    this.published.push({ ...event, payload: { ...event.payload } });
  }

  public getPublishedEvents(): OutboxEventRecord[] {
    return this.published.map((e) => ({ ...e, payload: { ...e.payload } }));
  }

  public clear(): void {
    this.published.length = 0;
  }
}

export class LoggingEventPublisher implements IEventPublisher {
  constructor(private readonly logFn: (line: string) => void = (line) => console.info(line)) {}

  public async publish(event: OutboxEventRecord): Promise<void> {
    this.logFn(
      JSON.stringify({
        component: 'OutboxRelay',
        eventId: event.id,
        eventType: event.eventType,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        createdAt: event.createdAt.toISOString(),
      })
    );
  }
}

export class CompositeEventPublisher implements IEventPublisher {
  constructor(private readonly publishers: IEventPublisher[]) {}

  public async publish(event: OutboxEventRecord): Promise<void> {
    for (const publisher of this.publishers) {
      await publisher.publish(event);
    }
  }
}
