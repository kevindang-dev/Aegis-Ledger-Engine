-- =============================================================================
-- Migration: 005_add_snapshots_and_reconciliation.sql
-- Purpose:   Balance Snapshots & Automated 3-Invariant Accounting Reconciliation
-- =============================================================================

CREATE TABLE IF NOT EXISTS balance_snapshots (
  id                    UUID PRIMARY KEY,
  snapshot_batch_id     UUID NOT NULL,
  account_id            UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  currency              VARCHAR(10) NOT NULL,
  posted_balance        BIGINT NOT NULL,
  held_balance          BIGINT NOT NULL CHECK (held_balance >= 0),
  as_of_transaction_seq BIGINT NOT NULL DEFAULT 0 CHECK (as_of_transaction_seq >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_balance_snapshots_batch
  ON balance_snapshots (snapshot_batch_id, account_id);

CREATE INDEX IF NOT EXISTS idx_balance_snapshots_account
  ON balance_snapshots (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reconciliation_runs (
  id                    UUID PRIMARY KEY,
  status                VARCHAR(32) NOT NULL CHECK (status IN ('BALANCED', 'DISCREPANCY_DETECTED')),
  checked_accounts      INTEGER NOT NULL DEFAULT 0 CHECK (checked_accounts >= 0),
  checked_currencies    INTEGER NOT NULL DEFAULT 0 CHECK (checked_currencies >= 0),
  as_of_transaction_seq BIGINT NOT NULL DEFAULT 0 CHECK (as_of_transaction_seq >= 0),
  currency_totals       JSONB NOT NULL,
  discrepancies         JSONB NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_runs_created_at
  ON reconciliation_runs (created_at DESC);
