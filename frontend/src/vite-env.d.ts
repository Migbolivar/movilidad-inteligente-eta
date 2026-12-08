/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the API (no trailing slash). Empty = same origin. */
  readonly VITE_API_URL?: string;
  /** Explicit WebSocket endpoint; derived from VITE_API_URL when absent. */
  readonly VITE_WS_URL?: string;
  /** "true" forces client-side demo mode (no backend required). */
  readonly VITE_DEMO_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
