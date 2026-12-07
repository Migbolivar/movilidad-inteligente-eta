const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:3001';
const intervalMs = Number(process.env.EMIT_INTERVAL_MS ?? 5000);

console.info(
  JSON.stringify({
    status: 'ready',
    service: 'gps-simulator',
    backendUrl,
    message: 'Route playback will be implemented during AI-DLC development.',
  }),
);

const heartbeat = setInterval(() => {
  console.info(
    JSON.stringify({
      status: 'waiting-for-implementation',
      availableRoutes: ['metro-demo-01', 'surface-demo-01'],
    }),
  );
}, intervalMs);

function shutdown() {
  clearInterval(heartbeat);
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
