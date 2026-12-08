function randomHex(bytes: number): string {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createTraceparent(): string {
  // W3C traceparent: version-traceId-spanId-flags
  return `00-${randomHex(16)}-${randomHex(8)}-01`;
}

export function traceHeaders(): Record<string, string> {
  return { traceparent: createTraceparent() };
}
