import { Result } from '../../common/domain/result.js';
import { IUnitOfWork } from './ports/unit-of-work.port.js';
import { IEventPublisher } from './ports/event-publisher.port.js';
import { RelayBatchOutput, RelayFailureDetail } from './dtos/outbox.dto.js';

export class OutboxRelayService {
  constructor(
    private readonly unitOfWork: IUnitOfWork,
    private readonly publisher: IEventPublisher,
    private readonly maxRetries: number = 5
  ) {}

  public async relayPendingBatch(batchSize: number = 25): Promise<Result<RelayBatchOutput, Error>> {
    const safeBatchSize = Math.max(1, Math.min(200, Math.floor(batchSize)));
    const safeMaxRetries = Math.max(1, Math.floor(this.maxRetries));

    try {
      const result = await this.unitOfWork.execute(async ({ outboxRepo }) => {
        if (!outboxRepo) {
          throw new Error('Outbox repository is not configured in UnitOfWork.');
        }

        const claimed = await outboxRepo.claimPendingBatch(safeBatchSize);
        const publishedEventIds: string[] = [];
        const failures: RelayFailureDetail[] = [];
        let retriedCount = 0;
        let failedCount = 0;

        for (const evt of claimed) {
          try {
            await this.publisher.publish(evt);
            await outboxRepo.markPublished(evt.id, new Date());
            publishedEventIds.push(evt.id);
          } catch (err) {
            const errorMsg = (err as Error).message || 'Unknown publish failure';
            const outcome = await outboxRepo.markRetryOrFailed(evt.id, errorMsg, safeMaxRetries);
            if (outcome.status === 'FAILED') {
              failedCount += 1;
            } else {
              retriedCount += 1;
            }
            failures.push({
              eventId: evt.id,
              eventType: evt.eventType,
              retryCount: outcome.retryCount,
              status: outcome.status,
              error: errorMsg,
            });
          }
        }

        return {
          claimedCount: claimed.length,
          publishedCount: publishedEventIds.length,
          retriedCount,
          failedCount,
          publishedEventIds,
          failures,
        };
      });

      return Result.ok(result);
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
