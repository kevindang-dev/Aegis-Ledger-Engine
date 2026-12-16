-- ============================================================================
-- AegisLedger Migration 002: Two-Phase Commit (Hold / Capture / Void)
-- Tracks held_balance on accounts and introduces the holds lifecycle table.
-- Invariant: available_balance = balance (posted) - held_balance >= 0
--            when allow_negative_balance = FALSE.
-- ============================================================================

ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS held_balance BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounts_held_balance_non_negative'
    ) THEN
        ALTER TABLE accounts
            ADD CONSTRAINT chk_accounts_held_balance_non_negative
            CHECK (held_balance >= 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_accounts_available_balance'
    ) THEN
        ALTER TABLE accounts
            ADD CONSTRAINT chk_accounts_available_balance
            CHECK (allow_negative_balance = TRUE OR (balance - held_balance) >= 0);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS holds (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    destination_account_id UUID REFERENCES accounts(id) ON DELETE RESTRICT,
    currency VARCHAR(5) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    captured_amount BIGINT NOT NULL DEFAULT 0 CHECK (captured_amount >= 0 AND captured_amount <= amount),
    capture_transaction_id UUID REFERENCES transactions(id) ON DELETE RESTRICT,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CAPTURED', 'VOIDED', 'EXPIRED')),
    idempotency_key VARCHAR(255) NOT NULL UNIQUE,
    description TEXT,
    expires_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holds_account_status ON holds(account_id, status);
CREATE INDEX IF NOT EXISTS idx_holds_idempotency ON holds(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_holds_created_at ON holds(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_holds_active_expires
    ON holds(expires_at)
    WHERE status = 'ACTIVE' AND expires_at IS NOT NULL;
