import { describe, it, expect } from 'vitest';
import pg from 'pg';
import { buildApp } from '../../src/main/app.js';
import { EnvConfig } from '../../src/main/config/env.config.js';

const TEST_CONFIG: EnvConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  HOST: '127.0.0.1',
  LOG_LEVEL: 'error',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/aegis_ledger',
  DB_HOST: 'localhost',
  DB_PORT: 5432,
  DB_USER: 'postgres',
  DB_PASSWORD: 'postgres',
  DB_NAME: 'aegis_ledger',
  DB_POOL_MAX: 5,
  DB_IDLE_TIMEOUT_MS: 30000,
  DB_STATEMENT_TIMEOUT_MS: 5000,
  PESSIMISTIC_LOCK_TIMEOUT_MS: 5000,
};

describe('Phase 5 Visual Testbench Static Delivery & UI Contract', () => {
  it('should serve upgraded HTML, CSS, and JS containing all 6 required workbench labs cleanly', async () => {
    const mockPool = { query: async () => ({ rows: [{ '?column?': 1 }], rowCount: 1 }) } as unknown as pg.Pool;
    const app = buildApp(TEST_CONFIG, { pool: mockPool });

    const htmlRes = await app.inject({ method: 'GET', url: '/workbench' });
    expect(htmlRes.statusCode).toBe(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.body).toContain('panel-overview');
    expect(htmlRes.body).toContain('panel-double-entry');
    expect(htmlRes.body).toContain('panel-holds');
    expect(htmlRes.body).toContain('panel-chaos');
    expect(htmlRes.body).toContain('panel-console');
    expect(htmlRes.body).toContain('flow-svg-container');
    expect(htmlRes.body).toContain('taccount-drawer');
    expect(htmlRes.body).toContain('btn-copy-curl');
    expect(htmlRes.body).toContain('btn-conc-idemp-storm');
    expect(htmlRes.body).toContain('btn-conc-hold-race');

    const cssRes = await app.inject({ method: 'GET', url: '/workbench/styles.css' });
    expect(cssRes.statusCode).toBe(200);
    expect(cssRes.headers['content-type']).toContain('text/css');
    expect(cssRes.body).toContain('.taccount-drawer');

    const jsRes = await app.inject({ method: 'GET', url: '/workbench/app.js' });
    expect(jsRes.statusCode).toBe(200);
    expect(jsRes.headers['content-type']).toContain('application/javascript');
    expect(jsRes.body).toContain('renderFlowSvg');
    expect(jsRes.body).toContain('runHoldCaptureVsVoidRace');
    expect(jsRes.body).toContain('runIdempotencyRetryStorm');
    expect(jsRes.body).toContain('buildCurlCommand');
  });
});
