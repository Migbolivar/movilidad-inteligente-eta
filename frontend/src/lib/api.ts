import { config } from './config';
import { traceHeaders } from './trace';
import type { RouteDefinition, VehiclePosition } from './types';

export class ApiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiUnavailableError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      headers: {
        accept: 'application/json',
        ...traceHeaders(),
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    throw new ApiUnavailableError(error instanceof Error ? error.message : 'network error');
  }
  if (!response.ok) {
    throw new ApiUnavailableError(`HTTP ${response.status} on ${path}`);
  }
  return (await response.json()) as T;
}

export function fetchCatalog(): Promise<{ routes: RouteDefinition[]; count: number }> {
  return request('/api/routes');
}

export function fetchVehicles(): Promise<{ vehicles: VehiclePosition[]; serverTime: string }> {
  return request('/api/vehicles');
}
