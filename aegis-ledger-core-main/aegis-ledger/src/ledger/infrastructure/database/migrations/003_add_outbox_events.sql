-- =============================================================================
-- Migration: 003_add_outbox_events.sql
-- Purpose:   Transactional Outbox Pattern for reliable At-Least-Once event delivery
-- =============================================================================

CREATE TABLE IF NOT EXISTS outbox_events (
  id             UUID PRIMARY KEY,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id   UUID NOT NULL,
  event_type     VARCHAR(64) NOT NULL,
  payload        JSONB NOT NULL,
  status         VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
  retry_count    INTEGER NOT NULL DEFAULT 0
                   CHECK (retry_count >= 0),
  last_error     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at   TIMESTAMPTZ
);

-- Partial index optimized for concurrent relay polling (SELECT ... FOR UPDATE SKIP LOCKED)
CREATE INDEX IF NOT EXISTS idx_outbox_events_pending
  ON outbox_events (created_at ASC)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_outbox_events_status_type
  ON outbox_events (status, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outbox_events_aggregate
  ON outbox_events (aggregate_type, aggregate_id);
