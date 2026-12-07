const capabilities = [
  'Mapa interactivo con rutas, paradas y unidades',
  'Detección de la parada más cercana',
  'ETA actualizado para las próximas unidades',
  'Telemetría GPS simulada para la demostración',
];

export default function App() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Movilidad Inteligente ETA, inicio">
          <span className="brand-mark" aria-hidden="true">
            M
          </span>
          <span>Movilidad Inteligente</span>
        </a>
        <span className="status-badge">Base del proyecto</span>
      </header>

      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">TRANSPORTE PÚBLICO · TIEMPO REAL</p>
        <h1 id="page-title">Tu próxima unidad, con un tiempo de llegada claro.</h1>
        <p className="intro-copy">
          Una PWA para consultar Metro y transporte superficial, localizar la parada más cercana y
          conocer el ETA de las próximas unidades.
        </p>
      </section>

      <section className="workspace" aria-label="Vista preliminar del producto">
        <div
          className="map-placeholder"
          role="img"
          aria-label="Área reservada para el mapa interactivo"
        >
          <div className="map-grid" aria-hidden="true">
            <span className="route-line" />
            <span className="stop stop-one" />
            <span className="stop stop-two" />
            <span className="stop stop-three" />
          </div>
          <div className="map-message">
            <span className="map-label">MAPA INTERACTIVO</span>
            <strong>La vista geoespacial se integrará aquí</strong>
            <span>OpenStreetMap + Leaflet</span>
          </div>
        </div>

        <aside className="eta-panel" aria-labelledby="eta-title">
          <p className="panel-kicker">PRÓXIMAS LLEGADAS</p>
          <h2 id="eta-title">Parada por determinar</h2>
          <p className="panel-copy">
            La geolocalización y el cálculo dinámico del ETA se implementarán durante las siguientes
            etapas de AI-DLC.
          </p>
          <div className="eta-placeholder" aria-live="polite">
            <span className="eta-value">—</span>
            <span>minutos</span>
          </div>
          <div className="legend" aria-label="Tipos de transporte">
            <span>
              <i className="legend-dot metro" />
              Metro
            </span>
            <span>
              <i className="legend-dot surface" />
              Superficial
            </span>
          </div>
        </aside>
      </section>

      <section className="capabilities" aria-labelledby="capabilities-title">
        <div>
          <p className="eyebrow">ALCANCE DEL MVP</p>
          <h2 id="capabilities-title">Una base lista para desarrollar el reto</h2>
        </div>
        <ul>
          {capabilities.map((capability) => (
            <li key={capability}>{capability}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
