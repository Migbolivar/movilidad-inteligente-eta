import { buildPathMetrics } from './geo';
import type { RouteDefinition, VehiclePosition } from './types';

export interface DemoEngineOptions {
  emitIntervalMs?: number;
  vehicleCountPerRoute?: number;
  dwellSeconds?: number;
  /** Override of the per-mode cruise speed range (km/h); useful for tests. */
  speedRange?: { min: number; max: number };
}

interface DemoVehicle {
  vehicleId: string;
  routeId: string;
  direction: 1 | -1;
  distanceKm: number;
  speedKmh: number;
  dwellRemainingSec: number;
}

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

interface SimulatedRoute {
  route: RouteDefinition;
  cumulativeKm: number[];
  totalKm: number;
  stopDistancesKm: number[];
  speedRange: { min: number; max: number };
  vehicles: DemoVehicle[];
}

/**
 * Client-side playback of the demo routes. It mirrors the behaviour of the
 * simulator workspace (variable speed, dwell at stops, out-and-back sweep)
 * so the PWA demo works with no backend deployed.
 */
export class DemoEngine {
  private readonly routes: SimulatedRoute[] = [];
  private readonly emitIntervalMs: number;
  private readonly vehicleCountPerRoute: number;
  private readonly dwellSeconds: number;
  private readonly speedRangeOverride: { min: number; max: number } | undefined;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(positions: VehiclePosition[]) => void>();
  private elapsedSec = 0;

  constructor(routes: readonly RouteDefinition[], options: DemoEngineOptions = {}) {
    this.emitIntervalMs = options.emitIntervalMs ?? 2000;
    this.vehicleCountPerRoute = options.vehicleCountPerRoute ?? 2;
    this.dwellSeconds = options.dwellSeconds ?? 8;
    this.speedRangeOverride = options.speedRange;
    for (const route of routes) {
      const metrics = buildPathMetrics(route.path);
      const stopDistancesKm = route.stops.map((stop) =>
        this.projectKm(route.path, metrics.cumulativeKm, stop),
      );
      this.routes.push({
        route,
        cumulativeKm: metrics.cumulativeKm,
        totalKm: metrics.totalKm,
        stopDistancesKm,
        speedRange:
          this.speedRangeOverride ??
          (route.mode === 'METRO' ? { min: 24, max: 42 } : { min: 12, max: 26 }),
        vehicles: Array.from({ length: this.vehicleCountPerRoute }, (_, index) => ({
          vehicleId: `${route.id}-u${index + 1}`,
          routeId: route.id,
          direction: (index % 2 === 0 ? 1 : -1) as 1 | -1,
          distanceKm: ((index + 1) / (this.vehicleCountPerRoute + 1)) * metrics.totalKm,
          speedKmh: 0,
          dwellRemainingSec: 0,
        })),
      });
    }
  }

