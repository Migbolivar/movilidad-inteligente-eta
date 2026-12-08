import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';

test('GET /metrics exposes Prometheus metrics', async (t) => {
  const app = await buildApp({ logLevel: 'silent' });
  t.after(() => app.close());

  // generate at least one request metric
  await app.inject({ method: 'GET', url: '/health' });

  const response = await app.inject({ method: 'GET', url: '/metrics' });

  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers['content-type']), /text\/plain/);
  const body = response.payload;
  assert.match(body, /http_requests_total/);
  assert.match(body, /http_request_duration_seconds/);
  assert.match(body, /http_request_size_bytes/);
  assert.match(body, /http_response_size_bytes/);
  assert.match(body, /ws_connections_active/);
  assert.match(body, /vehicles_tracked/);
});
