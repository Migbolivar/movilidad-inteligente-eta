const env = import.meta.env;

const rawApiBase = env.VITE_API_URL ?? '';

export const config = {
  /** Base URL of the API; empty means same origin (useful behind a proxy). */
  apiBaseUrl: rawApiBase.replace(/\/+$/, ''),
  /** Explicit WebSocket URL; derived from the API base when absent. */
  wsUrl: env.VITE_WS_URL ? env.VITE_WS_URL.replace(/\/+$/, '') : null,
  /** When true, the PWA skips the backend entirely and simulates in client. */
  demoMode: env.VITE_DEMO_MODE === 'true',
} as const;

/** Derives the WebSocket endpoint from the configured API base URL. */
export function deriveWsUrl(): string {
  if (config.wsUrl) {
    return config.wsUrl.endsWith('/ws') ? config.wsUrl : `${config.wsUrl}/ws`;
  }
  const base = config.apiBaseUrl;
  if (base.startsWith('https://')) {
    return `wss://${base.slice('https://'.length)}/ws`;
  }
  if (base.startsWith('http://')) {
    return `ws://${base.slice('http://'.length)}/ws`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.host}/ws`;
}
