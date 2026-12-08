import { buildPathMetrics, distanceAlongPathTo, haversineKm, type PathMetrics } from './geo';
import type {
  Coordinates,
  RouteDefinition,
  StopWithRoute,
  TransportMode,
  VehicleEta,
  VehiclePosition,
} from './types';

/** Kept in sync with DEFAULT_ETA_CONFIG in backend/src/services/eta.ts. */
const STALE_AFTER_MS = 45_000;
const ARRIVAL_TOLERANCE_KM = 0.05;
const DEFAULT_CRUISE_KMH: Record<TransportMode, number> = { METRO: 32, SURFACE: 20 };
const MIN_SPEED_KMH = 3;
const MAX_SPEED_KMH = 80;
const DWELL_MINUTES_PER_INTERMEDIATE_STOP = 0.5;

export interface RouteMetrics {
  route: RouteDefinition;
  metrics: PathMetrics;
}

export function buildRouteMetrics(routes: readonly RouteDefinition[]): Map<string, RouteMetrics> {
  const map = new Map<string, RouteMetrics>();
  for (const route of routes) {
    map.set(route.id, { route, metrics: buildPathMetrics(route.path) });
  }
  return map;
}

export interface NearestStopResult {
  stop: StopWithRoute;
  route: RouteDefinition;
  /** Haversine distance from the user point; null when the stop was picked manually. */
  distanceKm: number | null;
  stopDistanceKm: number;
}

/**
 * Closest stop to the user point across the given routes, measured with
 * Haversine. Ties break deterministically by route id, then stop id.
 */
export function findNearestStop(
  point: Coordinates,
  metricsByRoute: ReadonlyMap<string, RouteMetrics>,
): NearestStopResult | null {
  let best: NearestStopResult | null = null;
  let bestDistanceKm = Number.POSITIVE_INFINITY;
  for (const { route, metrics } of metricsByRoute.values()) {
    for (const stop of route.stops) {
      const distanceKm = haversineKm(point, stop);
      const better =
        distanceKm < bestDistanceKm - 1e-12 ||
        (Math.abs(distanceKm - bestDistanceKm) <= 1e-12 &&
          best !== null &&
          (route.id < best.route.id || (route.id === best.route.id && stop.id < best.stop.id)));
      if (better) {
        bestDistanceKm = distanceKm;
        best = {
          stop: { ...stop, routeId: route.id, routeName: route.name },
          route,
          distanceKm,
          stopDistanceKm: distanceAlongPathTo(route.path, metrics, stop),
        };
      }
    }
  }
  return best;
}

export function findStopById(
  stopId: string,
  metricsByRoute: ReadonlyMap<string, RouteMetrics>,
): NearestStopResult | null {
  for (const { route, metrics } of metricsByRoute.values()) {
    const stop = route.stops.find((candidate) => candidate.id === stopId);
    if (stop) {
      return {
        stop: { ...stop, routeId: route.id, routeName: route.name },
        route,
        distanceKm: null,
        stopDistanceKm: distanceAlongPathTo(route.path, metrics, stop),
      };
    }
  }
  return null;
}

/**
 * ETAs of the next vehicles arriving at a stop. Mirrors the backend rules:
 * distance remaining is measured along the route geometry, effective speed is
 * clamped telemetry (cruise fallback when dwelling), known dwell is added per
 * intermediate stop, and stale or already-passed vehicles are filtered.
 */
export function estimateStopEtas(
  stopDistanceKm: number,
  route: RouteDefinition,
  positions: readonly VehiclePosition[],
  now: number,
  limit = 3,
): VehicleEta[] {
  const etas: VehicleEta[] = [];
  for (const position of positions) {
    if (position.routeId !== route.id) {
      continue;
    }
    const seenAt = Date.parse(position.recordedAt);
    const ageMs = now - seenAt;
    if (!Number.isFinite(ageMs) || ageMs > STALE_AFTER_MS * 2) {
      continue;
    }
    const stale = ageMs > STALE_AFTER_MS;

    const travelled = distanceAlongPathTo(route.path, buildPathMetrics(route.path), position);
    const remainingRaw = stopDistanceKm - travelled;
    if (remainingRaw < -ARRIVAL_TOLERANCE_KM) {
      continue;
    }
    const remainingKm = Math.max(0, remainingRaw);

    const effectiveSpeed =
      position.speedKmh < MIN_SPEED_KMH
        ? DEFAULT_CRUISE_KMH[route.mode]
        : Math.min(MAX_SPEED_KMH, Math.max(MIN_SPEED_KMH, position.speedKmh));

    let intermediateStops = 0;
    for (const stop of route.stops) {
      const stopKm = distanceAlongPathTo(route.path, buildPathMetrics(route.path), stop);
      if (stopKm > travelled + ARRIVAL_TOLERANCE_KM && stopKm < stopDistanceKm) {
        intermediateStops += 1;
      }
    }

    const travelMinutes = (remainingKm / effectiveSpeed) * 60;
    etas.push({
      vehicleId: position.vehicleId,
      routeId: route.id,
      routeName: route.name,
      mode: route.mode,
      color: route.color,
      distanceRemainingKm: remainingKm,
      speedKmh: effectiveSpeed,
      etaMinutes: stale
        ? null
        : Math.max(0, travelMinutes + intermediateStops * DWELL_MINUTES_PER_INTERMEDIATE_STOP),
      intermediateStops,
      lastSeenAt: position.recordedAt,
      stale,
    });
  }

  return etas
    .sort((a, b) => {
      const etaA = a.etaMinutes ?? Number.POSITIVE_INFINITY;
      const etaB = b.etaMinutes ?? Number.POSITIVE_INFINITY;
      return etaA !== etaB ? etaA - etaB : a.vehicleId.localeCompare(b.vehicleId);
    })
    .slice(0, limit);
}
