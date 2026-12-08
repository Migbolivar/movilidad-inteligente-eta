export type TransportMode = 'METRO' | 'SURFACE';

export type RouteDirection = 'NORTE_SUR' | 'SUR_NORTE' | 'ESTE_OESTE' | 'OESTE_ESTE';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Stop extends Coordinates {
  id: string;
  name: string;
}

export interface RouteDefinition {
  id: string;
  name: string;
  mode: TransportMode;
  direction: RouteDirection;
  color: string;
  stops: Stop[];
  /** Ordered polyline of the route, from first to last waypoint. */
  path: Coordinates[];
}

export interface VehiclePosition extends Coordinates {
  vehicleId: string;
  routeId: string;
  speedKmh: number;
  recordedAt: string;
}

export interface RouteProgress {
  segmentIndex: number;
  segmentFraction: number;
  distanceTravelledKm: number;
  distanceRemainingKm: number;
}

export interface TrackedVehicle {
  position: VehiclePosition;
  progress: RouteProgress | null;
}

export interface VehicleEta {
  vehicleId: string;
  routeId: string;
  routeName: string;
  mode: TransportMode;
  color: string;
  distanceRemainingKm: number;
  speedKmh: number;
  etaMinutes: number | null;
  intermediateStops: number;
  lastSeenAt: string;
  stale: boolean;
}

export interface StopEta {
  stop: Stop & { routeId: string; routeName: string };
  distanceKm: number;
  etas: VehicleEta[];
}

export interface TelemetryBatch {
  positions: VehiclePosition[];
}

/** Stop enriched with its parent route identity (used by frontend ETA views). */
export interface StopWithRoute extends Stop {
  routeId: string;
  routeName: string;
}
