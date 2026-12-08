import { useEffect } from 'react';
import L from 'leaflet';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { Coordinates, RouteDefinition, VehiclePosition } from '../lib/types';

interface MapViewProps {
  routes: RouteDefinition[];
  vehicles: VehiclePosition[];
  userPoint: Coordinates | null;
  focusedStopId: string | null;
  pickMode: boolean;
  onPickPoint: (point: Coordinates) => void;
  onSelectStop: (stopId: string) => void;
}

const MAP_CENTER: [number, number] = [10.498, -66.9];

function FitRoutes({ routes }: { routes: RouteDefinition[] }) {
  const map = useMap();
  useEffect(() => {
    const points = routes.flatMap((route) =>
      route.path.map((point) => [point.latitude, point.longitude] as [number, number]),
    );
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28] });
    }
  }, [map, routes]);
  return null;
}

function ClickHandler({
  pickMode,
  onPickPoint,
}: {
  pickMode: boolean;
  onPickPoint: (point: Coordinates) => void;
}) {
  useMapEvents({
    click(event) {
      if (pickMode) {
        onPickPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      }
    },
  });
  return null;
}

export default function MapView({
  routes,
  vehicles,
  userPoint,
  focusedStopId,
  pickMode,
  onPickPoint,
  onSelectStop,
}: MapViewProps) {
  const colorByRoute = new Map(routes.map((route) => [route.id, route.color]));

  return (
    <MapContainer center={MAP_CENTER} zoom={14} className="map-canvas" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitRoutes routes={routes} />
      <ClickHandler pickMode={pickMode} onPickPoint={onPickPoint} />

      {routes.map((route) => (
        <Polyline
          key={route.id}
          positions={route.path.map(
            (point) => [point.latitude, point.longitude] as [number, number],
          )}
          pathOptions={{ color: route.color, weight: 5, opacity: 0.85 }}
        />
      ))}

      {routes.flatMap((route) =>
        route.stops.map((stop) => {
          const focused = stop.id === focusedStopId;
          return (
            <CircleMarker
              key={stop.id}
              center={[stop.latitude, stop.longitude]}
              radius={focused ? 9 : 6}
              pathOptions={{
                color: '#ffffff',
                weight: 3,
                fillColor: route.color,
                fillOpacity: 1,
                className: focused ? 'stop-pulse' : undefined,
              }}
              eventHandlers={{ click: () => onSelectStop(stop.id) }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                {stop.name}
              </Tooltip>
            </CircleMarker>
          );
        }),
      )}

      {vehicles.map((vehicle) => (
        <CircleMarker
          key={vehicle.vehicleId}
          center={[vehicle.latitude, vehicle.longitude]}
          radius={7}
          pathOptions={{
            color: '#ffffff',
            weight: 2.5,
            fillColor: colorByRoute.get(vehicle.routeId) ?? '#334155',
            fillOpacity: 1,
          }}
        >
          <Tooltip direction="top" offset={[0, -8]}>
            {vehicle.vehicleId} · {vehicle.speedKmh.toFixed(0)} km/h
          </Tooltip>
        </CircleMarker>
      ))}

      {userPoint && (
        <CircleMarker
          center={[userPoint.latitude, userPoint.longitude]}
          radius={7}
          pathOptions={{ color: '#ffffff', weight: 2.5, fillColor: '#2563eb', fillOpacity: 1 }}
        >
          <Tooltip direction="top" offset={[0, -8]}>
            Tu punto de referencia
          </Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
}
