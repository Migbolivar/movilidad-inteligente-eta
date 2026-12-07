import Fastify from 'fastify';

export function buildApp() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
    },
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'movilidad-inteligente-eta-api',
    timestamp: new Date().toISOString(),
  }));

  return app;
}
