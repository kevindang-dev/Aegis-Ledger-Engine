import { Result } from '../../common/domain/result.js';
import {
  GENESIS_AUDIT_HASH,
  buildCanonicalTransactionAuditPayload,
  computeAuditEntryHash,
  stableCanonicalJson,
} from '../domain/services/audit-hash.service.js';
import { IAuditRepository } from './ports/audit-repository.port.js';

export interface AuditChainLinkPreview {
  sequenceNo: number;
  transactionId: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
  description: string;
  valid: boolean;
}

export interface VerifyAuditChainOutput {
  valid: boolean;
  checkedCount: number;
  latestSequence: number;
  latestHash: string;
  firstCorruptedSequence: number | null;
  reason: string | null;
  links?: AuditChainLinkPreview[] | undefined;
}

export interface VerifyAuditChainInput {
  includeLinks?: boolean | undefined;
  linkPreviewLimit?: number | undefined;
}

export class VerifyAuditChainUseCase {
  constructor(private readonly auditRepository: IAuditRepository) {}

  public async execute(input: VerifyAuditChainInput = {}): Promise<Result<VerifyAuditChainOutput, Error>> {
    try {
      const records = await this.auditRepository.getChainForVerification();

      if (records.length === 0) {
        const emptyResult: VerifyAuditChainOutput = {
          valid: true,
          checkedCount: 0,
          latestSequence: 0,
          latestHash: GENESIS_AUDIT_HASH,
          firstCorruptedSequence: null,
          reason: null,
          links: input.includeLinks ? [] : undefined,
        };
        return Result.ok(emptyResult);
      }

      let expectedSequence = 1;
      let expectedPrevHash = GENESIS_AUDIT_HASH;
      let firstCorruptedSequence: number | null = null;
      let failureReason: string | null = null;
      let latestSequence = 0;
      let latestHash = GENESIS_AUDIT_HASH;

      const previews: AuditChainLinkPreview[] = [];

      for (const record of records) {
        const { link, liveTransaction } = record;
        let linkValid = true;
        let currentReason: string | null = null;

        if (link.sequenceNo !== expectedSequence) {
          linkValid = false;
          currentReason = `Sequence gap detected: expected sequence_no ${expectedSequence}, found ${link.sequenceNo}.`;
        } else if (link.prevHash !== expectedPrevHash) {
          linkValid = false;
          currentReason = `Broken hash link at sequence_no ${link.sequenceNo}: expected prev_hash ${expectedPrevHash}, found ${link.prevHash}.`;
        } else if (!liveTransaction) {
          linkValid = false;
          currentReason = `Missing underlying ledger transaction ${link.transactionId} at sequence_no ${link.sequenceNo}.`;
        } else {
          const livePayload = buildCanonicalTransactionAuditPayload(liveTransaction);
          const storedPayloadJson = stableCanonicalJson(link.canonicalPayload);
          const livePayloadJson = stableCanonicalJson(livePayload);

          if (storedPayloadJson !== livePayloadJson) {
            linkValid = false;
            currentReason = `Ledger transaction payload tampered at sequence_no ${link.sequenceNo} (tx ${link.transactionId}): live ledger rows diverge from recorded audit canonical payload.`;
          } else {
            const recomputedHash = computeAuditEntryHash(link.prevHash, livePayload);
            if (recomputedHash !== link.entryHash) {
              linkValid = false;
              currentReason = `SHA-256 digest mismatch at sequence_no ${link.sequenceNo}: expected ${recomputedHash}, stored ${link.entryHash}.`;
            }
          }
        }

        if (!linkValid && firstCorruptedSequence === null) {
          firstCorruptedSequence = linkValid ? null : Math.min(link.sequenceNo, expectedSequence);
          failureReason = currentReason;
        }

        if (input.includeLinks) {
          previews.push({
            sequenceNo: link.sequenceNo,
            transactionId: link.transactionId,
            prevHash: link.prevHash,
            entryHash: link.entryHash,
            createdAt: link.createdAt.toISOString(),
            description: liveTransaction?.description ?? link.canonicalPayload.description ?? 'Unknown',
            valid: linkValid,
          });
        }

        expectedSequence = link.sequenceNo + 1;
        expectedPrevHash = link.entryHash;
        latestSequence = link.sequenceNo;
        latestHash = link.entryHash;
      }

      const limit = Math.max(1, Math.min(200, Math.floor(input.linkPreviewLimit ?? 50)));
      const slicedPreviews = input.includeLinks ? previews.slice(-limit) : undefined;

      return Result.ok({
        valid: firstCorruptedSequence === null,
        checkedCount: records.length,
        latestSequence,
        latestHash,
        firstCorruptedSequence,
        reason: failureReason,
        links: slicedPreviews,
      });
    } catch (err) {
      return Result.fail(err as Error);
    }
  }
}
