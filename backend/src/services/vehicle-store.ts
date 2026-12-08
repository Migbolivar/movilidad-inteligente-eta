import type { RouteProgress, TrackedVehicle, VehiclePosition } from '../models/transport.js';

/** Telemetry older than this is flagged as stale for the UI. */
export const STALE_AFTER_MS = 45_000;
/** Telemetry older than this is dropped from the store entirely. */
const FORGET_AFTER_MS = 10 * 60_000;

export type ProgressProjector = (position: VehiclePosition) => RouteProgress | null;

export type { TrackedVehicle };

/** Latest-known telemetry per vehicle, kept in memory only. */
export class VehicleStore {
  private readonly vehicles = new Map<string, TrackedVehicle>();

  constructor(private readonly project: ProgressProjector) {}

  apply(position: VehiclePosition, now: number = Date.now()): TrackedVehicle {
    const tracked: TrackedVehicle = {
      position,
      progress: this.project(position),
    };
    this.vehicles.set(position.vehicleId, tracked);
    this.prune(now);
    return tracked;
  }

  applyBatch(positions: readonly VehiclePosition[], now: number = Date.now()): TrackedVehicle[] {
    return positions.map((position) => this.apply(position, now));
  }

  list(routeId?: string): TrackedVehicle[] {
    const all = [...this.vehicles.values()];
    const filtered = routeId ? all.filter((entry) => entry.position.routeId === routeId) : all;
    return filtered.sort((a, b) => a.position.vehicleId.localeCompare(b.position.vehicleId));
  }

  get count(): number {
    return this.vehicles.size;
  }

  /** Drops vehicles whose telemetry is too old to be useful. */
  prune(now: number = Date.now()): number {
    let removed = 0;
    for (const [vehicleId, entry] of this.vehicles) {
      if (now - Date.parse(entry.position.recordedAt) > FORGET_AFTER_MS) {
        this.vehicles.delete(vehicleId);
        removed += 1;
      }
    }
    return removed;
  }
}

export function isStale(position: VehiclePosition, now: number = Date.now()): boolean {
  const age = now - Date.parse(position.recordedAt);
  return Number.isFinite(age) && age > STALE_AFTER_MS;
}
