import { OutboxEventRecord } from './outbox-repository.port.js';

export interface IEventPublisher {
  publish(event: OutboxEventRecord): Promise<void>;
}