  start(): void {
    if (this.timer) {
      return;
    }
    this.timer = setInterval(() => {
      this.tick(this.emitIntervalMs / 1000);
      this.emit();
    }, this.emitIntervalMs);
    this.emit();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  subscribe(listener: (positions: VehiclePosition[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.currentPositions());
    return () => {
      this.listeners.delete(listener);
    };
  }

  currentPositions(): VehiclePosition[] {
    const recordedAt = new Date().toISOString();
    return this.routes.flatMap((simulated) =>
      simulated.vehicles.map((vehicle) => {
        const point = pointAtKm(simulated.route.path, simulated.cumulativeKm, vehicle.distanceKm);
        return {
          vehicleId: vehicle.vehicleId,
          routeId: vehicle.routeId,
          latitude: point.latitude,
          longitude: point.longitude,
          speedKmh: Math.round(vehicle.speedKmh * 10) / 10,
          recordedAt,
        } satisfies VehiclePosition;
      }),
    );
  }

  private emit(): void {
    const positions = this.currentPositions();
    for (const listener of this.listeners) {
      listener(positions);
    }
  }

  /** Advances the simulation by `deltaSeconds` of simulated time. */
  tick(deltaSeconds: number): void {
    this.elapsedSec += deltaSeconds;
    for (const simulated of this.routes) {
      for (const vehicle of simulated.vehicles) {
        this.advance(simulated, vehicle, deltaSeconds);
      }
    }
  }

  private advance(simulated: SimulatedRoute, vehicle: DemoVehicle, deltaSeconds: number): void {
    if (vehicle.dwellRemainingSec > 0) {
      vehicle.dwellRemainingSec -= deltaSeconds;
      vehicle.speedKmh = 0;
      return;
    }
    const { min, max } = simulated.speedRange;
    const wave = 0.75 + 0.25 * Math.sin(this.elapsedSec / 25 + vehicle.distanceKm * 3);
    vehicle.speedKmh = Math.min(max, Math.max(min, (min + (max - min) * wave) * 0.95));

    vehicle.distanceKm += vehicle.direction * ((vehicle.speedKmh * deltaSeconds) / 3600);
    if (vehicle.distanceKm >= simulated.totalKm) {
      vehicle.distanceKm = simulated.totalKm;
      vehicle.direction = -1;
    } else if (vehicle.distanceKm <= 0) {
      vehicle.distanceKm = 0;
      vehicle.direction = 1;
    }

    const nearStop = simulated.stopDistancesKm.some(
      (stopKm) => Number.isFinite(stopKm) && Math.abs(stopKm - vehicle.distanceKm) < 0.03,
    );
    if (nearStop) {
      vehicle.dwellRemainingSec = this.dwellSeconds;
      vehicle.speedKmh = 0;
    }
  }

  private projectKm(
    path: readonly { latitude: number; longitude: number }[],
    cumulativeKm: readonly number[],
    point: { latitude: number; longitude: number },
  ): number {
    let bestKm = 0;
    let bestOffset = Number.POSITIVE_INFINITY;
    for (let i = 0; i < path.length - 1; i += 1) {
      const start = path[i];
      const end = path[i + 1];
      if (!start || !end) {
        continue;
      }
      const startKm = cumulativeKm[i] ?? 0;
      const endKm = cumulativeKm[i + 1] ?? startKm;
      const segmentKm = haversineKm(start, end);
      const fraction = Math.min(
        1,
        Math.max(0, haversineKm(start, point) / Math.max(segmentKm, 1e-9)),
      );
      const candidateKm = startKm + fraction * (endKm - startKm);
      const candidate = pointAtKm(path, cumulativeKm, candidateKm);
      const offset = haversineKm(point, candidate);
      if (offset < bestOffset) {
        bestOffset = offset;
        bestKm = candidateKm;
      }
    }
    return bestKm;
  }
}

function pointAtKm(
  path: readonly { latitude: number; longitude: number }[],
  cumulativeKm: readonly number[],
  distanceKm: number,
): { latitude: number; longitude: number } {
  const first = path[0];
  if (!first) {
    throw new Error('Demo route path is empty');
  }
  const totalKm = cumulativeKm[cumulativeKm.length - 1] ?? 0;
  const clamped = Math.min(Math.max(distanceKm, 0), totalKm);
  for (let i = 0; i < path.length - 1; i += 1) {
    const start = path[i];
    const end = path[i + 1];
    if (!start || !end) {
      continue;
    }
    const startKm = cumulativeKm[i] ?? 0;
    const endKm = cumulativeKm[i + 1] ?? startKm;
    if (clamped <= endKm) {
      const segmentKm = endKm - startKm;
      const fraction = segmentKm > 0 ? (clamped - startKm) / segmentKm : 0;
      return {
        latitude: start.latitude + fraction * (end.latitude - start.latitude),
        longitude: start.longitude + fraction * (end.longitude - start.longitude),
      };
    }
  }
  const last = path[path.length - 1];
  if (!last) {
    throw new Error('Demo route path is empty');
  }
  return last;
}
