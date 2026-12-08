import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';
import { RouteCatalog } from '../src/services/route-catalog.js';
import { DEFAULT_ETA_CONFIG } from '../src/services/eta.js';
import { METRO_ROUTE, SURFACE_ROUTE, positionAt } from './fixtures.js';

const TEST_HMAC_SECRET = 'test-hmac-secret-key-at-least-32-chars-long';
const TEST_SIMULATOR_TOKEN = 'test-simulator-auth-token-at-least-32-chars-long';

function signPayload(payload: string): string {
  return `sha256=${createHmac('sha256', TEST_HMAC_SECRET).update(payload).digest('hex')}`;
}

async function buildTestApp() {
  process.env.TELEMETRY_HMAC_SECRET = TEST_HMAC_SECRET;
  process.env.SIMULATOR_AUTH_TOKEN = TEST_SIMULATOR_TOKEN;
  const app = await buildApp({
    catalog: new RouteCatalog([SURFACE_ROUTE, METRO_ROUTE]),
    logLevel: 'silent',
  });
  return app;
}

function telemetryHeaders(payload: string) {
  return {
    'x-signature': signPayload(payload),
    'x-simulator-token': TEST_SIMULATOR_TOKEN,
  };
}

test('GET /api/routes lists the catalog with metrics-ready routes', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const response = await app.inject({ method: 'GET', url: '/api/routes' });

  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.count, 2);
  assert.deepEqual(body.routes.map((route: { id: string }) => route.id).sort(), [
    'metro-test-01',
    'surface-test-01',
  ]);
});

test('GET /api/routes/:routeId returns the route or 404', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const found = await app.inject({ method: 'GET', url: '/api/routes/surface-test-01' });
  assert.equal(found.statusCode, 200);
  assert.equal(found.json().route.id, 'surface-test-01');

  const missing = await app.inject({ method: 'GET', url: '/api/routes/nope' });
  assert.equal(missing.statusCode, 404);
});

test('POST /api/telemetry accepts valid batches and updates the vehicle list', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const batch = {
    positions: [
      positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.885 }, 22),
      positionAt('surface-u2', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.893 }, 18),
    ],
  };
  const payload = JSON.stringify(batch);

  const posted = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
    headers: telemetryHeaders(payload),
  });

  assert.equal(posted.statusCode, 200);
  assert.equal(posted.json().accepted, 2);
  assert.equal(posted.json().rejected, 0);

  const vehicles = await app.inject({ method: 'GET', url: '/api/vehicles' });
  assert.equal(vehicles.json().count, 2);

  const filtered = await app.inject({
    method: 'GET',
    url: '/api/vehicles?routeId=surface-test-01',
  });
  assert.equal(filtered.json().count, 2);

  const wrongRoute = await app.inject({
    method: 'GET',
    url: '/api/vehicles?routeId=metro-test-01',
  });
  assert.equal(wrongRoute.json().count, 0);
});

test('POST /api/telemetry rejects invalid payloads', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const emptyPayload = JSON.stringify({ positions: [] });
  const empty = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: { positions: [] },
    headers: telemetryHeaders(emptyPayload),
  });
  assert.equal(empty.statusCode, 400);

  const badCoordinatePayload = JSON.stringify({
    positions: [positionAt('u1', SURFACE_ROUTE.id, { latitude: 999, longitude: -66.9 })],
  });
  const badCoordinate = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: {
      positions: [positionAt('u1', SURFACE_ROUTE.id, { latitude: 999, longitude: -66.9 })],
    },
    headers: telemetryHeaders(badCoordinatePayload),
  });
  assert.equal(badCoordinate.statusCode, 400);

  const unknownRoutePayload = JSON.stringify({
    positions: [positionAt('u1', 'ghost-route', { latitude: 10.5, longitude: -66.9 })],
  });
  const unknownRoute = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: { positions: [positionAt('u1', 'ghost-route', { latitude: 10.5, longitude: -66.9 })] },
    headers: telemetryHeaders(unknownRoutePayload),
  });
  assert.equal(unknownRoute.statusCode, 200);
  assert.equal(unknownRoute.json().accepted, 0);
  assert.equal(unknownRoute.json().rejected, 1);
});

