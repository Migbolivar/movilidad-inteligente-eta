import type {
  RouteDefinition,
  TrackedVehicle,
  TransportMode,
  VehicleEta,
} from '../models/transport.js';
import { distanceAlongPathTo, type PathMetrics } from './geo.js';

export interface EtaConfig {
  /** Cruise speed assumed when live telemetry reports a near-zero speed. */
  defaultCruiseKmh: Record<TransportMode, number>;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  dwellMinutesPerIntermediateStop: number;
  staleAfterMs: number;
}

export const DEFAULT_ETA_CONFIG: EtaConfig = {
  defaultCruiseKmh: { METRO: 32, SURFACE: 20 },
  minSpeedKmh: 3,
  maxSpeedKmh: 80,
  dwellMinutesPerIntermediateStop: 0.5,
  staleAfterMs: 45_000,
};

export interface EstimateEtasInput {
  route: RouteDefinition;
  metrics: PathMetrics;
  /** Distance along the route path to the target stop, in km. */
  stopDistanceKm: number;
  /** Latest telemetry for vehicles of this route. */
  vehicles: readonly TrackedVehicle[];
  now?: number;
  config?: EtaConfig;
  limit?: number;
}

const ARRIVAL_TOLERANCE_KM = 0.05;

/**
 * Estimates the arrival of each vehicle at a stop, following the rules in
 * docs/eta-y-parada-cercana.md: distance remaining is measured along the
 * route geometry, effective speed is clamped telemetry, known dwell is added
 * per intermediate stop, and stale or already-passed vehicles are excluded.
 */
export function estimateEtas(input: EstimateEtasInput): VehicleEta[] {
  const { route, metrics, stopDistanceKm, vehicles } = input;
  const config = input.config ?? DEFAULT_ETA_CONFIG;
  const now = input.now ?? Date.now();
  const limit = input.limit ?? 3;

  const stopDistances = route.stops.map((stop) => ({
    stop,
    distanceKm: distanceAlongPathTo(route.path, metrics, stop),
  }));

  const etas: VehicleEta[] = [];
  for (const vehicle of vehicles) {
    if (vehicle.position.routeId !== route.id) {
      continue;
    }
    const seenAt = Date.parse(vehicle.position.recordedAt);
    const ageMs = now - seenAt;
    if (ageMs > config.staleAfterMs * 2) {
      continue;
    }
    const stale = ageMs > config.staleAfterMs;

    const travelled = vehicle.progress?.distanceTravelledKm ?? 0;
    const remainingKm = stopDistanceKm - travelled;
    if (remainingKm < -ARRIVAL_TOLERANCE_KM) {
      // The vehicle already passed this stop on its current sweep.
      continue;
    }

    const clampedSpeed = Math.min(
      config.maxSpeedKmh,
      Math.max(config.minSpeedKmh, vehicle.position.speedKmh),
    );
    const effectiveSpeed =
      vehicle.position.speedKmh < config.minSpeedKmh
        ? config.defaultCruiseKmh[route.mode]
        : clampedSpeed;

    const intermediateStops = stopDistances.filter(
      (entry) =>
        entry.distanceKm > travelled + ARRIVAL_TOLERANCE_KM && entry.distanceKm < stopDistanceKm,
    ).length;

    const remaining = Math.max(0, remainingKm);
    const travelMinutes = (remaining / effectiveSpeed) * 60;
    const etaMinutes = stale
      ? null
      : Math.max(0, travelMinutes + intermediateStops * config.dwellMinutesPerIntermediateStop);

    etas.push({
      vehicleId: vehicle.position.vehicleId,
      routeId: route.id,
      routeName: route.name,
      mode: route.mode,
      color: route.color,
      distanceRemainingKm: remaining,
      speedKmh: effectiveSpeed,
      etaMinutes: remaining === 0 ? 0 : etaMinutes,
      intermediateStops,
      lastSeenAt: vehicle.position.recordedAt,
      stale,
    });
  }

  return etas.sort(compareEtas).slice(0, limit);
}

function compareEtas(a: VehicleEta, b: VehicleEta): number {
  const etaA = a.etaMinutes ?? Number.POSITIVE_INFINITY;
  const etaB = b.etaMinutes ?? Number.POSITIVE_INFINITY;
  if (etaA !== etaB) {
    return etaA - etaB;
  }
  return a.vehicleId.localeCompare(b.vehicleId);
}
