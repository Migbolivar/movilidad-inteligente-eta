import type { TransportMode, RouteDefinition } from '../lib/types';

export type ModeFilter = 'ALL' | TransportMode;

interface FiltersBarProps {
  modeFilter: ModeFilter;
  onModeChange: (mode: ModeFilter) => void;
  routes: RouteDefinition[];
  disabledRouteIds: ReadonlySet<string>;
  onToggleRoute: (routeId: string) => void;
  vehicleCount: number;
}

const MODE_OPTIONS: Array<{ value: ModeFilter; label: string }> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'METRO', label: 'Metro' },
  { value: 'SURFACE', label: 'Superficial' },
];

export default function FiltersBar({
  modeFilter,
  onModeChange,
  routes,
  disabledRouteIds,
  onToggleRoute,
  vehicleCount,
}: FiltersBarProps) {
  return (
    <section className="filters-bar" aria-label="Filtros de transporte">
      <div className="chip-row" role="group" aria-label="Filtrar por modo">
        {MODE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={modeFilter === option.value ? 'chip active' : 'chip'}
            onClick={() => onModeChange(option.value)}
          >
            {option.label}
          </button>
        ))}
        <span className="chip-meta">{vehicleCount} unidades</span>
      </div>

      <div className="chip-row" role="group" aria-label="Mostrar u ocultar rutas">
        {routes.map((route) => {
          const disabled = disabledRouteIds.has(route.id);
          return (
            <button
              key={route.id}
              type="button"
              className={disabled ? 'chip route-chip off' : 'chip route-chip'}
              onClick={() => onToggleRoute(route.id)}
              aria-pressed={!disabled}
            >
              <span className="chip-dot" style={{ background: route.color }} aria-hidden="true" />
              {route.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}
