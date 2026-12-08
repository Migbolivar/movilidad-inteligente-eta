import client from 'prom-client';

export const metricsRegistry = new client.Registry();

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

export const httpRequestSizeBytes = new client.Histogram({
  name: 'http_request_size_bytes',
  help: 'HTTP request size in bytes',
  labelNames: ['method', 'route'] as const,
  buckets: [50, 100, 250, 500, 1000, 5000, 10000],
  registers: [metricsRegistry],
});

export const httpResponseSizeBytes = new client.Histogram({
  name: 'http_response_size_bytes',
  help: 'HTTP response size in bytes',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [50, 100, 250, 500, 1000, 5000, 10000, 50000],
  registers: [metricsRegistry],
});

export const wsConnectionsActive = new client.Gauge({
  name: 'ws_connections_active',
  help: 'Number of active WebSocket connections',
  registers: [metricsRegistry],
});

export const vehiclesTracked = new client.Gauge({
  name: 'vehicles_tracked',
  help: 'Number of vehicles currently tracked',
  registers: [metricsRegistry],
});

export function normalizeRoute(url: string): string {
  // collapse ids to reduce cardinality
  return url
    .replace(/\/api\/routes\/[^/?#]+/, '/api/routes/:routeId')
    .replace(/[?#].*$/, '');
}
