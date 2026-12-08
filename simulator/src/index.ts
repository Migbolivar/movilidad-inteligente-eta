import { createHmac, randomBytes } from 'node:crypto';
import { RoutePlayer, loadRouteDefinitions, resolveRoutesDir } from './route-player.js';

function createTraceparent(): string {
  return `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-01`;
}

const backendUrl = (process.env.BACKEND_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
const rawInterval = Number(process.env.EMIT_INTERVAL_MS ?? 4000);
const intervalMs = Number.isFinite(rawInterval)
  ? Math.min(60_000, Math.max(1000, rawInterval))
  : 4000;

const hmacSecretRaw = process.env.TELEMETRY_HMAC_SECRET;
if (!hmacSecretRaw || hmacSecretRaw.length < 32) {
  console.error(
    JSON.stringify({
      status: 'fatal',
      service: 'gps-simulator',
      message: 'TELEMETRY_HMAC_SECRET must be set and at least 32 characters long',
    }),
  );
  process.exit(1);
}
const hmacSecret: string = hmacSecretRaw;

const simulatorAuthTokenRaw = process.env.SIMULATOR_AUTH_TOKEN;
if (!simulatorAuthTokenRaw || simulatorAuthTokenRaw.length < 32) {
  console.error(
    JSON.stringify({
      status: 'fatal',
      service: 'gps-simulator',
      message: 'SIMULATOR_AUTH_TOKEN must be set and at least 32 characters long',
    }),
  );
  process.exit(1);
}
const simulatorAuthToken: string = simulatorAuthTokenRaw;

function signPayload(payload: string): string {
  return `sha256=${createHmac('sha256', hmacSecret).update(payload).digest('hex')}`;
}

let players: RoutePlayer[];
try {
  const routes = loadRouteDefinitions(resolveRoutesDir());
  players = routes.map((route) => new RoutePlayer(route, { vehicleCount: 2 }));
} catch (error) {
  console.error(
    JSON.stringify({
      status: 'fatal',
      service: 'gps-simulator',
      message: error instanceof Error ? error.message : 'Unknown startup error',
    }),
  );
  process.exit(1);
}

let consecutiveFailures = 0;
let acceptedTotal = 0;

async function emit(): Promise<void> {
  if (!players) {
    return;
  }
  for (const player of players) {
    player.tick(intervalMs / 1000);
  }
  const positions = players.flatMap((player) => player.currentPositions(new Date()));
  const payload = JSON.stringify({ positions });
  const signature = signPayload(payload);

  try {
    const response = await fetch(`${backendUrl}/api/telemetry`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': signature,
        'x-simulator-token': simulatorAuthToken,
        traceparent: createTraceparent(),
      },
      body: payload,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const result = (await response.json()) as { accepted?: number };
    acceptedTotal += result.accepted ?? positions.length;
    if (consecutiveFailures > 0) {
      console.info(JSON.stringify({ status: 'reconnected', service: 'gps-simulator', backendUrl }));
    }
    consecutiveFailures = 0;
  } catch (error) {
    consecutiveFailures += 1;
    if (consecutiveFailures === 1 || consecutiveFailures % 10 === 0) {
      console.warn(
        JSON.stringify({
          status: 'backend-unreachable',
          service: 'gps-simulator',
          backendUrl,
          consecutiveFailures,
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
      );
    }
  }
}

console.info(
  JSON.stringify({
    status: 'ready',
    service: 'gps-simulator',
    backendUrl,
    emitIntervalMs: intervalMs,
    routes: players.map((player) => ({
      id: player.id,
      vehicles: player.currentPositions().length,
    })),
  }),
);

void emit();
const timer = setInterval(() => void emit(), intervalMs);

function shutdown(): void {
  clearInterval(timer);
  console.info(JSON.stringify({ status: 'stopped', service: 'gps-simulator', acceptedTotal }));
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
