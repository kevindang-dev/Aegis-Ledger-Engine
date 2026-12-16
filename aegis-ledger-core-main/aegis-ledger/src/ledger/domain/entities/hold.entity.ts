import { AggregateRoot, IDomainEvent } from '../../../common/domain/aggregate-root.js';
import { Result } from '../../../common/domain/result.js';
import { Money } from '../value-objects/money.vo.js';
import {
  CurrencyMismatchError,
  HoldAlreadyFinalizedError,
  HoldExpiredError,
  InvalidHoldAmountError,
  ValidationDomainError,
} from '../exceptions/ledger.exceptions.js';

export type HoldStatus = 'ACTIVE' | 'CAPTURED' | 'VOIDED' | 'EXPIRED';

export interface HoldProps {
  accountId: string;
  destinationAccountId?: string | undefined;
  amount: Money;
  capturedAmount: Money;
  captureTransactionId?: string | undefined;
  status: HoldStatus;
  idempotencyKey: string;
  description?: string | undefined;
  expiresAt?: Date | undefined;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export class HoldPlacedEvent implements IDomainEvent {
  public readonly eventName = 'HoldPlaced';
  public readonly dateTimeOccurred: Date;

  constructor(
    public readonly aggregateId: string,
    public readonly accountId: string,
    public readonly amount: string,
    public readonly currency: string
  ) {
    this.dateTimeOccurred = new Date();
  }
}

export class HoldCapturedEvent implements IDomainEvent {
  public readonly eventName = 'HoldCaptured';
  public readonly dateTimeOccurred: Date;

  constructor(
    public readonly aggregateId: string,
    public readonly accountId: string,
    public readonly destinationAccountId: string,
    public readonly capturedAmount: string,
    public readonly releasedAmount: string,
    public readonly captureTransactionId: string,
    public readonly currency: string
  ) {
    this.dateTimeOccurred = new Date();
  }
}

export class HoldVoidedEvent implements IDomainEvent {
  public readonly eventName = 'HoldVoided';
  public readonly dateTimeOccurred: Date;

