import type { WebSocket } from '@fastify/websocket';
import type { VehiclePosition } from '../models/transport.js';

export type BroadcastMessage =
  | { type: 'snapshot'; vehicles: VehiclePosition[]; serverTime: string }
  | { type: 'positions'; vehicles: VehiclePosition[]; serverTime: string };

export interface Broadcaster {
  register: (socket: WebSocket) => void;
  broadcast: (message: BroadcastMessage) => void;
  /** Pings clients, terminating the ones that missed the previous pong. */
  heartbeat: () => void;
  close: () => void;
  readonly clientCount: number;
}

export const HEARTBEAT_MS = 25_000;

export function createBroadcaster(): Broadcaster {
  const clients = new Set<WebSocket>();
  const alive = new WeakSet<WebSocket>();

  const drop = (socket: WebSocket): void => {
    clients.delete(socket);
  };

  return {
    register(socket) {
      alive.add(socket);
      clients.add(socket);
      socket.on('pong', () => alive.add(socket));
      socket.on('close', () => drop(socket));
      socket.on('error', () => drop(socket));
    },
    broadcast(message) {
      const payload = JSON.stringify(message);
      for (const client of clients) {
        if (client.readyState === client.OPEN) {
          client.send(payload);
        }
      }
    },
    heartbeat() {
      for (const client of clients) {
        if (!alive.has(client)) {
          client.terminate();
          drop(client);
          continue;
        }
        alive.delete(client);
        client.ping();
      }
    },
    close() {
      for (const client of clients) {
        client.terminate();
      }
      clients.clear();
    },
    get clientCount() {
      return clients.size;
    },
  };
}
