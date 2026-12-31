import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { app, createApp } from '../src/app';
import { parseEnv } from '../src/config/env';
import { connectWithRetry, createPrismaClient, disconnectPrisma, prisma } from '../src/lib/prisma';
import { shutdown } from '../src/server';
import { resetIsolatedTestDb } from './helpers/testDb';

describe('Backend foundation, startup, PRAGMAs, and error handling', () => {
  beforeEach(async () => {
    await resetIsolatedTestDb();
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('configures SQLite WAL, synchronous FULL, foreign_keys ON, and busy_timeout', async () => {
    const journalMode = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      'PRAGMA journal_mode;',
    );
    const foreignKeys = await prisma.$queryRawUnsafe<Array<{ foreign_keys: number }>>(
      'PRAGMA foreign_keys;',
    );
    const busyTimeout = await prisma.$queryRawUnsafe<Array<{ timeout: number }>>(
      'PRAGMA busy_timeout;',
    );
    const synchronous = await prisma.$queryRawUnsafe<Array<{ synchronous: number }>>(
      'PRAGMA synchronous;',
    );

    expect(journalMode[0]?.journal_mode.toLowerCase()).toBe('wal');
    expect(Number(foreignKeys[0]?.foreign_keys)).toBe(1);
    expect(Number(busyTimeout[0]?.timeout)).toBe(5000);
    expect(Number(synchronous[0]?.synchronous)).toBe(2); // 2 = FULL
  });

  it('returns public bootstrap settings without leaking user records or paths', async () => {
    const res = await request(app).get('/api/system/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.initialized).toBe(false);
    expect(res.body.requiresOwnerSetup).toBe(true);
    expect(res.body.settings.businessName).toBe('iSysware Trading ERP');
    expect(res.body.settings.language).toBe('en');
    expect(res.body.settings.currencyCode).toBe('PKR');
    expect(res.body.users).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('handles 404 routes and malformed JSON cleanly without stack traces', async () => {
    const notFoundRes = await request(app).get('/api/nonexistent-endpoint');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({
      code: 'NOT_FOUND',
      message: 'Route not found',
    });

    const badJsonRes = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"username": ');
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.body.code).toBe('VALIDATION_ERROR');
    expect(badJsonRes.body.stack).toBeUndefined();
  });

  it('rejects disallowed external origins via CORS', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 503 when database connectivity check fails (no fake ok)', async () => {
    const spy = jest.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('SQLITE_CANTOPEN'));
    try {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('error');
      expect(res.body.db).toBe('down');
      expect(res.body.initialized).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('fails visibly during startup connection against a non-existent directory path', async () => {
    const missingDirDb = path.join(
      os.tmpdir(),
      `nonexistent_dir_${Date.now()}`,
      'nested',
      'broken.db',
    );
    const badClient = createPrismaClient(`file:${missingDirDb}`);
    await expect(connectWithRetry(1, 10, badClient)).rejects.toThrow();
    await badClient.$disconnect().catch(() => undefined);
  });

  it('validates environment rules strictly (loopback host, SQLite file URL, strong secret in production)', () => {
    expect(() =>
      parseEnv({
        PORT: '4000',
        HOST: '0.0.0.0',
        DATABASE_URL: 'file:./erp.db',
        JWT_SECRET: 'a_very_strong_test_secret_123456',
        NODE_ENV: 'development',
      }),
    ).toThrow(/loopback/i);

    expect(() =>
      parseEnv({
        PORT: '4000',
        HOST: '127.0.0.1',
        DATABASE_URL: 'postgresql://localhost/erp',
        JWT_SECRET: 'a_very_strong_test_secret_123456',
        NODE_ENV: 'development',
      }),
    ).toThrow(/SQLite/i);

    expect(() =>
      parseEnv({
        PORT: '4000',
        HOST: '127.0.0.1',
        DATABASE_URL: 'file:./erp.db',
        JWT_SECRET: 'short',
        NODE_ENV: 'production',
      }),
    ).toThrow(/16 characters/i);

    const desktopDefaults = parseEnv({
      PORT: '4000',
      HOST: '127.0.0.1',
      DATABASE_URL: 'file:./erp.db',
      JWT_SECRET: 'a_very_strong_test_secret_123456',
      NODE_ENV: 'production',
    });
    expect(desktopDefaults.ERP_CLOUD_UAT_MODE).toBe(false);

    const cloudEnv = parseEnv({
      PORT: '8080',
      HOST: '0.0.0.0',
      DATABASE_URL: 'file:/data/erp.sqlite',
      JWT_SECRET: 'a_very_strong_test_secret_123456',
      NODE_ENV: 'production',
      ERP_CLOUD_UAT_MODE: 'true',
      ERP_ALLOWED_ORIGIN: 'https://pos-system-2-backend.vercel.app',
    });
    expect(cloudEnv.ERP_CLOUD_UAT_MODE).toBe(true);
    expect(cloudEnv.HOST).toBe('0.0.0.0');
    expect(cloudEnv.ERP_ALLOWED_ORIGIN).toBe('https://pos-system-2-backend.vercel.app');
  });

  it('enables trust proxy, exact CORS origin, and per-IP login rate limiting behind Railway proxy in cloud UAT mode', async () => {
    const cloudApp = createApp({
      cloudUatMode: true,
      allowedOrigin: 'https://pos-system-2-backend.vercel.app',
      loginRateLimitWindowMs: 60_000,
      loginRateLimitMax: 2,
    });
    expect(cloudApp.get('trust proxy')).toBe(1);

    // Allowed Vercel origin succeeds with exact ACAO header
    const okOrigin = await request(cloudApp)
      .get('/api/health')
      .set('Origin', 'https://pos-system-2-backend.vercel.app');
    expect(okOrigin.status).toBe(200);
    expect(okOrigin.headers['access-control-allow-origin']).toBe(
      'https://pos-system-2-backend.vercel.app',
    );

    // Disallowed external origin is rejected
    const badOrigin = await request(cloudApp)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(badOrigin.status).toBe(403);

    // Per-IP rate limiting uses X-Forwarded-For accurately behind 1 proxy hop
    const ip1First = await request(cloudApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ username: 'nobody', password: 'wrong' });
    const ip1Second = await request(cloudApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ username: 'nobody', password: 'wrong' });
    const ip1Third = await request(cloudApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ username: 'nobody', password: 'wrong' });
    const ip2First = await request(cloudApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({ username: 'nobody', password: 'wrong' });

    expect(ip1First.status).toBe(401);
    expect(ip1Second.status).toBe(401);
    expect(ip1Third.status).toBe(429);
    expect(ip2First.status).toBe(401);
  });

  it('persists workspace settings across Prisma disconnect and reconnect and supports graceful shutdown', async () => {
    await prisma.systemMetadata.upsert({
      where: { key: 'restart_check' },
      update: { value: 'persisted_ok' },
      create: { key: 'restart_check', value: 'persisted_ok' },
    });

    await shutdown('TEST_SIGNAL');
    await connectWithRetry(1, 10, prisma);

    const row = await prisma.systemMetadata.findUnique({ where: { key: 'restart_check' } });
    expect(row?.value).toBe('persisted_ok');
    expect(fs.existsSync(process.env.ERP_TEST_WORKER_DB!)).toBe(true);
  });
});
