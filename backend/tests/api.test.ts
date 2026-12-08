import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';
import { RouteCatalog } from '../src/services/route-catalog.js';
import { DEFAULT_ETA_CONFIG } from '../src/services/eta.js';
import { METRO_ROUTE, SURFACE_ROUTE, positionAt } from './fixtures.js';

async function buildTestApp() {
  const app = await buildApp({
    catalog: new RouteCatalog([SURFACE_ROUTE, METRO_ROUTE]),
    logLevel: 'silent',
  });
  return app;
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

  const posted = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: batch,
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

  const empty = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: { positions: [] },
  });
  assert.equal(empty.statusCode, 400);

  const badCoordinate = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: {
      positions: [positionAt('u1', SURFACE_ROUTE.id, { latitude: 999, longitude: -66.9 })],
    },
  });
  assert.equal(badCoordinate.statusCode, 400);

  const unknownRoute = await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: { positions: [positionAt('u1', 'ghost-route', { latitude: 10.5, longitude: -66.9 })] },
  });
  assert.equal(unknownRoute.statusCode, 200);
  assert.equal(unknownRoute.json().accepted, 0);
  assert.equal(unknownRoute.json().rejected, 1);
});

test('GET /api/nearest-stop returns the closest stop with ETAs', async (t) => {
  const app = await buildTestApp();
  t.after(() => app.close());

  await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: {
      positions: [
        positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.883 }, 24),
      ],
    },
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

  await app.inject({
    method: 'POST',
    url: '/api/telemetry',
    payload: {
      positions: [
        positionAt('surface-u1', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.883 }, 20),
        positionAt('surface-u2', SURFACE_ROUTE.id, { latitude: 10.5, longitude: -66.887 }, 20),
        positionAt('metro-u1', METRO_ROUTE.id, { latitude: 10.508, longitude: -66.9 }, 30),
      ],
    },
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
