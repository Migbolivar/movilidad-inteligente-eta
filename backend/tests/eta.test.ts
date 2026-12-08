import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_ETA_CONFIG, estimateEtas } from '../src/services/eta.js';
import { buildPathMetrics } from '../src/services/geo.js';
import type { TrackedVehicle, VehiclePosition } from '../src/models/transport.js';
import { SURFACE_ROUTE, positionAt } from './fixtures.js';

const metrics = buildPathMetrics(SURFACE_ROUTE.path);
const stopDistanceKm = metrics.totalKm; // target: last stop (western terminus)

function tracked(vehicle: VehiclePosition, travelledKm: number): TrackedVehicle {
  return {
    position: vehicle,
    progress: {
      segmentIndex: 0,
      segmentFraction: 0,
      distanceTravelledKm: travelledKm,
      distanceRemainingKm: metrics.totalKm - travelledKm,
    },
  };
}

test('ETA for a moving vehicle uses clamped telemetry speed and remaining distance', () => {
  const now = Date.now();
  const vehicle = tracked(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0], 27), 0);
  const etas = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [vehicle],
    now,
  });

  assert.equal(etas.length, 1);
  const eta = etas[0];
  if (!eta) throw new Error('eta missing');
  // ~2.19 km at 27 km/h ≈ 4.9 min + 1 intermediate stop at 0.5 min each.
  assert.ok(
    eta.etaMinutes !== null && eta.etaMinutes > 5.0 && eta.etaMinutes < 5.8,
    `eta: ${eta.etaMinutes}`,
  );
  assert.equal(eta.intermediateStops, 1);
  assert.equal(eta.stale, false);
});

test('A dwelling vehicle (speed 0) falls back to the cruise speed for its mode', () => {
  const now = Date.now();
  const vehicle = tracked(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0], 0), 0);
  const etas = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [vehicle],
    now,
  });
  const eta = etas[0];
  if (!eta) throw new Error('eta missing');
  assert.equal(eta.speedKmh, DEFAULT_ETA_CONFIG.defaultCruiseKmh.SURFACE);
});

test('Vehicles that already passed the stop are excluded', () => {
  const now = Date.now();
  const passed = tracked(
    positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[2]),
    metrics.totalKm + 0.2,
  );
  const etas = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [passed],
    now,
  });
  assert.equal(etas.length, 0);
});

test('A vehicle sitting at the stop has a zero ETA', () => {
  const now = Date.now();
  const atStop = tracked(
    positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[2], 0),
    metrics.totalKm,
  );
  const etas = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [atStop],
    now,
  });
  const eta = etas[0];
  if (!eta) throw new Error('eta missing');
  assert.equal(eta.distanceRemainingKm, 0);
  assert.equal(eta.etaMinutes, 0);
});

test('Stale telemetry shows without ETA; very old telemetry is excluded', () => {
  const now = Date.now();
  const stale = tracked(
    positionAt(
      'u1',
      SURFACE_ROUTE.id,
      SURFACE_ROUTE.path[0],
      20,
      DEFAULT_ETA_CONFIG.staleAfterMs + 5_000,
    ),
    0,
  );
  const ancient = tracked(
    positionAt(
      'u2',
      SURFACE_ROUTE.id,
      SURFACE_ROUTE.path[0],
      20,
      DEFAULT_ETA_CONFIG.staleAfterMs * 3,
    ),
    0.5,
  );

  const withStale = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [stale],
    now,
  });
  assert.equal(withStale.length, 1);
  assert.equal(withStale[0]?.stale, true);
  assert.equal(withStale[0]?.etaMinutes, null);

  const withoutAncient = estimateEtas({
    route: SURFACE_ROUTE,
    metrics,
    stopDistanceKm,
    vehicles: [stale, ancient],
    now,
  });
  assert.equal(withoutAncient.length, 1);
  assert.equal(withoutAncient[0]?.vehicleId, 'u1');
});

test('Results are sorted by ETA and capped at the limit', () => {
  const now = Date.now();
  const vehicles = [
    tracked(positionAt('u1', SURFACE_ROUTE.id, SURFACE_ROUTE.path[0], 20), 0), // farthest
    tracked(positionAt('u2', SURFACE_ROUTE.id, SURFACE_ROUTE.path[1], 20), metrics.totalKm / 2),
    tracked(positionAt('u3', SURFACE_ROUTE.id, SURFACE_ROUTE.path[2], 20), metrics.totalKm - 0.3),
    tracked(positionAt('u4', SURFACE_ROUTE.id, SURFACE_ROUTE.path[2], 20), metrics.totalKm - 0.1),
  ];
  const etas = estimateEtas({ route: SURFACE_ROUTE, metrics, stopDistanceKm, vehicles, now });
  assert.equal(etas.length, 3);
  assert.equal(etas[0]?.vehicleId, 'u4');
  const minutes = etas.map((eta) => eta.etaMinutes ?? Number.POSITIVE_INFINITY);
  assert.deepEqual(
    [...minutes].sort((a, b) => a - b),
    minutes,
  );
});
