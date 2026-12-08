import assert from 'node:assert/strict';
import test from 'node:test';

test('external network is blocked by nock in tests', async () => {
  await assert.rejects(() => fetch('https://example.com/should-not-reach-network'));
});
