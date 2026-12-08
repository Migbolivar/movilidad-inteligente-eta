import { describe, expect, it } from 'vitest';
import { buildPathMetrics, distanceAlongPathTo, haversineKm, projectOntoPath } from '../lib/geo';
import { DEMO_ROUTES } from '../data/demo-routes';

const route = DEMO_ROUTES[1];
if (!route) throw new Error('demo surface route missing');
const metrics = buildPathMetrics(route.path);

describe('haversineKm', () => {
  it('measures a known city-block distance', () => {
    const a = { latitude: 10.5, longitude: -66.9 };
    const b = { latitude: 10.5, longitude: -66.89 };
    const distanceKm = haversineKm(a, b);
    expect(distanceKm).toBeGreaterThan(1.0);
    expect(distanceKm).toBeLessThan(1.2);
  });

  it('is zero for identical points', () => {
    const a = { latitude: 10.5, longitude: -66.9 };
    expect(haversineKm(a, a)).toBe(0);
  });
});

describe('projectOntoPath', () => {
  it('finds progress in the middle of the route', () => {
    const midpoint = {
      latitude: 10.494,
      longitude: (route.path[0].longitude + route.path[2].longitude) / 2,
    };
    const projection = projectOntoPath(route.path, metrics, midpoint);
    expect(projection.distanceTravelledKm).toBeGreaterThan(metrics.totalKm * 0.3);
    expect(projection.distanceTravelledKm).toBeLessThan(metrics.totalKm * 0.7);
    expect(projection.offsetKm).toBeLessThan(0.1);
  });

  it('clamps points before the start and after the end', () => {
    const first = route.path[0];
    const last = route.path[route.path.length - 1];
    const before = { latitude: first.latitude, longitude: first.longitude + 0.005 };
    const after = { latitude: last.latitude, longitude: last.longitude - 0.005 };

    const startProjection = projectOntoPath(route.path, metrics, before);
    expect(startProjection.distanceTravelledKm).toBe(0);
    expect(startProjection.distanceRemainingKm).toBe(metrics.totalKm);

    const endProjection = projectOntoPath(route.path, metrics, after);
    expect(endProjection.distanceTravelledKm).toBeCloseTo(metrics.totalKm, 6);
    expect(endProjection.distanceRemainingKm).toBe(0);
  });

  it('reports the offset for points far from the route', () => {
    // 0.011 degrees of latitude north of the route's closest vertex ≈ 1.2 km.
    const offRoute = {
      latitude: route.path[1].latitude + 0.011,
      longitude: route.path[1].longitude,
    };
    const projection = projectOntoPath(route.path, metrics, offRoute);
    expect(projection.offsetKm).toBeGreaterThan(1.0);
    expect(projection.offsetKm).toBeLessThan(1.4);
  });
});

describe('distanceAlongPathTo', () => {
  it('resolves stop distances monotonically along the route', () => {
    const first = route.stops[0];
    const last = route.stops[route.stops.length - 1];
    const firstKm = distanceAlongPathTo(route.path, metrics, first);
    const lastKm = distanceAlongPathTo(route.path, metrics, last);
    expect(firstKm).toBeLessThan(0.01);
    expect(lastKm).toBeCloseTo(metrics.totalKm, 6);
  });
});
