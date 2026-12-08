import nock from 'nock';

// Prevent accidental external HTTP calls in unit/integration tests.
// Allow localhost so Fastify's injected/listening test servers keep working.
nock.disableNetConnect();
nock.enableNetConnect((host) => /(^|\.)(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) || host.startsWith('127.0.0.1:') || host.startsWith('localhost:') || host === '::1');
