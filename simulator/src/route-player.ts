import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Coordinates, RouteDefinition, VehiclePosition } from './types.js';

/** Allowlisted base directories for route data. */
const ALLOWED_ROUTES_BASE_DIRS = [
  resolve(process.cwd(), 'data'),
  resolve(process.cwd(), '..', 'data'),
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'data'),
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'data'),
].map((dir) => resolve(dir)); // normalize

/** Validates that a path is within allowed base directories (prevents path traversal). */
function isPathAllowed(targetPath: string): boolean {
  const resolvedTarget = resolve(targetPath);
  return ALLOWED_ROUTES_BASE_DIRS.some((baseDir) => {
    const rel = relative(baseDir, resolvedTarget);
    return !rel.startsWith('..') && !isAbsolute(rel);
  });
}

/** Resolves the directory that holds route definition files. */
export function resolveRoutesDir(): string {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    ...(process.env.ROUTES_DIR ? [resolve(process.env.ROUTES_DIR)] : []),
    resolve(process.cwd(), 'data', 'routes'),
    resolve(process.cwd(), '..', 'data', 'routes'),
    resolve(moduleDir, '..', '..', '..', 'data', 'routes'),
    resolve(moduleDir, '..', '..', '..', '..', 'data', 'routes'),
  ];

  // Validate ROUTES_DIR against allowlist if provided
  if (process.env.ROUTES_DIR) {
    const userProvided = resolve(process.env.ROUTES_DIR);
    if (!isPathAllowed(userProvided)) {
      throw new Error(
        `ROUTES_DIR path traversal attempt blocked: ${process.env.ROUTES_DIR}. ` +
        `Allowed base directories: ${ALLOWED_ROUTES_BASE_DIRS.join(', ')}`,
      );
    }
  }

  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `Route data directory not found. Set ROUTES_DIR or provide data/routes in one of: ${candidates.join(', ')}`,
    );
  }
  return found;
}

export function loadRouteDefinitions(dir: string): RouteDefinition[] {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    throw new Error(`No route definition files found in ${dir}`);
  }
  return files.map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as RouteDefinition);
}

export interface RoutePlayerOptions {
  vehicleCount?: number;
  /** Cruise speed range, in km/h. */
  speedRange?: { min: number; max: number };
  /** Seconds a vehicle waits at each stop. */
  dwellSeconds?: number;
  random?: () => number;
}

interface VehicleRuntime {
  vehicleId: string;
  routeId: string;
  /** +1 towards the end of the path, -1 back towards the start. */
  direction: 1 | -1;
  /** Distance from the path start, in km. */
  distanceKm: number;
  speedKmh: number;
  dwellRemainingSec: number;
  lastDwellStopKm: number;
}

const EARTH_RADIUS_KM = 6371;
const DEG = Math.PI / 180;

const toRadians = (degrees: number): number => degrees * DEG;

/** Great-circle distance in km (same formula as the backend). */
function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Simulated telemetry player for one route: vehicles advance along the
 * polyline with variable speed, hold at stops and turn around at the ends.
 */
export class RoutePlayer {
  private readonly cumulativeKm: number[] = [0];
  private readonly totalKm: number;
  private readonly stopDistancesKm: number[];
  private readonly vehicles: VehicleRuntime[] = [];
  private readonly options: Required<Omit<RoutePlayerOptions, 'vehicleCount'>> & {
    vehicleCount: number;
  };
  private elapsedSec = 0;

  constructor(
    private readonly route: RouteDefinition,
    options: RoutePlayerOptions = {},
  ) {
    if (route.path.length < 2) {
      throw new Error(`Route ${route.id}: path needs at least two vertices`);
    }
    for (let i = 1; i < route.path.length; i += 1) {
      const previous = route.path[i - 1];
      const current = route.path[i];
      if (!previous || !current) {
        throw new Error(`Route ${route.id}: invalid path vertex at index ${i}`);
      }
      this.cumulativeKm.push(this.cumulativeKm[i - 1] + haversineKm(previous, current));
    }
    this.totalKm = this.cumulativeKm[this.cumulativeKm.length - 1] ?? 0;

    this.stopDistancesKm = route.stops.map((stop) => this.projectKm(stop));

    const speedRange =
      options.speedRange ?? (route.mode === 'METRO' ? { min: 24, max: 42 } : { min: 12, max: 26 });
    this.options = {
      vehicleCount: options.vehicleCount ?? 2,
      speedRange,
      dwellSeconds: options.dwellSeconds ?? 10,
      random: options.random ?? Math.random,
    };

    for (let index = 0; index < this.options.vehicleCount; index += 1) {
      const spread = (index + 1) / (this.options.vehicleCount + 1);
      this.vehicles.push({
        vehicleId: `${route.id}-u${index + 1}`,
        routeId: route.id,
        direction: index % 2 === 0 ? 1 : -1,
        distanceKm: spread * this.totalKm,
        speedKmh: speedRange.min,
        dwellRemainingSec: 0,
        lastDwellStopKm: Number.NaN,
      });
    }
  }

