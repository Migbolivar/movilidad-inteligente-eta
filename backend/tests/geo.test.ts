import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildPathMetrics,
  distanceAlongPathTo,
  haversineKm,
  pointAtDistance,
  projectOntoPath,
} from '../src/services/geo.js';
import { SURFACE_ROUTE } from './fixtures.js';

const path = SURFACE_ROUTE.path;
const metrics = buildPathMetrics(path);

test('haversineKm measures a known city-block distance', () => {
  const a = { latitude: 10.5, longitude: -66.9 };
  const b = { latitude: 10.5, longitude: -66.89 };
  const distanceKm = haversineKm(a, b);
  // ~1.09 km per 0.01 degrees of longitude at latitude 10.5.
  assert.ok(distanceKm > 1.0 && distanceKm < 1.2, `unexpected distance: ${distanceKm}`);
});

test('haversineKm returns zero for identical points', () => {
  const a = { latitude: 10.5, longitude: -66.9 };
  assert.equal(haversineKm(a, a), 0);
});

test('buildPathMetrics accumulates segment distances', () => {
  assert.equal(metrics.totalKm > 2 && metrics.totalKm < 2.3, true);
  assert.equal(metrics.cumulativeKm.length, path.length);
  assert.equal(metrics.cumulativeKm[0], 0);
});

test('projectOntoPath finds progress in the middle of a segment', () => {
  const halfway = { latitude: 10.5, longitude: -66.895 };
  const projection = projectOntoPath(path, metrics, halfway);
  assert.equal(projection.segmentIndex, 1);
  assert.ok(Math.abs(projection.segmentFraction - 0.5) < 0.01);
  assert.ok(Math.abs(projection.offsetKm) < 0.001);
  // Midpoint of the second segment = 75% of the full path.
  assert.ok(Math.abs(projection.distanceTravelledKm - metrics.totalKm * 0.75) < 0.01);
  assert.ok(Math.abs(projection.distanceRemainingKm - metrics.totalKm * 0.25) < 0.01);
});

test('projectOntoPath clamps points before the start and after the end', () => {
  const before = { latitude: 10.5, longitude: -66.875 };
  const start = projectOntoPath(path, metrics, before);
  assert.equal(start.distanceTravelledKm, 0);
  assert.equal(start.distanceRemainingKm, metrics.totalKm);

  const after = { latitude: 10.5, longitude: -66.905 };
  const end = projectOntoPath(path, metrics, after);
  assert.equal(end.distanceTravelledKm, metrics.totalKm);
  assert.equal(end.distanceRemainingKm, 0);
});

test('projectOntoPath reports the offset for off-route points', () => {
  const offRoute = { latitude: 10.509, longitude: -66.895 };
  const projection = projectOntoPath(path, metrics, offRoute);
  // 0.009 degrees of latitude is almost exactly 1 km.
  assert.ok(projection.offsetKm > 0.9 && projection.offsetKm < 1.1);
});

test('distanceAlongPathTo resolves stop distances along the route', () => {
  const firstStop = SURFACE_ROUTE.stops[0];
  const lastStop = SURFACE_ROUTE.stops[2];
  if (!firstStop || !lastStop) {
    throw new Error('fixture stops missing');
  }
  const firstKm = distanceAlongPathTo(path, metrics, firstStop);
  const lastKm = distanceAlongPathTo(path, metrics, lastStop);
  assert.ok(firstKm < 0.001);
  assert.ok(Math.abs(lastKm - metrics.totalKm) < 0.001);
});

test('pointAtDistance interpolates and clamps', () => {
  const midpoint = pointAtDistance(path, metrics, metrics.totalKm / 2);
  assert.ok(Math.abs(midpoint.longitude - -66.89) < 0.001);

  assert.deepEqual(pointAtDistance(path, metrics, -5), path[0]);
  assert.deepEqual(pointAtDistance(path, metrics, metrics.totalKm + 5), path[2]);
});
