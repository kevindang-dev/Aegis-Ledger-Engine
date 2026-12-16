import { Hold, HoldStatus } from '../../domain/entities/hold.entity.js';

export interface ListHoldsFilter {
  accountId?: string | undefined;
  status?: HoldStatus | undefined;
  limit?: number | undefined;
}

export interface IHoldRepository {
  saveHold(hold: Hold): Promise<void>;
  findHoldById(id: string, lock?: boolean): Promise<Hold | null>;
  findHoldByIdempotencyKey(key: string): Promise<Hold | null>;
  listHolds(filter?: ListHoldsFilter): Promise<Hold[]>;
}
