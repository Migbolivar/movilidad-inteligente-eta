import type { FeedStatus } from '../lib/types';

const LABEL: Record<FeedStatus, string> = {
  live: 'EN VIVO',
  polling: 'EN VIVO · SONDEO',
  demo: 'MODO DEMO',
  connecting: 'CONECTANDO…',
  offline: 'SIN CONEXIÓN',
};

export default function StatusBadge({ status }: { status: FeedStatus }) {
  return <span className={`status-badge status-badge--${status}`}>{LABEL[status]}</span>;
}
