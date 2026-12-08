import type { Coordinates } from './types';

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Great-circle distance between two coordinates, in kilometres. */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface PathMetrics {
  /** cumulativeKm[i] is the distance from the path start to vertex i. */
  cumulativeKm: number[];
  totalKm: number;
}

export function buildPathMetrics(path: readonly Coordinates[]): PathMetrics {
  if (path.length === 0) {
    return { cumulativeKm: [], totalKm: 0 };
  }
  const cumulativeKm = [0];
  for (let i = 1; i < path.length; i += 1) {
    const previous = path[i - 1];
    const current = path[i];
    if (!previous || !current) {
      return { cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
    }
    cumulativeKm.push(cumulativeKm[i - 1] + haversineKm(previous, current));
  }
  return { cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
}

export interface PathProjection {
  distanceTravelledKm: number;
  distanceRemainingKm: number;
  offsetKm: number;
}

/**
 * Projects a point onto an ordered polyline (equirectangular flat
 * approximation, accurate at city scale) and reports progress along it.
 */
export function projectOntoPath(
  path: readonly Coordinates[],
  metrics: PathMetrics,
  point: Coordinates,
): PathProjection {
  const first = path[0];
  if (!first || path.length < 2 || metrics.totalKm === 0) {
    return {
      distanceTravelledKm: 0,
      distanceRemainingKm: metrics.totalKm,
      offsetKm: first ? haversineKm(point, first) : 0,
    };
  }
  const last = path[path.length - 1];
  if (!last) {
    return { distanceTravelledKm: 0, distanceRemainingKm: metrics.totalKm, offsetKm: 0 };
  }

  const originLat = (first.latitude + last.latitude) / 2;
  const flatten = (p: Coordinates) => ({
    x: toRadians(p.longitude) * Math.cos(toRadians(originLat)),
    y: toRadians(p.latitude),
  });
  const target = flatten(point);

  let bestSegmentIndex = 0;
  let bestFraction = 0;
  let bestOffsetKm = Number.POSITIVE_INFINITY;

  for (let i = 0; i < path.length - 1; i += 1) {
    const startVertex = path[i];
    const endVertex = path[i + 1];
    if (!startVertex || !endVertex) {
      continue;
    }
    const start = flatten(startVertex);
    const end = flatten(endVertex);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSq = dx * dx + dy * dy;

    let fraction = 0;
    if (lengthSq > 0) {
      fraction = ((target.x - start.x) * dx + (target.y - start.y) * dy) / lengthSq;
      fraction = Math.min(1, Math.max(0, fraction));
    }
    const projected = { x: start.x + fraction * dx, y: start.y + fraction * dy };
    const offsetKm = Math.hypot(target.x - projected.x, target.y - projected.y) * EARTH_RADIUS_KM;
    if (offsetKm < bestOffsetKm) {
      bestOffsetKm = offsetKm;
      bestSegmentIndex = i;
      bestFraction = fraction;
    }
  }

  const startKm = metrics.cumulativeKm[bestSegmentIndex] ?? 0;
  const endKm = metrics.cumulativeKm[bestSegmentIndex + 1] ?? startKm;
  const distanceTravelledKm = startKm + bestFraction * (endKm - startKm);

  return {
    distanceTravelledKm,
    distanceRemainingKm: Math.max(0, metrics.totalKm - distanceTravelledKm),
    offsetKm: bestOffsetKm,
  };
}

/** Distance from the path start to the point on the path closest to target. */
export function distanceAlongPathTo(
  path: readonly Coordinates[],
  metrics: PathMetrics,
  target: Coordinates,
): number {
  return projectOntoPath(path, metrics, target).distanceTravelledKm;
}