  constructor(
    public readonly aggregateId: string,
    public readonly accountId: string,
    public readonly releasedAmount: string,
    public readonly currency: string
  ) {
    this.dateTimeOccurred = new Date();
  }
}

export interface CaptureOutcome {
  capturedAmount: Money;
  releasedHoldAmount: Money;
  excessReleasedAmount: Money;
}

export class Hold extends AggregateRoot<HoldProps> {
  private constructor(props: HoldProps, id: string) {
    super(props, id);
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get destinationAccountId(): string | undefined {
    return this.props.destinationAccountId;
  }

  get amount(): Money {
    return this.props.amount;
  }

  get capturedAmount(): Money {
    return this.props.capturedAmount;
  }

  get captureTransactionId(): string | undefined {
    return this.props.captureTransactionId;
  }

  get status(): HoldStatus {
    return this.props.status;
  }

  get idempotencyKey(): string {
    return this.props.idempotencyKey;
  }

  get description(): string | undefined {
    return this.props.description;
  }

  get expiresAt(): Date | undefined {
    return this.props.expiresAt;
  }

  get metadata(): Record<string, unknown> {
    return { ...this.props.metadata };
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  /**
   * Amount currently held on the source account by this hold.
   */
  get activeHeldAmount(): Money {
    if (this.props.status !== 'ACTIVE') {
      return Money.zero(this.props.amount.currency);
    }
    return Money.create(
      this.props.amount.amount - this.props.capturedAmount.amount,
      this.props.amount.currency
    ).getValue();
  }

  public isExpired(now: Date = new Date()): boolean {
    return this.props.expiresAt !== undefined && this.props.expiresAt.getTime() <= now.getTime();
  }

  public static create(
    props: {
      accountId: string;
      destinationAccountId?: string | undefined;
      amount: Money;
      capturedAmount?: Money | undefined;
      captureTransactionId?: string | undefined;
      status?: HoldStatus | undefined;
      idempotencyKey: string;
      description?: string | undefined;
      expiresAt?: Date | undefined;
      metadata?: Record<string, unknown> | undefined;
      createdAt?: Date | undefined;
      updatedAt?: Date | undefined;
      emitPlacedEvent?: boolean | undefined;
    },
    id: string
  ): Result<Hold, Error> {
    if (!props.accountId || props.accountId.trim().length === 0) {
      return Result.fail(new ValidationDomainError('Hold accountId is required.'));
    }
    if (!props.idempotencyKey || props.idempotencyKey.trim().length === 0) {
      return Result.fail(new ValidationDomainError('Idempotency key is required for holds.'));
    }
    if (!props.amount.isPositive()) {
      return Result.fail(new InvalidHoldAmountError('Hold amount must be strictly positive (> 0).'));
    }
    if (
      props.destinationAccountId !== undefined &&
      props.destinationAccountId.trim() === props.accountId.trim()
    ) {
      return Result.fail(
        new ValidationDomainError('Hold destinationAccountId must be different from source accountId.')
      );
    }

    const capturedAmount = props.capturedAmount ?? Money.zero(props.amount.currency);
    if (!capturedAmount.currency.equals(props.amount.currency)) {
      return Result.fail(
        new CurrencyMismatchError(props.amount.currency.code, capturedAmount.currency.code)
      );
    }
    if (capturedAmount.isNegative() || capturedAmount.greaterThan(props.amount)) {
      return Result.fail(
        new InvalidHoldAmountError('Captured amount must be between 0 and the original hold amount.')
      );
    }

    const status: HoldStatus = props.status ?? 'ACTIVE';
    const validStatuses: HoldStatus[] = ['ACTIVE', 'CAPTURED', 'VOIDED', 'EXPIRED'];
    if (!validStatuses.includes(status)) {
      return Result.fail(new ValidationDomainError(`Invalid hold status: ${status}`));
    }

    const now = new Date();
    const hold = new Hold(
      {
        accountId: props.accountId.trim(),
        destinationAccountId: props.destinationAccountId?.trim() || undefined,
        amount: props.amount,
        capturedAmount,
        captureTransactionId: props.captureTransactionId,
        status,
        idempotencyKey: props.idempotencyKey.trim(),
        description: props.description?.trim() || undefined,
        expiresAt: props.expiresAt,
        metadata: props.metadata ? { ...props.metadata } : {},
        createdAt: props.createdAt ?? now,
        updatedAt: props.updatedAt ?? now,
      },
      id
    );

    if (props.emitPlacedEvent) {
      hold.addDomainEvent(
        new HoldPlacedEvent(
          hold.id,
          hold.accountId,
          hold.amount.amount.toString(),
          hold.amount.currency.code
        )
      );
    }

    return Result.ok(hold);
  }

  public capture(
    requestedCaptureAmount: Money | undefined,
    destinationAccountId: string,
    captureTransactionId: string,
    now: Date = new Date()
  ): Result<CaptureOutcome, Error> {
    if (this.props.status !== 'ACTIVE') {
      return Result.fail(new HoldAlreadyFinalizedError(this.id, this.props.status));
    }

    if (this.isExpired(now)) {
      return Result.fail(new HoldExpiredError(this.id));
    }

    if (!destinationAccountId || destinationAccountId.trim().length === 0) {
      return Result.fail(
        new ValidationDomainError('destinationAccountId is required to capture a hold into a ledger transaction.')
      );
    }
    if (destinationAccountId.trim() === this.props.accountId) {
      return Result.fail(
        new ValidationDomainError('destinationAccountId must be different from source accountId.')
      );
    }

    const captureAmount = requestedCaptureAmount ?? this.props.amount;
    if (!captureAmount.currency.equals(this.props.amount.currency)) {
      return Result.fail(
        new CurrencyMismatchError(this.props.amount.currency.code, captureAmount.currency.code)
      );
    }

    if (!captureAmount.isPositive() || captureAmount.greaterThan(this.props.amount)) {
      return Result.fail(
        new InvalidHoldAmountError(
          `Capture amount (${captureAmount.amount}) must be > 0 and <= held amount (${this.props.amount.amount}).`
        )
      );
    }

    const excessAmount = Money.create(
      this.props.amount.amount - captureAmount.amount,
      this.props.amount.currency
    ).getValue();

    const releasedHoldAmount = this.props.amount;

    this.props.destinationAccountId = destinationAccountId.trim();
    this.props.capturedAmount = captureAmount;
    this.props.captureTransactionId = captureTransactionId;
    this.props.status = 'CAPTURED';
    this.props.updatedAt = now;

    this.addDomainEvent(
      new HoldCapturedEvent(
        this.id,
        this.props.accountId,
        this.props.destinationAccountId,
        captureAmount.amount.toString(),
        releasedHoldAmount.amount.toString(),
        captureTransactionId,
        this.props.amount.currency.code
      )
    );

    return Result.ok({
      capturedAmount: captureAmount,
      releasedHoldAmount,
      excessReleasedAmount: excessAmount,
    });
  }

  public void(now: Date = new Date()): Result<Money, Error> {
    if (this.props.status !== 'ACTIVE') {
      return Result.fail(new HoldAlreadyFinalizedError(this.id, this.props.status));
    }

    const releasedAmount = this.activeHeldAmount;
    this.props.status = 'VOIDED';
    this.props.updatedAt = now;

    this.addDomainEvent(
      new HoldVoidedEvent(
        this.id,
        this.props.accountId,
        releasedAmount.amount.toString(),
        this.props.amount.currency.code
      )
    );

    return Result.ok(releasedAmount);
  }
}
