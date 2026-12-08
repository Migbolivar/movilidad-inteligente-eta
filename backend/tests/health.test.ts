import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';

test('GET /health reports an available API', async (t) => {
  const app = await buildApp({ logLevel: 'silent' });
  t.after(() => app.close());

  const response = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().status, 'ok');
  assert.equal(response.json().service, 'movilidad-inteligente-eta-api');
  assert.ok(Number.isFinite(response.json().routes));
});
