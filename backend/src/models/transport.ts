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

export interface VehiclePosition extends Coordinates {
  vehicleId: string;
  routeId: string;
  speedKmh: number;
  recordedAt: string;
}
