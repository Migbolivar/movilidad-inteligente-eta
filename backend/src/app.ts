import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { projectOntoPath } from './services/geo.js';
import { RouteCatalog } from './services/route-catalog.js';
import { parseOrCreateTraceparent } from './services/trace.js';
import { VehicleStore } from './services/vehicle-store.js';
import { apiPlugin } from './routes/api.js';
import { createBroadcaster, HEARTBEAT_MS, type BroadcastMessage } from './routes/ws.js';
import {
  httpRequestDurationSeconds,
  httpRequestSizeBytes,
  httpRequestsTotal,
  httpResponseSizeBytes,
  metricsRegistry,
  normalizeRoute,
  vehiclesTracked,
  wsConnectionsActive,
} from './services/metrics.js';

declare module 'fastify' {
  interface FastifyRequest {
    traceparent: string;
    traceId: string;
  }
}

export interface BuildAppOptions {
  catalog?: RouteCatalog;
  logLevel?: string;
}

/**
 * Resolves the CORS policy. Unset (demo default) echoes the request origin,
 * which keeps local dev and the hosted PWA working without configuration.
 * Set CORS_ORIGIN to a comma-separated list to restrict it.
 * Production: CORS_ORIGIN=https://glittery-speculoos-1d43bd.netlify.app
 * Dev: CORS_ORIGIN=http://localhost:5173
 */
function parseCorsOrigin(value: string | undefined): string[] {
  // Default to localhost for development
  const defaultOrigin = 'http://localhost:5173';
  const origins = value
    ? value.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0)
    : [defaultOrigin];
  
  if (origins.length === 0) {
    return [defaultOrigin];
  }
  return origins;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: options.logLevel ?? process.env.LOG_LEVEL ?? 'info',
    },
    disableRequestLogging: true,
  });

  app.addHook('onRequest', async (request, reply) => {
    const trace = parseOrCreateTraceparent(request.headers['traceparent']);
    request.traceparent = trace.traceparent;
    request.traceId = trace.traceId;
    // Expose correlation to logs and clients
    request.log = request.log.child({ traceId: trace.traceId, traceparent: trace.traceparent });
    reply.header('traceparent', trace.traceparent);
    reply.header('x-request-id', request.id);
  });

  app.addHook('onResponse', async (request, reply) => {
    const route = normalizeRoute(request.url);
    const statusCode = String(reply.statusCode);
    const durationSeconds = reply.elapsedTime / 1000;
    const reqSize = Number(request.headers['content-length'] ?? 0);
    const resSizeHeader = reply.getHeader('content-length');
    const resSize = typeof resSizeHeader === 'number' ? resSizeHeader : Number(resSizeHeader ?? 0);

    httpRequestsTotal.inc({ method: request.method, route, status_code: statusCode });
    httpRequestDurationSeconds.observe(
      { method: request.method, route, status_code: statusCode },
      durationSeconds,
    );
    if (Number.isFinite(reqSize) && reqSize > 0) {
      httpRequestSizeBytes.observe({ method: request.method, route }, reqSize);
    }
    if (Number.isFinite(resSize) && resSize > 0) {
      httpResponseSizeBytes.observe({ method: request.method, route, status_code: statusCode }, resSize);
    }
    vehiclesTracked.set(store.count);

    request.log.info(
      {
        requestId: request.id,
        traceId: request.traceId,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        durationMs: Number(reply.elapsedTime.toFixed(2)),
      },
      'request completed',
    );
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

  await app.register(cors, {
    origin: parseCorsOrigin(process.env.CORS_ORIGIN),
    exposedHeaders: ['traceparent', 'x-request-id'],
    credentials: true,
  });

  // Global rate limit: 100 requests/minute/IP
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: (request, context) => ({
      error: 'rate-limited',
      message: `Too many requests. Retry after ${context.ttl} seconds.`,
      retryAfter: context.ttl,
    }),
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    },
  });

  // Security headers with Helmet
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xFrameOptions: { action: 'deny' },
    xContentTypeOptions: true,
    xDnsPrefetchControl: { allow: false },
    xDownloadOptions: true,
    xPermittedCrossDomainPolicies: { permittedPolicies: 'none' },
  });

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

  const heartbeat = setInterval(() => {
    broadcaster.heartbeat();
    wsConnectionsActive.set(broadcaster.clientCount);
    vehiclesTracked.set(store.count);
  }, HEARTBEAT_MS);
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

  app.get('/metrics', async (_request, reply) => {
    wsConnectionsActive.set(broadcaster.clientCount);
    vehiclesTracked.set(store.count);
    reply.header('Content-Type', metricsRegistry.contentType);
    return metricsRegistry.metrics();
  });

  return app;
}
