import type { FastifyPluginAsync } from 'fastify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { TelemetryBatch, TransportMode, VehiclePosition } from '@movilidad-eta/types';
import { DEFAULT_ETA_CONFIG, estimateEtas } from '../services/eta.js';
import { distanceAlongPathTo, haversineKm } from '../services/geo.js';
import type { RouteCatalog } from '../services/route-catalog.js';
import type { VehicleStore } from '../services/vehicle-store.js';
import type { BroadcastMessage } from './ws.js';

export interface ApiPluginOptions {
  catalog: RouteCatalog;
  store: VehicleStore;
  broadcast: (message: BroadcastMessage) => void;
}

const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60_000;

let hmacSecret: string | null = null;

function getHmacSecret(): string {
  if (!hmacSecret) {
    const secret = process.env.TELEMETRY_HMAC_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error('TELEMETRY_HMAC_SECRET must be set and at least 32 characters long');
    }
    hmacSecret = secret;
  }
  return hmacSecret;
}

function computeHmac(payload: string): string {
  return createHmac('sha256', getHmacSecret()).update(payload).digest('hex');
}

function validateHmacSignature(payload: string, signature: string): boolean {
  const expected = `sha256=${computeHmac(payload)}`;
  if (expected.length !== signature.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

const positionSchema = {
  type: 'object',
  required: ['vehicleId', 'routeId', 'latitude', 'longitude', 'speedKmh', 'recordedAt'],
  additionalProperties: false,
  properties: {
    vehicleId: { type: 'string', minLength: 1, maxLength: 64 },
    routeId: { type: 'string', minLength: 1, maxLength: 64 },
    latitude: { type: 'number', minimum: -90, maximum: 90 },
    longitude: { type: 'number', minimum: -180, maximum: 180 },
    speedKmh: { type: 'number', minimum: 0, maximum: 200 },
    recordedAt: { type: 'string', minLength: 4, maxLength: 40 },
  },
} as const;

const telemetrySchema = {
  body: {
    type: 'object',
    required: ['positions'],
    additionalProperties: false,
    properties: {
      positions: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: positionSchema,
      },
    },
  },
} as const;

const nearestStopQuerySchema = {
  querystring: {
    type: 'object',
    required: ['latitude', 'longitude'],
    additionalProperties: false,
    properties: {
      latitude: { type: 'number', minimum: -90, maximum: 90 },
      longitude: { type: 'number', minimum: -180, maximum: 180 },
      mode: { type: 'string', enum: ['METRO', 'SURFACE'] },
      routeId: { type: 'string', maxLength: 64 },
    },
  },
} as const;

export const apiPlugin: FastifyPluginAsync<ApiPluginOptions> = async (app, options) => {
  const { catalog, store, broadcast } = options;

  app.get('/api/routes', async () => ({
    routes: catalog.list(),
    count: catalog.size,
  }));

  app.get<{ Params: { routeId: string } }>('/api/routes/:routeId', async (request, reply) => {
    const route = catalog.get(request.params.routeId);
    if (!route) {
      return reply.code(404).send({ error: 'route-not-found' });
    }
    return { route };
  });

  app.get<{ Querystring: { routeId?: string; mode?: TransportMode } }>(
    '/api/vehicles',
    async (request) => {
      const { routeId, mode } = request.query;
      const vehicles: VehiclePosition[] = store
        .list(routeId)
        .filter((entry) => !mode || catalog.get(entry.position.routeId)?.mode === mode)
        .map((entry) => entry.position);
      return {
        vehicles,
        count: vehicles.length,
        serverTime: new Date().toISOString(),
      };
    },
  );

  app.post('/api/telemetry', { schema: telemetrySchema }, async (request, reply) => {
    const signature = request.headers['x-signature'];
    if (!signature || typeof signature !== 'string' || !validateHmacSignature(JSON.stringify(request.body), signature)) {
      request.log.warn({ security: true, reason: 'hmac-invalid', ip: request.ip }, 'Telemetry rejected: invalid HMAC signature');
      return reply.code(401).send({ error: 'unauthorized', reason: 'invalid-hmac' });
    }

    const batch = request.body as TelemetryBatch;
    const now = Date.now();
    const accepted: VehiclePosition[] = [];
    let rejected = 0;

    for (const position of batch.positions) {
      const recordedAtMs = Date.parse(position.recordedAt);
      const knownRoute = catalog.get(position.routeId);
      if (!knownRoute) {
        rejected += 1;
        continue;
      }
      if (!Number.isFinite(recordedAtMs) || recordedAtMs - now > MAX_FUTURE_CLOCK_SKEW_MS) {
        rejected += 1;
        continue;
      }
      accepted.push(position);
    }

    if (accepted.length > 0) {
      store.applyBatch(accepted, now);
      broadcast({
        type: 'positions',
        vehicles: accepted,
        serverTime: new Date(now).toISOString(),
      });
    }

    return reply.code(200).send({
      accepted: accepted.length,
      rejected,
      trackedVehicles: store.count,
    });
  });

  app.get<{
    Querystring: { latitude: number; longitude: number; mode?: TransportMode; routeId?: string };
  }>('/api/nearest-stop', { schema: nearestStopQuerySchema }, async (request, reply) => {
    const { latitude, longitude, mode, routeId } = request.query;
    const point = { latitude, longitude };

    const candidates: Array<{
      routeId: string;
      stopId: string;
      routeName: string;
      stopName: string;
      mode: TransportMode;
      lat: number;
      lon: number;
      distanceKm: number;
    }> = [];

    for (const route of catalog.list()) {
      if (mode && route.mode !== mode) {
        continue;
      }
      if (routeId && route.id !== routeId) {
        continue;
      }
      for (const stop of route.stops) {
        candidates.push({
          routeId: route.id,
          stopId: stop.id,
          routeName: route.name,
          stopName: stop.name,
          mode: route.mode,
          lat: stop.latitude,
          lon: stop.longitude,
          distanceKm: haversineKm(point, stop),
        });
      }
    }

    if (candidates.length === 0) {
      return reply.code(404).send({ error: 'no-stops-match' });
    }

    candidates.sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        a.routeId.localeCompare(b.routeId) ||
        a.stopId.localeCompare(b.stopId),
    );
    const best = candidates[0];
    if (!best) {
      return reply.code(404).send({ error: 'no-stops-match' });
    }

    const route = catalog.get(best.routeId);
    const metrics = route ? catalog.metricsFor(best.routeId) : undefined;
    if (!route || !metrics) {
      return reply.code(500).send({ error: 'route-metrics-missing' });
    }

    const stopDistanceKm = distanceAlongPathTo(route.path, metrics, {
      latitude: best.lat,
      longitude: best.lon,
    });
    const etas = estimateEtas({
      route,
      metrics,
      stopDistanceKm,
      vehicles: store.list(route.id),
      now: Date.now(),
      config: DEFAULT_ETA_CONFIG,
    });

    return {
      stop: {
        id: best.stopId,
        name: best.stopName,
        mode: best.mode,
        latitude: best.lat,
        longitude: best.lon,
        routeId: best.routeId,
        routeName: best.routeName,
      },
      distanceKm: best.distanceKm,
      etas,
    };
  });
};
