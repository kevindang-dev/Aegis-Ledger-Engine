import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import pg from 'pg';
import { PostgresPool } from '../ledger/infrastructure/database/postgres-pool.js';
import { PostgresLedgerRepository } from '../ledger/infrastructure/persistence/postgres-ledger.repository.js';
import { PostgresUnitOfWork } from '../ledger/infrastructure/persistence/postgres-unit-of-work.js';
import { PostgresIdempotencyRepository } from '../ledger/infrastructure/persistence/postgres-idempotency.repository.js';
import { PostgresHoldRepository } from '../ledger/infrastructure/persistence/postgres-hold.repository.js';
import { PostgresOutboxRepository } from '../ledger/infrastructure/persistence/postgres-outbox.repository.js';
import { PostgresAuditRepository } from '../ledger/infrastructure/persistence/postgres-audit.repository.js';
import { PostgresReconciliationRepository } from '../ledger/infrastructure/persistence/postgres-reconciliation.repository.js';
import {
  CompositeEventPublisher,
  InMemoryEventPublisher,
  LoggingEventPublisher,
} from '../ledger/infrastructure/messaging/event-publishers.js';
import { IEventPublisher } from '../ledger/usecases/ports/event-publisher.port.js';
import { PostTransactionUseCase } from '../ledger/usecases/post-transaction.usecase.js';
import { ReverseTransactionUseCase } from '../ledger/usecases/reverse-transaction.usecase.js';
import { GetAccountBalanceUseCase } from '../ledger/usecases/get-balance.usecase.js';
import { CreateAccountUseCase } from '../ledger/usecases/create-account.usecase.js';
import { ListAccountsUseCase } from '../ledger/usecases/list-accounts.usecase.js';
import { ListTransactionsUseCase } from '../ledger/usecases/list-transactions.usecase.js';
import { PlaceHoldUseCase } from '../ledger/usecases/place-hold.usecase.js';
import { CaptureHoldUseCase } from '../ledger/usecases/capture-hold.usecase.js';
import { VoidHoldUseCase } from '../ledger/usecases/void-hold.usecase.js';
import { ListHoldsUseCase } from '../ledger/usecases/list-holds.usecase.js';
import { TransactionController } from '../ledger/delivery/http/transaction.controller.js';
import { createTransactionRouter } from '../ledger/delivery/http/transaction.router.js';
import { HoldController } from '../ledger/delivery/http/hold.controller.js';
import { createHoldRouter } from '../ledger/delivery/http/hold.router.js';
import { ListOutboxEventsUseCase } from '../ledger/usecases/list-outbox-events.usecase.js';
import { OutboxRelayService } from '../ledger/usecases/outbox-relay.service.js';
import { OutboxController } from '../ledger/delivery/http/outbox.controller.js';
import { createOutboxRouter } from '../ledger/delivery/http/outbox.router.js';
import { VerifyAuditChainUseCase } from '../ledger/usecases/verify-audit-chain.usecase.js';
import { AuditController } from '../ledger/delivery/http/audit.controller.js';
import { createAuditRouter } from '../ledger/delivery/http/audit.router.js';
import { CreateSnapshotsUseCase, ListSnapshotsUseCase } from '../ledger/usecases/create-snapshots.usecase.js';
import { ListReconciliationRunsUseCase, ReconcileLedgerUseCase } from '../ledger/usecases/reconcile-ledger.usecase.js';
import { ReconciliationController } from '../ledger/delivery/http/reconciliation.controller.js';
import { createReconciliationRouter } from '../ledger/delivery/http/reconciliation.router.js';
import { EnvConfig } from './config/env.config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppDependencies {
  pool?: pg.Pool;
  eventPublisher?: IEventPublisher;
}

