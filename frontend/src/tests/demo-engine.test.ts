import { describe, expect, it } from 'vitest';
import { DemoEngine } from '../lib/demo-engine';
import { DEMO_ROUTES } from '../data/demo-routes';
import type { RouteDefinition } from '../lib/types';

/** Straight test route whose middle stop sits exactly at half the path. */
const STRAIGHT_ROUTE: RouteDefinition = {
  id: 'straight-test',
  name: 'Ruta recta de prueba',
  mode: 'SURFACE',
  direction: 'ESTE_OESTE',
  color: '#c66a16',
  stops: [
    { id: 'straight-a', name: 'A', latitude: 10.5, longitude: -66.9 },
    { id: 'straight-b', name: 'B', latitude: 10.5, longitude: -66.91 },
    { id: 'straight-c', name: 'C', latitude: 10.5, longitude: -66.92 },
  ],
  path: [
    { latitude: 10.5, longitude: -66.9 },
    { latitude: 10.5, longitude: -66.91 },
    { latitude: 10.5, longitude: -66.92 },
  ],
};

describe('DemoEngine', () => {
  it('emits one position per simulated vehicle with valid coordinates', () => {
    const engine = new DemoEngine(DEMO_ROUTES, { vehicleCountPerRoute: 2 });
    const positions = engine.currentPositions();
    expect(positions).toHaveLength(4);
    expect(new Set(positions.map((position) => position.vehicleId)).size).toBe(4);
    for (const position of positions) {
      expect(position.latitude).toBeGreaterThan(10.4);
      expect(position.latitude).toBeLessThan(10.6);
      expect(position.longitude).toBeGreaterThan(-67);
      expect(position.longitude).toBeLessThan(-66.8);
      expect(Number.isFinite(position.speedKmh)).toBe(true);
      expect(Number.isNaN(Date.parse(position.recordedAt))).toBe(false);
    }
  });

  it('moves vehicles over time', () => {
    const engine = new DemoEngine(DEMO_ROUTES, { vehicleCountPerRoute: 2, dwellSeconds: 0 });
    const before = engine.currentPositions();
    engine.tick(60);
    const after = engine.currentPositions();
    const moved = after.filter((position, index) => {
      const previous = before[index];
      if (!previous) return false;
      return (
        Math.abs(previous.latitude - position.latitude) +
          Math.abs(previous.longitude - position.longitude) >
        1e-6
      );
    });
    expect(moved.length).toBeGreaterThan(0);
  });

  it('holds vehicles at stops (speed 0)', () => {
    // vehicleCountPerRoute: 1 places the single vehicle exactly at the
    // middle stop, so the first tick must trigger the dwell.
    const engine = new DemoEngine([STRAIGHT_ROUTE], {
      vehicleCountPerRoute: 1,
      dwellSeconds: 30,
      speedRange: { min: 2, max: 2 },
    });
    engine.tick(2);
    const dwelling = engine
      .currentPositions()
      .find((position) => position.routeId === 'straight-test');
    expect(dwelling?.speedKmh).toBe(0);
  });

  it('turns around at the terminus', () => {
    const engine = new DemoEngine([STRAIGHT_ROUTE], {
      vehicleCountPerRoute: 1,
      dwellSeconds: 0,
      speedRange: { min: 36_000, max: 36_000 }, // 10 km per second: reaches the end at once
    });
    const initial = engine
      .currentPositions()
      .find((position) => position.routeId === 'straight-test');
    engine.tick(1); // clamps at the western terminus, flips direction
    const atEnd = engine
      .currentPositions()
      .find((position) => position.routeId === 'straight-test');
    engine.tick(1); // moves back east
    const turned = engine
      .currentPositions()
      .find((position) => position.routeId === 'straight-test');
    if (!initial || !atEnd || !turned) throw new Error('straight vehicle missing');
    expect(atEnd.longitude).toBeLessThan(initial.longitude); // went west past the midpoint
    expect(turned.longitude).toBeGreaterThan(atEnd.longitude); // and came back east
  });

  it('notifies subscribers on subscription and stops after unsubscribe', () => {
    const engine = new DemoEngine(DEMO_ROUTES, { vehicleCountPerRoute: 1 });
    const updates: number[] = [];
    const unsubscribe = engine.subscribe((positions) => updates.push(positions.length));
    expect(updates.length).toBe(1);
    unsubscribe();
    engine.tick(1);
    expect(updates.length).toBe(1);
  });
});
