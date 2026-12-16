import { Result } from '../../common/domain/result.js';
import { IHoldRepository } from './ports/hold-repository.port.js';
import { ListHoldsInput, ListHoldsOutput, formatHoldOutput } from './dtos/hold.dto.js';

export class ListHoldsUseCase {
  constructor(private readonly holdRepository: IHoldRepository) {}

  public async execute(input: ListHoldsInput = {}): Promise<Result<ListHoldsOutput, Error>> {
    try {
      const requestedLimit = input.limit ?? 50;
      const clampedLimit = Math.max(1, Math.min(200, Math.floor(requestedLimit)));

      const holds = await this.holdRepository.listHolds({
        accountId: input.accountId?.trim() || undefined,
        status: input.status,
        limit: clampedLimit,
      });

      const formatted = holds.map(formatHoldOutput);
      return Result.ok({
        holds: formatted,
        count: formatted.length,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
