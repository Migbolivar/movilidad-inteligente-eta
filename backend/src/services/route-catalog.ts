import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RouteDefinition } from '../models/transport.js';
import { buildPathMetrics, type PathMetrics } from './geo.js';

/** Resolves the directory that holds route definition files. */
export function resolveRoutesDir(): string {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    ...(process.env.ROUTES_DIR ? [resolve(process.env.ROUTES_DIR)] : []),
    resolve(process.cwd(), 'data', 'routes'),
    resolve(process.cwd(), '..', 'data', 'routes'),
    resolve(moduleDir, '..', '..', '..', 'data', 'routes'),
    resolve(moduleDir, '..', '..', '..', '..', 'data', 'routes'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `Route data directory not found. Set ROUTES_DIR or provide data/routes in one of: ${candidates.join(', ')}`,
    );
  }
  return found;
}

/** Loads and validates every *.json route file inside `dir`. */
export function loadRouteDefinitions(dir: string): RouteDefinition[] {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    throw new Error(`No route definition files found in ${dir}`);
  }
  return files.map((file) => {
    const raw = JSON.parse(readFileSync(join(dir, file), 'utf8')) as RouteDefinition;
    assertValidRoute(raw, file);
    return raw;
  });
}

function assertValidRoute(route: RouteDefinition, source: string): void {
  const required: Array<[keyof RouteDefinition, unknown]> = [
    ['id', route.id],
    ['name', route.name],
    ['mode', route.mode],
    ['direction', route.direction],
    ['color', route.color],
  ];
  for (const [key, value] of required) {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`Route file ${source}: missing or empty "${String(key)}"`);
    }
  }
  if (route.mode !== 'METRO' && route.mode !== 'SURFACE') {
    throw new Error(`Route file ${source}: unknown mode "${route.mode}"`);
  }
  if (!Array.isArray(route.path) || route.path.length < 2) {
    throw new Error(`Route file ${source}: "path" needs at least two vertices`);
  }
  if (!Array.isArray(route.stops) || route.stops.length === 0) {
    throw new Error(`Route file ${source}: "stops" needs at least one entry`);
  }
  for (const stop of route.stops) {
    if (typeof stop.id !== 'string' || typeof stop.name !== 'string') {
      throw new Error(`Route file ${source}: stop entries need "id" and "name"`);
    }
  }
}

/** In-memory catalog of route definitions with precomputed path metrics. */
export class RouteCatalog {
  private readonly routes = new Map<string, RouteDefinition>();
  private readonly metrics = new Map<string, PathMetrics>();

  constructor(routes: readonly RouteDefinition[]) {
    for (const route of routes) {
      if (this.routes.has(route.id)) {
        throw new Error(`Duplicate route id: ${route.id}`);
      }
      this.routes.set(route.id, route);
      this.metrics.set(route.id, buildPathMetrics(route.path));
    }
  }

  static loadFromDisk(): RouteCatalog {
    return new RouteCatalog(loadRouteDefinitions(resolveRoutesDir()));
  }

  list(): RouteDefinition[] {
    return [...this.routes.values()];
  }

  get(routeId: string): RouteDefinition | undefined {
    return this.routes.get(routeId);
  }

  metricsFor(routeId: string): PathMetrics | undefined {
    return this.metrics.get(routeId);
  }

  get size(): number {
    return this.routes.size;
  }
}
