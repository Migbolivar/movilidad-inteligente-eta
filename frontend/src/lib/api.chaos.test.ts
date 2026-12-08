import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import nock from 'nock';
import { ApiUnavailableError, fetchCatalog, fetchVehicles } from './api';
import { config } from './config';

describe('api network chaos resilience', () => {
  const base = 'http://localhost:3001';
  const originalBase = config.apiBaseUrl;

  beforeEach(() => {
    (config as { apiBaseUrl: string }).apiBaseUrl = base;
    nock.disableNetConnect();
    nock.enableNetConnect(/^(127\.0\.0\.1|localhost|::1)/);
  });

  afterEach(() => {
    (config as { apiBaseUrl: string }).apiBaseUrl = originalBase;
    nock.cleanAll();
    nock.enableNetConnect();
  });

  it('surfaces 503 service outage as ApiUnavailableError', async () => {
    nock(base).get('/api/vehicles').reply(503, { error: 'unavailable' });

    await expect(fetchVehicles()).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('surfaces network timeout as ApiUnavailableError', async () => {
    nock(base).get('/api/routes').replyWithError(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }));

    await expect(fetchCatalog()).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('recovers on retry after a transient 503', async () => {
    const scope = nock(base)
      .get('/api/vehicles')
      .reply(503, { error: 'temporary' })
      .get('/api/vehicles')
      .reply(200, { vehicles: [], serverTime: '2026-01-01T00:00:00Z' });

    await expect(fetchVehicles()).rejects.toBeInstanceOf(ApiUnavailableError);
    await expect(fetchVehicles()).resolves.toEqual({ vehicles: [], serverTime: '2026-01-01T00:00:00Z' });
    expect(scope.isDone()).toBe(true);
  });
});