test('POST /api/telemetry rejects requests without HMAC signature', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const batch = {
    positions: [positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.885 }, 22)],
  };
  const payload = JSON.stringify(batch);

  const noSignature = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
  });
  assert.equal(noSignature.statusCode, 401);
  assert.equal(noSignature.json().error, 'unauthorized');
  assert.equal(noSignature.json().reason, 'invalid-hmac');

  const invalidSignature = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
    headers: { 'x-signature': 'sha256=invalid-signature', 'x-simulator-token': TEST_SIMULATOR_TOKEN },
  });
  assert.equal(invalidSignature.statusCode, 401);
  assert.equal(invalidSignature.json().error, 'unauthorized');
  assert.equal(invalidSignature.json().reason, 'invalid-hmac');

  const validSignature = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
    headers: telemetryHeaders(payload),
  });
  assert.equal(validSignature.statusCode, 200);
  assert.equal(validSignature.json().accepted, 1);
});

test('GET /api/nearest-stop returns the closest stop with ETAs', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const payload1 = JSON.stringify({
    positions: [
      positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.883 }, 24),
    ],
  });

  await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: {
      positions: [
        positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.883 }, 24),
      ],
    },
    headers: telemetryHeaders(payload1),
  });

  const response = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.5&longitude=-66.897',
  });

  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.stop.id, 'metro-test-01-b');
  assert.equal(body.stop.routeName, METRO_ROUTE.name);
  assert.ok(body.distanceKm >= 0);
  assert.ok(Array.isArray(body.etas));
});

test('GET /api/nearest-stop respects filters and 404s when nothing matches', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const surfaceOnly = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.5&longitude=-66.897&mode=SURFACE',
  });
  assert.equal(surfaceOnly.statusCode, 200);
  assert.equal(surfaceOnly.json().stop.mode, 'SURFACE');

  const missing = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.5&longitude=-66.897&mode=SURFACE&routeId=metro-test-01',
  });
  assert.equal(missing.statusCode, 404);

  const badQuery = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=1000&longitude=-66.897',
  });
  assert.equal(badQuery.statusCode, 400);
});

test('GET /api/nearest-stop resolves deterministically between adjacent stops', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  // Point between the metro's north and centre stops: the result must be
  // stable and belong to that route.
  const first = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.505&longitude=-66.9',
  });
  const second = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.505&longitude=-66.9',
  });

  assert.equal(first.statusCode, 200);
  assert.equal(first.json().stop.id, second.json().stop.id);
  assert.equal(first.json().stop.routeId, 'metro-test-01');
  assert.ok(['metro-test-01-a', 'metro-test-01-b'].includes(first.json().stop.id));
});

test('Nearest-stop ETAs cover the next vehicles on the stop route only', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  const batch = {
    positions: [
      positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.883 }, 20),
      positionAt('surface-u2', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.887 }, 20),
      positionAt('metro-u1', METRO_ROUTE.id, { latitude: 10.508, longitude: -66.9 }, 30),
    ],
  };
  const payload = JSON.stringify(batch);

  await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
    headers: telemetryHeaders(payload),
  });

  const response = await app.inject({
    method: 'GET',
    url: '/api/nearest-stop?latitude=10.5&longitude=-66.9',
  });

  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.stop.id, 'metro-test-01-b');
  assert.ok(body.etas.length >= 1 && body.etas.length <= 3);
  for (const eta of body.etas) {
    assert.equal(eta.routeId, 'metro-test-01');
    assert.ok(eta.etaMinutes === null || eta.etaMinutes < DEFAULT_ETA_CONFIG.maxSpeedKmh * 60);
  }
});
