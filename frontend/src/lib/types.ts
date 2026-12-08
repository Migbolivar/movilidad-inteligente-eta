/**
 * Shapes exchanged with the backend API (mirrors
 * backend/src/models/transport.ts). Duplicated on purpose: the PWA must keep
 * working in demo mode with no backend deployed.
 */
export type TransportMode = 'METRO' | 'SURFACE';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Stop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface RouteDefinition {
  id: string;
  name: string;
  mode: TransportMode;
  direction: string;
  color: string;
  stops: Stop[];
  path: Coordinates[];
}

export interface VehiclePosition extends Coordinates {
  vehicleId: string;
  routeId: string;
  speedKmh: number;
  recordedAt: string;
}

export interface StopWithRoute extends Stop {
  routeId: string;
  routeName: string;
}

export interface VehicleEta {
  vehicleId: string;
  distanceRemainingKm: number;
  speedKmh: number;
  etaMinutes: number | null;
  intermediateStops: number;
  lastSeenAt: string;
  stale: boolean;
}

export interface FocusedStop {
  stop: StopWithRoute;
  route: RouteDefinition;
  distanceKm: number | null;
}

export type FeedStatus = 'connecting' | 'live' | 'polling' | 'demo' | 'offline';
