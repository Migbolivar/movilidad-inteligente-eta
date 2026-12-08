import { randomBytes } from 'node:crypto';

/**
 * W3C traceparent: version-format (00) - trace-id (32 hex) - parent-id/span-id (16 hex) - flags (2 hex)
 * https://www.w3.org/TR/trace-context/
 */
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

export interface TraceContext {
  traceparent: string;
  traceId: string;
  spanId: string;
}

function hex(bytes: number): string {
  return randomBytes(bytes).toString('hex');
}

export function createTraceparent(traceId = hex(16), parentId = hex(8), flags = '01'): string {
  return `00-${traceId}-${parentId}-${flags}`;
}

export function parseOrCreateTraceparent(header: unknown): TraceContext {
  if (typeof header === 'string') {
    const match = TRACEPARENT_RE.exec(header.trim().toLowerCase());
    if (match) {
      const [, traceId, , flags] = match;
      // create a new span id for this hop but keep the trace id
      const spanId = hex(8);
      return { traceparent: createTraceparent(traceId, spanId, flags), traceId, spanId };
    }
  }
  const traceId = hex(16);
  const spanId = hex(8);
  return { traceparent: createTraceparent(traceId, spanId, '01'), traceId, spanId };
}
