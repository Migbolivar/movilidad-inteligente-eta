import { describe, expect, it } from 'vitest';
import { buildPathMetrics } from '../lib/geo';
import { estimateStopEtas, findNearestStop, buildRouteMetrics } from '../lib/eta';
import { DEMO_ROUTES } from '../data/demo-routes';
import type { VehiclePosition } from '../lib/types';

const surfaceRoute = DEMO_ROUTES[1];
if (!surfaceRoute) throw new Error('demo surface route missing');
const metrics = buildPathMetrics(surfaceRoute.path);
const stopDistanceKm = metrics.totalKm; // target: western terminus

function positionAt(
  vehicleId: string,
  latitude: number,
  longitude: number,
  speedKmh: number,
  ageMs = 0,
): VehiclePosition {
  return {
    vehicleId,
    routeId: surfaceRoute.id,
    latitude,
    longitude,
    speedKmh,
    recordedAt: new Date(Date.now() - ageMs).toISOString(),
  };
}

describe('estimateStopEtas', () => {
  it('computes a positive ETA for a moving vehicle', () => {
    const vehicle = positionAt('surface-demo-01-u1', 10.496, -66.88, 20);
    const etas = estimateStopEtas(stopDistanceKm, surfaceRoute, [vehicle], Date.now());
    expect(etas).toHaveLength(1);
    expect(etas[0]?.etaMinutes).not.toBeNull();
    expect(etas[0]?.etaMinutes ?? 0).toBeGreaterThan(1);
    expect(etas[0]?.stale).toBe(false);
  });

  it('falls back to cruise speed when the vehicle is dwelling (0 km/h)', () => {
    const dwelling = positionAt('u1', 10.496, -66.88, 0);
    const moving = positionAt('u2', 10.496, -66.88, 20);
    const [dwellingEta, movingEta] = estimateStopEtas(
      stopDistanceKm,
      surfaceRoute,
      [dwelling, moving],
      Date.now(),
    );
    expect(dwellingEta?.speedKmh).toBe(20);
    expect(movingEta?.speedKmh).toBe(20);
  });

  it('treats vehicles beyond the stop as already arrived (clamped to the path)', () => {
    const beyond = positionAt('u1', 10.492, -66.926, 20);
    const etas = estimateStopEtas(stopDistanceKm, surfaceRoute, [beyond], Date.now());
    expect(etas).toHaveLength(1);
    expect(etas[0]?.distanceRemainingKm).toBe(0);
    expect(etas[0]?.etaMinutes).toBe(0);
  });

  it('shows stale telemetry without ETA and drops very old telemetry', () => {
    const stale = positionAt('u1', 10.496, -66.88, 20, 50_000);
    const ancient = positionAt('u2', 10.496, -66.88, 20, 5 * 60_000);
    const etas = estimateStopEtas(stopDistanceKm, surfaceRoute, [stale, ancient], Date.now());
    expect(etas).toHaveLength(1);
    expect(etas[0]?.vehicleId).toBe('u1');
    expect(etas[0]?.etaMinutes).toBeNull();
    expect(etas[0]?.stale).toBe(true);
  });

  it('sorts by ETA and caps at three results', () => {
    const vehicles = [
      positionAt('u1', 10.496, -66.88, 20), // farthest from the western terminus
      positionAt('u2', 10.494, -66.902, 20),
      positionAt('u3', 10.4925, -66.92, 20),
      positionAt('u4', 10.4921, -66.924, 20), // closest
    ];
    const etas = estimateStopEtas(stopDistanceKm, surfaceRoute, vehicles, Date.now());
    expect(etas).toHaveLength(3);
    expect(etas[0]?.vehicleId).toBe('u4');
    const minutes = etas.map((eta) => eta.etaMinutes ?? Number.POSITIVE_INFINITY);
    expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
  });
});

describe('findNearestStop', () => {
  it('selects the closest stop across routes and filters by mode', () => {
    const metricsByRoute = buildRouteMetrics(DEMO_ROUTES);
    const nearest = findNearestStop({ latitude: 10.5015, longitude: -66.9 }, metricsByRoute);
    expect(nearest).not.toBeNull();
    expect(nearest?.route.id).toBe('metro-demo-01');
    expect(nearest?.stop.id).toBe('metro-demo-01-b');

    const surfaceOnly = buildRouteMetrics(DEMO_ROUTES.filter((route) => route.mode === 'SURFACE'));
    const nearestSurface = findNearestStop({ latitude: 10.5015, longitude: -66.9 }, surfaceOnly);
    expect(nearestSurface?.route.id).toBe('surface-demo-01');
  });

  it('resolves deterministically between adjacent stops', () => {
    const metricsByRoute = buildRouteMetrics(DEMO_ROUTES);
    // Point exactly between the metro's north and centre stops; the sort
    // must always pick the same stop for the same input.
    const first = findNearestStop({ latitude: 10.505, longitude: -66.905 }, metricsByRoute);
    const second = findNearestStop({ latitude: 10.505, longitude: -66.905 }, metricsByRoute);
    expect(first?.stop.id).toBe(second?.stop.id);
    expect(['metro-demo-01-a', 'metro-demo-01-b']).toContain(first?.stop.id);
  });
});
