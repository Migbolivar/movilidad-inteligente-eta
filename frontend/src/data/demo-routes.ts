import metroDemo01 from '../../../data/routes/metro-demo-01.json';
import surfaceDemo01 from '../../../data/routes/surface-demo-01.json';
import type { RouteDefinition } from '../lib/types';

/**
 * Demo routes bundled with the PWA so demo mode works with zero backend.
 * The canonical source lives in /data/routes (same files the simulator and
 * the backend load).
 */
export const DEMO_ROUTES: RouteDefinition[] = [
  metroDemo01,
  surfaceDemo01,
] as unknown as RouteDefinition[];