  /** Route id this player simulates. */
  get id(): string {
    return this.route.id;
  }

  /** Advances the simulation by `deltaSeconds` of simulated time. */
  tick(deltaSeconds: number): void {
    this.elapsedSec += deltaSeconds;
    for (const vehicle of this.vehicles) {
      this.advance(vehicle, deltaSeconds);
    }
  }

  /** Current telemetry snapshot for every simulated vehicle of this route. */
  currentPositions(recordedAt: Date = new Date()): VehiclePosition[] {
    const timestamp = recordedAt.toISOString();
    return this.vehicles.map((vehicle) => {
      const point = this.pointAtKm(vehicle.distanceKm);
      return {
        vehicleId: vehicle.vehicleId,
        routeId: vehicle.routeId,
        latitude: Number(point.latitude.toFixed(6)),
        longitude: Number(point.longitude.toFixed(6)),
        speedKmh: Number(vehicle.speedKmh.toFixed(1)),
        recordedAt: timestamp,
      };
    });
  }

  private advance(vehicle: VehicleRuntime, deltaSeconds: number): void {
    if (vehicle.dwellRemainingSec > 0) {
      vehicle.dwellRemainingSec -= deltaSeconds;
      vehicle.speedKmh = 0;
      if (vehicle.dwellRemainingSec <= 0) {
        vehicle.lastDwellStopKm = Number.NaN;
      }
      return;
    }

    // Speed oscillates over time and jitters per vehicle, so the movement
    // looks organic instead of a metronome.
    const { min, max } = this.options.speedRange;
    const wave = 0.75 + 0.25 * Math.sin(this.elapsedSec / 25 + vehicle.distanceKm * 3);
    const jitter = 0.9 + 0.2 * this.options.random();
    const target = Math.min(max, Math.max(min, (min + (max - min) * wave) * jitter));
    vehicle.speedKmh = target;

    const deltaKm = (target * deltaSeconds) / 3600;
    vehicle.distanceKm += vehicle.direction * deltaKm;

    if (vehicle.distanceKm >= this.totalKm) {
      vehicle.distanceKm = this.totalKm;
      vehicle.direction = -1;
    } else if (vehicle.distanceKm <= 0) {
      vehicle.distanceKm = 0;
      vehicle.direction = 1;
    }

    const nearStop = this.stopDistancesKm.find(
      (stopKm) =>
        Number.isFinite(stopKm) &&
        Number.isNaN(vehicle.lastDwellStopKm) &&
        Math.abs(stopKm - vehicle.distanceKm) < 0.03,
    );
    if (nearStop !== undefined) {
      vehicle.dwellRemainingSec = this.options.dwellSeconds;
      vehicle.lastDwellStopKm = nearStop;
      vehicle.speedKmh = 0;
    }
  }

  private projectKm(point: Coordinates): number {
    let bestKm = 0;
    let bestOffset = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.route.path.length - 1; i += 1) {
      const start = this.route.path[i];
      const end = this.route.path[i + 1];
      if (!start || !end) {
        continue;
      }
      const startKm = this.cumulativeKm[i] ?? 0;
      const endKm = this.cumulativeKm[i + 1] ?? startKm;
      const fraction = haversineKm(start, point) / Math.max(haversineKm(start, end), 1e-9);
      const clamped = Math.min(1, Math.max(0, fraction));
      const candidateKm = startKm + clamped * (endKm - startKm);
      const candidatePoint = this.pointAtKm(candidateKm);
      const offset = haversineKm(point, candidatePoint);
      if (offset < bestOffset) {
        bestOffset = offset;
        bestKm = candidateKm;
      }
    }
    return bestKm;
  }

  private pointAtKm(distanceKm: number): Coordinates {
    const clamped = Math.min(Math.max(distanceKm, 0), this.totalKm);
    const path = this.route.path;
    for (let i = 0; i < path.length - 1; i += 1) {
      const start = path[i];
      const end = path[i + 1];
      if (!start || !end) {
        continue;
      }
      const startKm = this.cumulativeKm[i] ?? 0;
      const endKm = this.cumulativeKm[i + 1] ?? startKm;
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
      throw new Error('Route path is empty');
    }
    return last;
  }
}
