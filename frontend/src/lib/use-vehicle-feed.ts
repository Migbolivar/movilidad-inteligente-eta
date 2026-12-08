import { useEffect, useRef, useState } from 'react';
import { config, deriveWsUrl } from './config';
import { fetchVehicles } from './api';
import { DemoEngine } from './demo-engine';
import type { FeedStatus, RouteDefinition, VehiclePosition } from './types';

export interface VehicleFeed {
  status: FeedStatus;
  positions: VehiclePosition[];
  lastUpdatedAt: string | null;
}

interface UseVehicleFeedArgs {
  routes: readonly RouteDefinition[];
}

const MAX_WS_ATTEMPTS = 3;
const POLL_INTERVAL_MS = 5000;
const MAX_POLL_FAILURES = 2;

/**
 * Single source of vehicle positions for the UI: WebSocket when a backend is
 * reachable (with polling fallback), or the in-client demo engine otherwise.
 */
export function useVehicleFeed({ routes }: UseVehicleFeedArgs): VehicleFeed {
  const [demoActive, setDemoActive] = useState(() => config.demoMode);
  const [state, setState] = useState<VehicleFeed>({
    status: config.demoMode ? 'demo' : 'connecting',
    positions: [],
    lastUpdatedAt: null,
  });

  const routesRef = useRef(routes);
  useEffect(() => {
    routesRef.current = routes;
  }, [routes]);

  useEffect(() => {
    if (demoActive) {
      const engine = new DemoEngine(routesRef.current);
      const unsubscribe = engine.subscribe((positions) => {
        setState({ status: 'demo', positions, lastUpdatedAt: new Date().toISOString() });
      });
      engine.start();
      return () => {
        unsubscribe();
        engine.stop();
      };
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let pollFailures = 0;

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = () => {
      if (pollTimer || disposed) {
        return;
      }
      setState((previous) => ({ ...previous, status: 'polling' }));
      pollTimer = setInterval(() => {
        void fetchVehicles()
          .then((data) => {
            if (disposed) return;
            pollFailures = 0;
            setState({
              status: 'polling',
              positions: data.vehicles,
              lastUpdatedAt: data.serverTime,
            });
          })
          .catch(() => {
            if (disposed) return;
            pollFailures += 1;
            if (pollFailures >= MAX_POLL_FAILURES) {
              // No backend reachable: escape to the in-client demo engine.
              setDemoActive(true);
            } else {
              setState((previous) => ({ ...previous, status: 'offline' }));
            }
          });
      }, POLL_INTERVAL_MS);
    };

    const connect = () => {
      if (disposed) {
        return;
      }
      attempts += 1;
      try {
        socket = new WebSocket(deriveWsUrl());
      } catch {
        reconnectTimer = setTimeout(() => {
          if (attempts >= MAX_WS_ATTEMPTS) {
            startPolling();
          } else {
            connect();
          }
        }, 1000 * attempts);
        return;
      }

      socket.onopen = () => {
        if (disposed) return;
        attempts = 0;
        stopPolling();
        setState((previous) => ({ ...previous, status: 'live' }));
        void fetchVehicles()
          .then((data) => {
            if (disposed || socket?.readyState !== WebSocket.OPEN) return;
            setState({ status: 'live', positions: data.vehicles, lastUpdatedAt: data.serverTime });
          })
          .catch(() => undefined);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const message = JSON.parse(event.data as string) as {
            type: string;
            vehicles?: VehiclePosition[];
            serverTime?: string;
          };
          if ((message.type === 'snapshot' || message.type === 'positions') && message.vehicles) {
            setState((previous) => {
              const byId = new Map(
                previous.positions.map((position) => [position.vehicleId, position]),
              );
              for (const position of message.vehicles ?? []) {
                byId.set(position.vehicleId, position);
              }
              return {
                status: 'live',
                positions: [...byId.values()],
                lastUpdatedAt: message.serverTime ?? new Date().toISOString(),
              };
            });
          }
        } catch {
          // Ignore malformed frames; the next message will resync.
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        if (disposed) return;
        reconnectTimer = setTimeout(() => {
          if (attempts >= MAX_WS_ATTEMPTS) {
            startPolling();
          } else {
            connect();
          }
        }, 1000 * attempts);
      };
    };

    connect();

    return () => {
      disposed = true;
      stopPolling();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, [demoActive]);

  return state;
}
