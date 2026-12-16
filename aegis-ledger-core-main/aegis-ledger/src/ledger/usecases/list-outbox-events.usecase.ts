import { Result } from '../../common/domain/result.js';
import { IOutboxRepository } from './ports/outbox-repository.port.js';
import {
  ListOutboxEventsInput,
  ListOutboxEventsOutput,
  formatOutboxEventOutput,
} from './dtos/outbox.dto.js';

export class ListOutboxEventsUseCase {
  constructor(private readonly outboxRepository: IOutboxRepository) {}

  public async execute(input: ListOutboxEventsInput = {}): Promise<Result<ListOutboxEventsOutput, Error>> {
    try {
      const clampedLimit = Math.max(1, Math.min(200, Math.floor(input.limit ?? 50)));
      const events = await this.outboxRepository.listEvents({
        status: input.status,
        eventType: input.eventType?.trim() || undefined,
        limit: clampedLimit,
      });

      const formatted = events.map(formatOutboxEventOutput);
      return Result.ok({
        events: formatted,
        count: formatted.length,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
