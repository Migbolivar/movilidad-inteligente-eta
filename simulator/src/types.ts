/**
 * Minimal shared shapes with the backend (backend/src/models/transport.ts).
 * Duplicated on purpose: each workspace stays independently buildable.
 */
export type TransportMode = 'METRO' | 'SURFACE';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Stop extends Coordinates {
  id: string;
  name: string;
  mode: TransportMode;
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
