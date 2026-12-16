import { ILedgerRepository } from './ledger-repository.port.js';
import { IIdempotencyStore } from './idempotency-store.port.js';
import { IHoldRepository } from './hold-repository.port.js';
import { IOutboxRepository } from './outbox-repository.port.js';
import { IAuditRepository } from './audit-repository.port.js';
import { IReconciliationRepository } from './reconciliation-repository.port.js';

export interface UnitOfWorkRepositories {
  ledgerRepo: ILedgerRepository;
  idempotencyStore: IIdempotencyStore;
  holdRepo?: IHoldRepository | undefined;
  outboxRepo?: IOutboxRepository | undefined;
  auditRepo?: IAuditRepository | undefined;
  reconciliationRepo?: IReconciliationRepository | undefined;
}

export interface IUnitOfWork {
  execute<T>(work: (repositories: UnitOfWorkRepositories) => Promise<T>): Promise<T>;
}
