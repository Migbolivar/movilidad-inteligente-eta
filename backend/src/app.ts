import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { projectOntoPath } from './services/geo.js';
import { RouteCatalog } from './services/route-catalog.js';
import { VehicleStore } from './services/vehicle-store.js';
import { apiPlugin } from './routes/api.js';
import { createBroadcaster, HEARTBEAT_MS, type BroadcastMessage } from './routes/ws.js';

export interface BuildAppOptions {
  catalog?: RouteCatalog;
  logLevel?: string;
}

/**
 * Resolves the CORS policy. Unset (demo default) echoes the request origin,
 * which keeps local dev and the hosted PWA working without configuration.
 * Set CORS_ORIGIN to a comma-separated list to restrict it.
 */
function parseCorsOrigin(value: string | undefined): boolean | string[] {
  if (!value || value.trim() === '*') {
    return true;
  }
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: options.logLevel ?? process.env.LOG_LEVEL ?? 'info',
    },
  });

  const catalog = options.catalog ?? RouteCatalog.loadFromDisk();

  const store = new VehicleStore((position) => {
    const route = catalog.get(position.routeId);
    const metrics = catalog.metricsFor(position.routeId);
    if (!route || !metrics) {
      return null;
    }
    const projection = projectOntoPath(route.path, metrics, position);
    return {
      segmentIndex: projection.segmentIndex,
      segmentFraction: projection.segmentFraction,
      distanceTravelledKm: projection.distanceTravelledKm,
      distanceRemainingKm: projection.distanceRemainingKm,
    };
  });

  const broadcaster = createBroadcaster();

  await app.register(cors, { origin: parseCorsOrigin(process.env.CORS_ORIGIN) });
  await app.register(apiPlugin, { catalog, store, broadcast: (m) => broadcaster.broadcast(m) });
  await app.register(websocket);
  app.get('/ws', { websocket: true }, (socket) => {
    broadcaster.register(socket);
    socket.send(
      JSON.stringify({
        type: 'snapshot',
        vehicles: store.list().map((entry) => entry.position),
        serverTime: new Date().toISOString(),
      } satisfies BroadcastMessage),
    );
  });

  const heartbeat = setInterval(() => broadcaster.heartbeat(), HEARTBEAT_MS);
  app.addHook('onClose', async () => {
    clearInterval(heartbeat);
    broadcaster.close();
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'movilidad-inteligente-eta-api',
    routes: catalog.size,
    trackedVehicles: store.count,
    timestamp: new Date().toISOString(),
  }));

  return app;
}
