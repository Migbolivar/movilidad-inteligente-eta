/**
 * Shared transport shapes come from @movilidad-eta/types (single source of
 * truth with the backend). Frontend-only UI types live here.
 */
export type {
  Coordinates,
  RouteDefinition,
  RouteDirection,
  Stop,
  StopWithRoute,
  TransportMode,
  VehicleEta,
  VehiclePosition,
} from '@movilidad-eta/types';

import type { RouteDefinition, StopWithRoute } from '@movilidad-eta/types';

export interface FocusedStop {
  stop: StopWithRoute;
  route: RouteDefinition;
  distanceKm: number | null;
}

export type FeedStatus = 'connecting' | 'live' | 'polling' | 'demo' | 'offline';