export function buildApp(config: EnvConfig, dependencies: AppDependencies = {}): FastifyInstance {
  const app = fastify({
    logger: {
      level: config.LOG_LEVEL,
    },
  });

  // Register Global Middlewares
  app.register(cors, { origin: true });
  app.register(sensible);

  // Database Connection Pool
  const pool =
    dependencies.pool ??
    PostgresPool.initialize({
      connectionString: config.DATABASE_URL,
      host: config.DB_HOST,
      port: config.DB_PORT,
      user: config.DB_USER,
      password: config.DB_PASSWORD,
      database: config.DB_NAME,
      max: config.DB_POOL_MAX,
      idleTimeoutMillis: config.DB_IDLE_TIMEOUT_MS,
      statementTimeout: config.DB_STATEMENT_TIMEOUT_MS,
    });

  // Health Check Endpoint with Real PostgreSQL Connectivity Probe
  app.get('/health', async (_request, reply) => {
    const start = Date.now();
    try {
      await pool.query('SELECT 1');
      return reply.status(200).send({
        status: 'healthy',
        database: 'connected',
        latencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
        service: 'aegis-ledger',
        version: '1.0.0',
      });
    } catch (err) {
      return reply.status(503).send({
        status: 'unhealthy',
        database: 'disconnected',
        error: (err as Error).message,
        latencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
        service: 'aegis-ledger',
        version: '1.0.0',
      });
    }
  });

  // Interactive Workbench Static Delivery (/ and /workbench)
  const publicDir = path.resolve(__dirname, '../../public');
  const sendStaticFile = async (fileName: string, contentType: string, reply: import('fastify').FastifyReply) => {
    try {
      const content = await fs.readFile(path.join(publicDir, fileName), 'utf8');
      return reply.type(contentType).send(content);
    } catch {
      return reply.status(404).send({ error: `Workbench asset not found: ${fileName}` });
    }
  };

  app.get('/', async (_req, reply) => sendStaticFile('index.html', 'text/html; charset=utf-8', reply));
  app.get('/workbench', async (_req, reply) => sendStaticFile('index.html', 'text/html; charset=utf-8', reply));
  app.get('/workbench/styles.css', async (_req, reply) => sendStaticFile('styles.css', 'text/css; charset=utf-8', reply));
  app.get('/workbench/app.js', async (_req, reply) => sendStaticFile('app.js', 'application/javascript; charset=utf-8', reply));

  // Composition Root: Dependency Injection Wiring
  const ledgerRepository = new PostgresLedgerRepository(pool);
  const unitOfWork = new PostgresUnitOfWork(pool, config.PESSIMISTIC_LOCK_TIMEOUT_MS);
  const idempotencyStore = new PostgresIdempotencyRepository(pool);
  const holdRepository = new PostgresHoldRepository(pool);
  const outboxRepository = new PostgresOutboxRepository(pool);
  const auditRepository = new PostgresAuditRepository(pool);
  const reconciliationRepository = new PostgresReconciliationRepository(pool);
  const eventPublisher =
    dependencies.eventPublisher ??
    (config.NODE_ENV === 'test'
      ? new InMemoryEventPublisher()
      : new CompositeEventPublisher([new InMemoryEventPublisher(), new LoggingEventPublisher()]));

  const postTransactionUseCase = new PostTransactionUseCase(unitOfWork, idempotencyStore);
  const reverseTransactionUseCase = new ReverseTransactionUseCase(unitOfWork, idempotencyStore);
  const getAccountBalanceUseCase = new GetAccountBalanceUseCase(ledgerRepository);
  const createAccountUseCase = new CreateAccountUseCase(ledgerRepository);
  const listAccountsUseCase = new ListAccountsUseCase(ledgerRepository);
  const listTransactionsUseCase = new ListTransactionsUseCase(ledgerRepository);

  const placeHoldUseCase = new PlaceHoldUseCase(unitOfWork, idempotencyStore);
  const captureHoldUseCase = new CaptureHoldUseCase(unitOfWork, idempotencyStore);
  const voidHoldUseCase = new VoidHoldUseCase(unitOfWork, idempotencyStore);
  const listHoldsUseCase = new ListHoldsUseCase(holdRepository);

  const transactionController = new TransactionController(
    postTransactionUseCase,
    reverseTransactionUseCase,
    getAccountBalanceUseCase,
    createAccountUseCase,
    listAccountsUseCase,
    listTransactionsUseCase
  );

  const holdController = new HoldController(
    placeHoldUseCase,
    captureHoldUseCase,
    voidHoldUseCase,
    listHoldsUseCase
  );

  const listOutboxEventsUseCase = new ListOutboxEventsUseCase(outboxRepository);
  const outboxRelayService = new OutboxRelayService(unitOfWork, eventPublisher);
  const outboxController = new OutboxController(listOutboxEventsUseCase, outboxRelayService);

  const verifyAuditChainUseCase = new VerifyAuditChainUseCase(auditRepository);
  const auditController = new AuditController(verifyAuditChainUseCase);

  const createSnapshotsUseCase = new CreateSnapshotsUseCase(unitOfWork);
  const listSnapshotsUseCase = new ListSnapshotsUseCase(reconciliationRepository);
  const reconcileLedgerUseCase = new ReconcileLedgerUseCase(unitOfWork);
  const listReconciliationRunsUseCase = new ListReconciliationRunsUseCase(reconciliationRepository);
  const reconciliationController = new ReconciliationController(
    createSnapshotsUseCase,
    listSnapshotsUseCase,
    reconcileLedgerUseCase,
    listReconciliationRunsUseCase
  );

  // Register API Routes under /v1, /api/v1, and /api (new capabilities)
  app.register(createTransactionRouter(transactionController), { prefix: '/v1' });
  app.register(createTransactionRouter(transactionController), { prefix: '/api/v1' });
  app.register(createHoldRouter(holdController), { prefix: '/v1' });
  app.register(createHoldRouter(holdController), { prefix: '/api/v1' });
  app.register(createHoldRouter(holdController), { prefix: '/api' });
  app.register(createOutboxRouter(outboxController), { prefix: '/v1' });
  app.register(createOutboxRouter(outboxController), { prefix: '/api/v1' });
  app.register(createOutboxRouter(outboxController), { prefix: '/api' });
  app.register(createAuditRouter(auditController), { prefix: '/v1' });
  app.register(createAuditRouter(auditController), { prefix: '/api/v1' });
  app.register(createAuditRouter(auditController), { prefix: '/api' });
  app.register(createReconciliationRouter(reconciliationController), { prefix: '/v1' });
  app.register(createReconciliationRouter(reconciliationController), { prefix: '/api/v1' });
  app.register(createReconciliationRouter(reconciliationController), { prefix: '/api' });

  return app;
}
