import { Transaction } from '../../domain/entities/transaction.entity.js';
import { CanonicalTransactionAuditPayload } from '../../domain/services/audit-hash.service.js';

export interface AuditChainLink {
  sequenceNo: number;
  transactionId: string;
  prevHash: string;
  entryHash: string;
  canonicalPayload: CanonicalTransactionAuditPayload;
  createdAt: Date;
}

export interface AuditChainVerificationRecord {
  link: AuditChainLink;
  liveTransaction: Transaction | null;
}

export interface AuditHeadState {
  latestSequence: number;
  latestHash: string;
}

export interface IAuditRepository {
  appendTransaction(transaction: Transaction): Promise<AuditChainLink>;
  getChainForVerification(): Promise<AuditChainVerificationRecord[]>;
  getLatestHead(): Promise<AuditHeadState>;
}
