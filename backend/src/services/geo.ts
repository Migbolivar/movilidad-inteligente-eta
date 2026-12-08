import type { Coordinates, RouteProgress } from '../models/transport.js';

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
      throw new Error(`Invalid path: missing vertex at index ${i}`);
    }
    cumulativeKm.push(cumulativeKm[i - 1] + haversineKm(previous, current));
  }
  return { cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
}

interface FlatPoint {
  x: number;
  y: number;
}

/**
 * Equirectangular projection around the segment midpoint latitude. Distances
 * involved are city-scale, so the flat approximation is accurate enough and
 * keeps the point-to-segment maths simple and deterministic.
 */
function flatten(point: Coordinates, originLatDeg: number): FlatPoint {
  return {
    x: toRadians(point.longitude) * Math.cos(toRadians(originLatDeg)),
    y: toRadians(point.latitude),
  };
}

function flatDistanceKm(a: FlatPoint, b: FlatPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * EARTH_RADIUS_KM;
}

export interface PathProjection extends RouteProgress {
  /** Perpendicular distance from the point to the closest segment, in km. */
  offsetKm: number;
}

/**
 * Projects a point onto an ordered polyline and reports how far along the
 * route it lies. The result is the basis for "distance remaining" estimates.
 */
export function projectOntoPath(
  path: readonly Coordinates[],
  metrics: PathMetrics,
  point: Coordinates,
): PathProjection {
  if (path.length === 0 || metrics.totalKm === 0) {
    return {
      segmentIndex: 0,
      segmentFraction: 0,
      distanceTravelledKm: 0,
      distanceRemainingKm: 0,
      offsetKm: 0,
    };
  }

  const first = path[0];
  const last = path[path.length - 1];
  if (!first || !last) {
    throw new Error('Invalid path: no vertices');
  }
  if (path.length === 1) {
    return {
      segmentIndex: 0,
      segmentFraction: 0,
      distanceTravelledKm: 0,
      distanceRemainingKm: 0,
      offsetKm: haversineKm(point, first),
    };
  }

  const originLat = (first.latitude + last.latitude) / 2;
  const target = flatten(point, originLat);

  let best = {
    segmentIndex: 0,
    segmentFraction: 0,
    offsetKm: Number.POSITIVE_INFINITY,
  };

  for (let i = 0; i < path.length - 1; i += 1) {
    const startVertex = path[i];
    const endVertex = path[i + 1];
    if (!startVertex || !endVertex) {
      throw new Error(`Invalid path: missing vertex at index ${i}`);
    }
    const start = flatten(startVertex, originLat);
    const end = flatten(endVertex, originLat);
    const segmentDx = end.x - start.x;
    const segmentDy = end.y - start.y;
    const segmentLengthSq = segmentDx * segmentDx + segmentDy * segmentDy;

    let fraction = 0;
    if (segmentLengthSq > 0) {
      fraction =
        ((target.x - start.x) * segmentDx + (target.y - start.y) * segmentDy) / segmentLengthSq;
      fraction = Math.min(1, Math.max(0, fraction));
    }
    const projected = {
      x: start.x + fraction * segmentDx,
      y: start.y + fraction * segmentDy,
    };
    const offsetKm = flatDistanceKm(target, projected);
    if (offsetKm < best.offsetKm) {
      best = { segmentIndex: i, segmentFraction: fraction, offsetKm };
    }
  }

  const startKm = metrics.cumulativeKm[best.segmentIndex] ?? 0;
  const endKm = metrics.cumulativeKm[best.segmentIndex + 1] ?? startKm;
  const distanceTravelledKm = startKm + best.segmentFraction * (endKm - startKm);

  return {
    segmentIndex: best.segmentIndex,
    segmentFraction: best.segmentFraction,
    distanceTravelledKm,
    distanceRemainingKm: Math.max(0, metrics.totalKm - distanceTravelledKm),
    offsetKm: best.offsetKm,
  };
}

/**
 * Distance from the path start to the point on the path closest to `target`.
 * Stops are expected to sit on or very near the path, so this is how far the
 * target stop is along the route.
 */
export function distanceAlongPathTo(
  path: readonly Coordinates[],
  metrics: PathMetrics,
  target: Coordinates,
): number {
  return projectOntoPath(path, metrics, target).distanceTravelledKm;
}

/**
 * Coordinates of the point located `distanceKm` from the path start,
 * interpolating linearly inside the containing segment.
 */
export function pointAtDistance(
  path: readonly Coordinates[],
  metrics: PathMetrics,
  distanceKm: number,
): Coordinates {
  if (path.length === 0) {
    throw new Error('Invalid path: no vertices');
  }
  const first = path[0];
  if (!first) {
    throw new Error('Invalid path: no vertices');
  }
  if (path.length === 1) {
    return first;
  }
  const clamped = Math.min(Math.max(distanceKm, 0), metrics.totalKm);
  for (let i = 0; i < path.length - 1; i += 1) {
    const startVertex = path[i];
    const endVertex = path[i + 1];
    if (!startVertex || !endVertex) {
      throw new Error(`Invalid path: missing vertex at index ${i}`);
    }
    const startKm = metrics.cumulativeKm[i] ?? 0;
    const endKm = metrics.cumulativeKm[i + 1] ?? startKm;
    if (clamped <= endKm) {
      const segmentKm = endKm - startKm;
      const fraction = segmentKm > 0 ? (clamped - startKm) / segmentKm : 0;
      return {
        latitude: startVertex.latitude + fraction * (endVertex.latitude - startVertex.latitude),
        longitude: startVertex.longitude + fraction * (endVertex.longitude - startVertex.longitude),
      };
    }
  }
  const last = path[path.length - 1];
  if (!last) {
    throw new Error('Invalid path: no vertices');
  }
  return last;
}
