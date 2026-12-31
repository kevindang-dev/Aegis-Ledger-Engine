# Aegis Ledger Engine

[![AegisLedger CI Pipeline](https://github.com/kevindang-dev/Aegis-Ledger-Engine/actions/workflows/ci.yml/badge.svg)](https://github.com/kevindang-dev/Aegis-Ledger-Engine/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6.svg?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg?logo=node.js&logoColor=white)

A double-entry bookkeeping and financial ledger REST API built with **TypeScript**, **Node.js 20**, **Fastify**, **PostgreSQL 16**, and **Docker**. Developed as a personal software engineering project to practice transactional correctness, Clean/Hexagonal Architecture, Domain-Driven Design (DDD), and automated testing across unit, integration, and concurrency layers.

> Source code lives in [`aegis-ledger-core-main/aegis-ledger/`](./aegis-ledger-core-main/aegis-ledger/). See the inner documentation at [`aegis-ledger-core-main/aegis-ledger/README.md`](./aegis-ledger-core-main/aegis-ledger/README.md) for API payload examples.

---

## Architecture Overview

Dependencies point strictly inward toward pure domain logic:

```text
  HTTP / REST (Fastify Controllers & Routers)
                    |
                    v
  Use Cases (Application Services & Ports)
    - IUnitOfWork, ILedgerRepository, IIdempotencyStore
    - IHoldRepository, IOutboxRepository, IAuditRepository
    - IReconciliationRepository
                    |
                    v
  Domain Layer (Pure TypeScript, zero framework imports)
    - Account, Entry, Transaction, Hold
    - Money (BigInt minor units), Currency
    - AuditHashService (SHA-256 hash chain)
                    ^
                    |
  Infrastructure (Adapters)
    - Raw PostgreSQL (`pg`) + SQL Migrations (001..005)
    - Append-only PLpgSQL triggers & advisory locks
    - Outbox relay & event publishers
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Language & Runtime | TypeScript 5.6, Node.js 20 (`>=20.0.0`) |
| HTTP API & Validation | Fastify 4, `@fastify/cors`, `@fastify/sensible`, Zod |
| Database | PostgreSQL 16 (`pg`), raw SQL migrations (`001`–`005`), PLpgSQL triggers |
| Containerization | Multi-stage `Dockerfile`, `docker-compose.yml` |
| Testing | Vitest 2 (`tests/unit`, `tests/integration`, `tests/concurrency`) |
| CI | GitHub Actions (`.github/workflows/ci.yml`) |

---

## Key Mechanics Implemented

- **Double-entry invariant:** Every posted transaction contains at least two entries with balanced debits and credits per currency (`sum(debits) == sum(credits)`).
- **Exact integer arithmetic:** `Money` value object stores minor units using native `bigint` instead of floating-point numbers.
- **Append-only ledger defense:** PostgreSQL triggers block direct `UPDATE` and `DELETE` on `entries`; corrections use mirror reversal transactions.
- **Concurrency & deadlock avoidance:** Pessimistic row locks (`SELECT ... FOR UPDATE`) acquired in canonical sorted account ID order (`ORDER BY id ASC`) inside an atomic Unit of Work.
- **Idempotency:** Mutating endpoints accept an `Idempotency-Key` header backed by `postgres-idempotency.repository.ts`.
- **Two-phase holds:** Place, full/partial capture, and void flows (`002_add_holds.sql`).
- **Transactional outbox:** Outbox table (`003_add_outbox_events.sql`) indexed for `FOR UPDATE SKIP LOCKED` relay processing.
- **Audit hash chain & reconciliation:** SHA-256 sequential hash chain (`004_add_audit_hash_chain.sql`) serialized at commit tail via `pg_advisory_xact_lock`, plus balance snapshots and 3-invariant reconciliation (`005_add_snapshots_and_reconciliation.sql`).

---

## Quick Start

```bash
cd aegis-ledger-core-main/aegis-ledger
cp .env.example .env

# Option A: Full stack with Docker Compose
docker compose up --build

# Option B: PostgreSQL in Docker + local Node.js dev server
docker compose up -d postgres
npm ci
npm run migrate
npm run dev
```

Useful local endpoints once running:
- Health check (`SELECT 1`): `http://localhost:3000/health`
- Visual test workbench: `http://localhost:3000/workbench`
- REST API base: `http://localhost:3000/v1/...` (also mounted under `/api/v1/...`)

---

## Verification Commands

```bash
cd aegis-ledger-core-main/aegis-ledger
npm run typecheck          # TypeScript static check (no DB required)
npm run build              # Compile to dist/ (no DB required)
npm run test:unit          # Domain & use-case unit tests (no DB required)

# Requires PostgreSQL running & migrated:
npm run migrate
npm run test:integration
npm run test:concurrency
```

---

## Known Limitations & Scope

- Single-node reference architecture intended for learning, portfolio review, and local experimentation — not audited or load-tested for regulated live banking workloads.
- Audit hash chain writes serialize on a single global `ledger_audit_head` lock at the end of `UnitOfWork`; multi-tenant partitioning would be needed for high write contention.
- Integration and concurrency tests require a running PostgreSQL 16 instance (configured automatically in `.github/workflows/ci.yml`).
- Project code currently resides under `aegis-ledger-core-main/aegis-ledger/` to keep existing Docker and import paths untouched.

---

## Author

**Kevin Dang (Đặng Bùi Kevin)** — Software Engineering Undergraduate, Gia Dinh University (Expected Sep 2027)
- GitHub: [github.com/kevindang-dev](https://github.com/kevindang-dev)
- LinkedIn: [linkedin.com/in/kevindang05](https://www.linkedin.com/in/kevindang05)
- License: Apache-2.0
