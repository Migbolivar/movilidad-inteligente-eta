import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';

test('propagates incoming traceparent and exposes x-request-id', async (t) => {
  const app = await buildApp({ logLevel: 'silent' });
  t.after(() => app.close());

  const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
  const response = await app.inject({
    method: 'GET',
    url: '/health',
    headers: { traceparent },
  });

  assert.equal(response.statusCode, 200);
  const returned = response.headers['traceparent'];
  assert.equal(typeof returned, 'string');
  // same trace id preserved, new span id
  assert.match(String(returned), /^00-0af7651916cd43dd8448eb211c80319c-[0-9a-f]{16}-01$/);
  assert.notEqual(String(returned), traceparent);
  assert.equal(typeof response.headers['x-request-id'], 'string');
});

test('generates traceparent when none provided', async (t) => {
  const app = await buildApp({ logLevel: 'silent' });
  t.after(() => app.close());

  const response = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers['traceparent']), /^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/);
});
