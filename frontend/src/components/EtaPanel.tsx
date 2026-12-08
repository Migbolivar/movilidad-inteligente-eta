import type { FeedStatus, RouteDefinition, StopWithRoute, VehicleEta } from '../lib/types';

interface EtaPanelProps {
  focus: { stop: StopWithRoute; route: RouteDefinition; distanceKm: number | null } | null;
  etas: VehicleEta[];
  feedStatus: FeedStatus;
  lastUpdatedAt: string | null;
}

const MODE_LABEL: Record<RouteDefinition['mode'], string> = {
  METRO: 'Metro',
  SURFACE: 'Superficial',
};

const SOURCE_LABEL: Record<FeedStatus, string> = {
  live: 'tiempo real (WebSocket)',
  polling: 'sondeo periódico',
  demo: 'simulación local',
  connecting: 'conectando…',
  offline: 'sin conexión',
};

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

function formatEta(eta: VehicleEta): string {
  if (eta.etaMinutes === null) {
    return '—';
  }
  if (eta.etaMinutes === 0) {
    return 'En parada';
  }
  const minutes = Math.max(1, Math.round(eta.etaMinutes));
  return `${minutes}`;
}

function shortVehicleId(vehicleId: string): string {
  const parts = vehicleId.split('-');
  return parts.length >= 2 ? parts.slice(-2).join('-').toUpperCase() : vehicleId.toUpperCase();
}

export default function EtaPanel({ focus, etas, feedStatus, lastUpdatedAt }: EtaPanelProps) {
  if (!focus) {
    return (
      <section className="eta-panel" aria-labelledby="eta-title">
        <p className="panel-kicker">PRÓXIMAS LLEGADAS</p>
        <h2 id="eta-title">Sin punto de referencia</h2>
        <p className="panel-copy">
          Comparte tu ubicación o elige un punto en el mapa para encontrar tu parada más cercana.
        </p>
      </section>
    );
  }

  const updatedAt = lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString('es-VE') : null;

  return (
    <section className="eta-panel" aria-labelledby="eta-title">
      <p className="panel-kicker">PRÓXIMAS LLEGADAS</p>
      <h2 id="eta-title">{focus.stop.name}</h2>
      <p className="panel-copy">
        {focus.route.name} · {MODE_LABEL[focus.route.mode]}
        {focus.distanceKm !== null && <> · a {formatDistance(focus.distanceKm)}</>}
      </p>

      <div className="eta-list" aria-live="polite">
        {etas.length === 0 ? (
          <p className="eta-empty">Sin unidades activas en esta ruta por ahora.</p>
        ) : (
          etas.map((eta) => (
            <article key={eta.vehicleId} className={eta.stale ? 'eta-row stale' : 'eta-row'}>
              <span
                className="eta-route-dot"
                style={{ background: focus.route.color }}
                aria-hidden="true"
              />
              <div className="eta-main">
                <span className="eta-vehicle">{shortVehicleId(eta.vehicleId)}</span>
                <span className="eta-distance">
                  {formatDistance(eta.distanceRemainingKm)}
                  {eta.stale && ' · sin señal reciente'}
                </span>
              </div>
              <span className="eta-minutes">
                {formatEta(eta)}
                {eta.etaMinutes !== null && eta.etaMinutes > 0 && <small>min</small>}
              </span>
            </article>
          ))
        )}
      </div>

      <div className="legend" aria-label="Cómo leer el panel">
        <span>Máximo 3 unidades · se actualiza sola</span>
      </div>
      <p className="eta-updated">
        {updatedAt ? `Actualizado ${updatedAt}` : 'Esperando datos'} · fuente:{' '}
        {SOURCE_LABEL[feedStatus]}
      </p>
    </section>
  );
}
