import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STALE_AFTER_MS, VehicleStore, isStale } from '../src/services/vehicle-store.js';
import { SURFACE_ROUTE, positionAt } from './fixtures.js';

const projector = (position: { routeId: string }) => {
  if (position.routeId !== SURFACE_ROUTE.id) {
    return null;
  }
  return { segmentIndex: 0, segmentFraction: 0, distanceTravelledKm: 1, distanceRemainingKm: 1 };
};

test('apply stores the latest position per vehicle', () => {
  const store = new VehicleStore(projector);
  const now = Date.now();
  store.apply(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0]), now);
  store.apply(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[1]), now);

  assert.equal(store.count, 1);
  const [only] = store.list();
  assert.equal(only?.position.longitude, SURFACE_ROUTE.path[1]?.longitude);
  assert.equal(only?.progress?.distanceTravelledKm, 1);
});

test('list filters by route id and sorts deterministically', () => {
  const store = new VehicleStore(projector);
  const now = Date.now();
  store.apply(positionAt('u2', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0]), now);
  store.apply(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[1]), now);
  store.apply(positionAt('m1', 'other-route', { latitude: 0, longitude: 0 }), now);

  assert.deepEqual(
    store.list(SURFACE_ROUTE.id).map((entry) => entry.position.vehicleId),
    ['u1', 'u2'],
  );
  assert.deepEqual(
    store.list().map((entry) => entry.position.vehicleId),
    ['m1', 'u1', 'u2'],
  );
});

test('prune forgets vehicles with telemetry older than the retention window', () => {
  const store = new VehicleStore(projector);
  const now = Date.now();
  const old = positionAt('old', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0]);
  old.recordedAt = new Date(now - 11 * 60_000).toISOString();
  store.apply(old, now);
  store.apply(positionAt('fresh', SURFACE_ROUTE.id, SURFACE_ROUTE.path[1]), now);

  // The stale entry is dropped as soon as any apply() prunes the store.
  assert.deepEqual(
    store.list().map((entry) => entry.position.vehicleId),
    ['fresh'],
  );
  assert.equal(store.prune(now), 0);
});

test('isStale flags telemetry older than the staleness window', () => {
  const now = Date.now();
  assert.equal(
    isStale(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0], 20, 0), now),
    false,
  );
  assert.equal(
    isStale(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0], 20, STALE_AFTER_MS + 1), now),
    true,
  );
});
