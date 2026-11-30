import express from 'express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { errorHandler } from '../../src/middleware/error-handler.js';

it('logs only SQLSTATE for internal database failures and keeps details out of HTTP', async () => {
  const privateDetail = 'secret query value must never be logged or returned';
  const records: object[] = [];
  const logger = { info: vi.fn(), error: vi.fn((fields: object) => records.push(fields)) };
  const app = express();
  app.get('/failure', (_req, _res, next) => {
    next(Object.assign(new Error(privateDetail), { code: '42501' }));
  });
  app.use(errorHandler(logger));

  const response = await request(app).get('/failure');

  expect(response.status).toBe(500);
  expect(response.body.error).toBe('INTERNAL_ERROR');
  expect(response.text).not.toContain(privateDetail);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ event: 'request.failed', status: 500, sqlstate: '42501' });
  expect(JSON.stringify(records)).not.toContain(privateDetail);
});
