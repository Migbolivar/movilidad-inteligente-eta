import type { Coordinates, RouteDefinition, VehiclePosition } from '../src/models/transport.js';

/**
 * Straight east-west surface route at latitude 10.5. Each 0.01 degrees of
 * longitude is roughly 1.09 km at this latitude.
 */
export const SURFACE_ROUTE: RouteDefinition = {
  id: 'surface-test-01',
  name: 'Ruta Superficial de prueba',
  mode: 'SURFACE',
  direction: 'ESTE_OESTE',
  color: '#c66a16',
  stops: [
    { id: 'surface-test-01-a', name: 'Parada Este', latitude: 10.5, longitude: -66.88 },
    { id: 'surface-test-01-b', name: 'Parada Central', latitude: 10.5, longitude: -66.89 },
    { id: 'surface-test-01-c', name: 'Parada Oeste', latitude: 10.5, longitude: -66.9 },
  ],
  path: [
    { latitude: 10.5, longitude: -66.88 },
    { latitude: 10.5, longitude: -66.89 },
    { latitude: 10.5, longitude: -66.9 },
  ],
};

/** Straight north-south metro route at longitude -66.9. */
export const METRO_ROUTE: RouteDefinition = {
  id: 'metro-test-01',
  name: 'Metro de prueba',
  mode: 'METRO',
  direction: 'NORTE_SUR',
  color: '#0f766e',
  stops: [
    { id: 'metro-test-01-a', name: 'Estación Norte', latitude: 10.51, longitude: -66.9 },
    { id: 'metro-test-01-b', name: 'Estación Centro', latitude: 10.5, longitude: -66.9 },
    { id: 'metro-test-01-c', name: 'Estación Sur', latitude: 10.49, longitude: -66.9 },
  ],
  path: [
    { latitude: 10.51, longitude: -66.9 },
    { latitude: 10.5, longitude: -66.9 },
    { latitude: 10.49, longitude: -66.9 },
  ],
};

export function positionAt(
  vehicleId: string,
  routeId: string,
  point: Coordinates,
  speedKmh = 20,
  ageMs = 0,
): VehiclePosition {
  return {
    vehicleId,
    routeId,
    latitude: point.latitude,
    longitude: point.longitude,
    speedKmh,
    recordedAt: new Date(Date.now() - ageMs).toISOString(),
  };
}
