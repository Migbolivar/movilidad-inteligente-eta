# Arquitectura de la solución

## Objetivo del MVP

Ofrecer una demo local y pública reproducible que muestre el flujo: ubicación del usuario → parada más cercana → seguimiento de unidades → actualización del ETA en tiempo real.

## Componentes

### Frontend (PWA)

React/TypeScript construida con Vite. Renderiza rutas, paradas y unidades con Leaflet sobre teselas de OpenStreetMap (sin claves comerciales). Obtiene la ubicación del usuario (geolocalización o punto manual en el mapa), aplica filtros por modo/ruta y presenta el panel de próximas llegadas con detalle de parada.

**Dónde se calcula el ETA en la interfaz:** el frontend recibe el catálogo de rutas (`GET /api/routes`) y las posiciones por WebSocket (`WS /ws`) y recalcula la parada más cercana y los ETA localmente con la misma lógica especificada en [`eta-y-parada-cercana.md`](eta-y-parada-cercana.md). Esto permite actualizar el panel con cada mensaje (sub-segundo) y hacer que la PWA funcione sin backend en modo demo. El cálculo autoritativo equivalente vive en el backend (`GET /api/nearest-stop`) y está cubierto por pruebas; se expone para clientes externos y validación.

**Modo demo:** si `VITE_DEMO_MODE=true` o si el backend no responde (3 intentos de WebSocket fallidos + 2 sondeos fallidos), la PWA simula el movimiento de las unidades en el propio navegador (`src/lib/demo-engine.ts`) con las mismas rutas de `data/routes/`. El badge superior indica la fuente: `EN VIVO`, `EN VIVO · SONDEO`, `MODO DEMO`, `CONECTANDO…` o `SIN CONEXIÓN`.

### Backend (API)

Fastify/TypeScript. Responsabilidades:

- Catálogo de rutas cargado de `data/routes/*.json` con métricas precalculadas (distancias acumuladas de la polilínea).
- Ingesta de telemetría (`POST /api/telemetry`) con validación de esquema (coordenadas, velocidades, timestamps con tolerancia de reloj), rechazo de rutas desconocidas y descarte de entradas inválidas.
- Estado reciente en memoria por vehículo (última posición + progreso sobre la ruta); las entradas con más de 10 minutos se eliminan.
- Difusión en tiempo real: `WS /ws` envía un `snapshot` al conectar y un mensaje `positions` por cada lote de telemetría; heartbeat cada 25 s elimina clientes muertos.
- Cálculo geoespacial: Haversine para la parada más cercana (desempate determinista) y ETA sobre la geometría de la ruta.

### Simulador

Proceso Node/TypeScript separado que reproduce cada ruta con 2 unidades: velocidad variable (onda + rango por modo), detención en paradas y retorno en los extremos (ida y vuelta). Publica posiciones al backend cada `EMIT_INTERVAL_MS` (4 s por defecto). Si el backend no está disponible, reintenta sin detenerse y lo reporta en su log. Separarlo de la API permite demostrar el mismo contrato que usaría una fuente GPS real.

## Despliegue

| Pieza             | Dónde                                    | Motivo                                    |
| ----------------- | ---------------------------------------- | ----------------------------------------- |
| PWA (`frontend/`) | Netlify                                  | Sitio estático + CDN, HTTPS e instalable  |
| API (`backend/`)  | Render / Railway / Fly (proceso Node)    | WebSocket persistente y estado en memoria |
| Simulador         | Mismo servicio que la API u otro proceso | Emisión periódica de telemetría           |

Configuración de Netlify en `netlify.toml` (build desde la raíz del monorepo, public `frontend/dist`, redirect SPA). Variables de entorno del sitio: `VITE_DEMO_MODE`, `VITE_API_URL`, `VITE_WS_URL`. El canal WebSocket requiere `wss://` (HTTPS obligatorio para geolocalización y service worker; Netlify lo garantiza).

## Contratos

Los tipos compartidos están en `backend/src/models/transport.ts` y su espejo en `frontend/src/lib/types.ts` (duplicación deliberada: la PWA debe compilar y operar sin el backend). Endpoints documentados en el README. Mensajes WS: `{ type: 'snapshot' | 'positions', vehicles, serverTime }`.

## Datos

JSON versionados en `data/routes/` y estado en memoria. No hay autenticación ni datos personales almacenados; la ubicación del usuario se procesa en el navegador y no se envía al backend (solo se usa para calcular la parada cercana del lado del cliente).

## Decisiones de simplicidad y seguridad (alcance demo)

- Un solo lenguaje en los tres componentes; sin base de datos ni servicios de mapas de pago.
- Un lockfile npm en la raíz; Docker Compose como alternativa de ejecución.
- **CORS**: `CORS_ORIGIN` vacío refleja cualquier origen para que la demo pública funcione sin configuración; antes de exponer datos reales debe fijarse a la lista de orígenes.
- **Telemetría y WS sin autenticación**: deliberado en el MVP; al conectar fuentes GPS reales se añadirá un token compartido o firma de mensajes.
- **Geolocalización**: solo en cliente; si el permiso se deniega, la app ofrece punto manual y un punto de demostración por defecto para que la demo nunca quede vacía.
- La integración continua (GitHub Actions) se reintroducirá cuando el token tenga el scope `workflow` (`gh auth refresh -s workflow`).

## Verificación

- Backend: pruebas con Node Test Runner (Haversine, proyección sobre ruta, ETA con velocidad/dwell/stale, tienda de vehículos, API REST con validación).
- Frontend: pruebas con Vitest (geolibras, ETA, motor de demo) + TypeScript estricto + ESLint + build.
- Docker Compose se valida por separado en un entorno con Docker disponible.
