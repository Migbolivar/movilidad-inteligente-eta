import { useEffect, useMemo, useState } from 'react';
import EtaPanel from './components/EtaPanel';
import FiltersBar, { type ModeFilter } from './components/FiltersBar';
import MapView from './components/MapView';
import StatusBadge from './components/StatusBadge';
import { fetchCatalog } from './lib/api';
import { config } from './lib/config';
import { buildRouteMetrics, estimateStopEtas, findNearestStop, findStopById } from './lib/eta';
import { useVehicleFeed } from './lib/use-vehicle-feed';
import { DEMO_ROUTES } from './data/demo-routes';
import type { Coordinates, RouteDefinition } from './lib/types';

const DEFAULT_POINT: Coordinates = { latitude: 10.5015, longitude: -66.9 };

export default function App() {
  const geolocationSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [routes, setRoutes] = useState<RouteDefinition[]>(DEMO_ROUTES);
  const [modeFilter, setModeFilter] = useState<ModeFilter>('ALL');
  const [disabledRouteIds, setDisabledRouteIds] = useState<ReadonlySet<string>>(new Set());
  const [userPoint, setUserPoint] = useState<Coordinates | null>(() =>
    geolocationSupported ? null : DEFAULT_POINT,
  );
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const [pickMode, setPickMode] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(() =>
    geolocationSupported
      ? null
      : 'Geolocalización no disponible: usa un punto del mapa o la posición de demostración.',
  );
  const [now, setNow] = useState(() => Date.now());

  const feed = useVehicleFeed({ routes });

  useEffect(() => {
    if (config.demoMode) {
      return;
    }
    let cancelled = false;
    fetchCatalog()
      .then((data) => {
        if (!cancelled && data.routes.length > 0) {
          setRoutes(data.routes);
        }
      })
      .catch(() => {
        // The feed hook escapes to demo mode when the backend is unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!geolocationSupported) {
      return;
    }
    let settled = false;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (settled) return;
        settled = true;
        setUserPoint({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocationNotice(null);
      },
      () => {
        if (settled) return;
        settled = true;
        setUserPoint(DEFAULT_POINT);
        setLocationNotice(
          'Permiso de ubicación denegado: elige un punto en el mapa o usa la posición de demostración.',
        );
      },
      { timeout: 8000, maximumAge: 30_000 },
    );
    const fallbackTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      setUserPoint(DEFAULT_POINT);
      setLocationNotice(
        'Sin respuesta del GPS: elige un punto en el mapa o usa la posición de demostración.',
      );
    }, 9000);
    return () => {
      settled = true;
      clearTimeout(fallbackTimer);
    };
  }, [geolocationSupported]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const filteredRoutes = useMemo(
    () =>
      routes.filter((route) => {
        if (modeFilter !== 'ALL' && route.mode !== modeFilter) {
          return false;
        }
        return !disabledRouteIds.has(route.id);
      }),
    [routes, modeFilter, disabledRouteIds],
  );

  const metricsByRoute = useMemo(() => buildRouteMetrics(filteredRoutes), [filteredRoutes]);

  const visibleVehicles = useMemo(() => {
    const visibleRouteIds = new Set(filteredRoutes.map((route) => route.id));
    return feed.positions.filter((position) => visibleRouteIds.has(position.routeId));
  }, [feed.positions, filteredRoutes]);

  const focus = useMemo(() => {
    if (focusedStopId) {
      const selected = findStopById(focusedStopId, metricsByRoute);
      if (selected) {
        return selected;
      }
    }
    if (userPoint) {
      return findNearestStop(userPoint, metricsByRoute);
    }
    return null;
  }, [focusedStopId, metricsByRoute, userPoint]);

  const etas = useMemo(() => {
    if (!focus) {
      return [];
    }
    return estimateStopEtas(focus.stopDistanceKm, focus.route, feed.positions, now);
  }, [focus, feed.positions, now]);

  const handleLocate = () => {
    if (!('geolocation' in navigator)) {
      setLocationNotice('Este navegador no soporta geolocalización; elige un punto en el mapa.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserPoint({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setFocusedStopId(null);
        setLocationNotice(null);
      },
      () => setLocationNotice('No se pudo obtener tu ubicación. Elige un punto en el mapa.'),
      { timeout: 8000, maximumAge: 30_000 },
    );
  };

  const handlePickPoint = (point: Coordinates) => {
    setUserPoint(point);
    setFocusedStopId(null);
    setPickMode(false);
    setLocationNotice(null);
  };

  const handleSelectStop = (stopId: string) => {
    setFocusedStopId((previous) => (previous === stopId ? null : stopId));
  };

  const handleToggleRoute = (routeId: string) => {
    setDisabledRouteIds((previous) => {
      const next = new Set(previous);
      if (next.has(routeId)) {
        next.delete(routeId);
      } else {
        next.add(routeId);
      }
      return next;
    });
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Movilidad Inteligente ETA, inicio">
          <span className="brand-mark" aria-hidden="true">
            M
          </span>
          <span>Movilidad Inteligente</span>
        </a>
        <StatusBadge status={feed.status} />
      </header>

      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">TRANSPORTE PÚBLICO · TIEMPO REAL</p>
        <h1 id="page-title">Tu próxima unidad, con un tiempo de llegada claro.</h1>
        <p className="intro-copy">
          Consulta Metro y transporte superficial, localiza tu parada más cercana y conoce el ETA de
          las próximas unidades mientras se mueven en el mapa.
        </p>
      </section>

      <section className="workspace" aria-label="Vista de transporte en vivo">
        <div className="map-card">
          <div className="map-toolbar">
            <button type="button" className="toolbar-button" onClick={handleLocate}>
              Usar mi ubicación
            </button>
            <button
              type="button"
              className={pickMode ? 'toolbar-button active' : 'toolbar-button'}
              onClick={() => setPickMode((previous) => !previous)}
              aria-pressed={pickMode}
            >
              Elegir punto en el mapa
            </button>
            <span className="map-hint">
              {pickMode
                ? 'Toca el mapa para fijar tu punto'
                : 'Toca una parada para ver su detalle'}
            </span>
          </div>
          {locationNotice && <p className="map-notice">{locationNotice}</p>}
          <MapView
            routes={filteredRoutes}
            vehicles={visibleVehicles}
            userPoint={userPoint}
            focusedStopId={focus?.stop.id ?? null}
            pickMode={pickMode}
            onPickPoint={handlePickPoint}
            onSelectStop={handleSelectStop}
          />
        </div>

        <div className="side-stack">
          <FiltersBar
            modeFilter={modeFilter}
            onModeChange={(mode) => {
              setModeFilter(mode);
              setFocusedStopId(null);
            }}
            routes={routes.filter((route) => modeFilter === 'ALL' || route.mode === modeFilter)}
            disabledRouteIds={disabledRouteIds}
            onToggleRoute={handleToggleRoute}
            vehicleCount={visibleVehicles.length}
          />
          <EtaPanel
            focus={focus}
            etas={etas}
            feedStatus={feed.status}
            lastUpdatedAt={feed.lastUpdatedAt}
          />
        </div>
      </section>

      <section className="capabilities" aria-labelledby="capabilities-title">
        <div>
          <p className="eyebrow">CÓMO FUNCIONA</p>
          <h2 id="capabilities-title">De tu ubicación al ETA de la próxima unidad</h2>
        </div>
        <ul>
          <li>Tu punto de referencia se obtiene del GPS o eligiéndolo en el mapa.</li>
          <li>La distancia a cada parada se mide con Haversine y se resalta la más cercana.</li>
          <li>Las unidades reportan posición cada pocos segundos por telemetría simulada.</li>
          <li>El ETA se estima sobre la geometría de la ruta, no en línea recta.</li>
          <li>Filtra por modo o ruta y toca cualquier parada para ver su detalle.</li>
        </ul>
      </section>
    </main>
  );
}
