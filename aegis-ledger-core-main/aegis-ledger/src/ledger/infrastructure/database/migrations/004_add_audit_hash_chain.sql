-- =============================================================================
-- Migration: 004_add_audit_hash_chain.sql
-- Purpose:   Tamper-Evident SHA-256 Audit Hash Chain (1-1 with transactions)
-- =============================================================================

CREATE TABLE IF NOT EXISTS ledger_audit_head (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  latest_sequence BIGINT NOT NULL DEFAULT 0 CHECK (latest_sequence >= 0),
  latest_hash     CHAR(64) NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ledger_audit_head (id, latest_sequence, latest_hash)
VALUES (1, 0, REPEAT('0', 64))
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ledger_audit_chain (
  sequence_no       BIGINT PRIMARY KEY CHECK (sequence_no >= 1),
  transaction_id    UUID NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE RESTRICT,
  prev_hash         CHAR(64) NOT NULL,
  entry_hash        CHAR(64) NOT NULL UNIQUE,
  canonical_payload JSONB NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_audit_chain_tx
  ON ledger_audit_chain (transaction_id);
