# Movilidad Inteligente ETA

PWA para visualizar transporte público, localizar la parada más cercana y estimar la llegada de las próximas unidades mediante telemetría GPS simulada.

> **Estado:** MVP funcional en modo demo. El mapa, la simulación GPS, el canal WebSocket y el cálculo de ETA (Haversine + distancia sobre la geometría de la ruta) están implementados y verificados. Las rutas incluidas son ficticias y sirven como datos de demostración.

## Demo en vivo (Netlify)

La PWA se publica en Netlify y funciona sin backend gracias al **modo demo**: la simulación de vehículos corre en el propio navegador.

- URL de producción: <https://glittery-speculoos-1d43bd.netlify.app>
- Build: `npm ci --ignore-scripts && npm run build --workspace frontend`
- Publica: `frontend/dist`
- Variables de entorno del sitio: `VITE_DEMO_MODE=true` (demo), y cuando exista backend en la nube: `VITE_API_URL`, `VITE_WS_URL` con `VITE_DEMO_MODE=false`.

El backend y el simulador son procesos Node de larga duración (WebSocket + emisión periódica), por lo que se despliegan en un servicio distinto a Netlify (Render, Railway o Fly.io). La arquitectura de despliegue está descrita en [`docs/arquitectura.md`](docs/arquitectura.md).

## Arquitectura

Monorepo npm con tres componentes:

- **`frontend/`**: PWA con React, TypeScript, Vite, `vite-plugin-pwa` y Leaflet + OpenStreetMap. Calcula la parada más cercana y el ETA en el cliente a partir del catálogo de rutas y las posiciones recibidas por WebSocket (o simuladas en modo demo), lo que permite actualizaciones sub-segundo sin consultas extra.
- **`backend/`**: API Fastify + WebSocket. Sirve el catálogo (`GET /api/routes`), recibe telemetría validada (`POST /api/telemetry`), difunde posiciones por `WS /ws` y expone el cálculo autoritativo de parada cercana y ETA (`GET /api/nearest-stop`), verificado con pruebas.
- **`simulator/`**: proceso Node que reproduce las dos rutas (Metro y superficial) con velocidades variables, detenciones en paradas y retorno en los extremos, publicando posiciones al backend cada pocos segundos.

Los datos de rutas viven en `data/routes/*.json` y son la fuente única para backend, simulador y modo demo del frontend. No se requiere base de datos para el MVP.

Consulta [`docs/arquitectura.md`](docs/arquitectura.md) y [`docs/eta-y-parada-cercana.md`](docs/eta-y-parada-cercana.md) para el detalle técnico.

## Stack tecnológico

| Área         | Tecnología                                              |
| ------------ | ------------------------------------------------------- |
| Lenguaje     | TypeScript                                              |
| Frontend     | React, Vite, Leaflet, React-Leaflet, PWA, Vitest        |
| Backend      | Node.js, Fastify, `@fastify/websocket`, `@fastify/cors` |
| Tiempo real  | WebSocket (`/ws`) con reintentos y respaldo por sondeo  |
| Simulador    | Node.js con reproducción de ruta, detenciones y retorno |
| Geoespacial  | Haversine y proyección sobre la geometría de la ruta    |
| Ejecución    | npm workspaces, Docker Compose, Netlify (PWA)           |
| Metodología  | AI-DLC con OpenCode                                     |
| Verificación | ESLint, TypeScript, Node Test Runner, Vitest, Prettier  |

## Requisitos

- Node.js 22 o superior.
- npm 10 o superior.
- Opcional: Docker con Docker Compose para levantar todo en contenedores.

## Ejecutar localmente con npm

```bash
npm ci --ignore-scripts
npm run dev
```

Esto inicia los tres procesos:

- PWA: <http://localhost:5173>
- API: <http://localhost:3001>
- Health check: <http://localhost:3001/health>

El simulador publica telemetría cada 4 s y la PWA muestra el mapa con las unidades moviéndose, la parada más cercana y los ETA actualizándose en tiempo real.

También puedes ejecutar cada componente en una terminal independiente:

```bash
npm run dev:backend
npm run dev:simulator
npm run dev:frontend
```

## Ejecutar con Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

Las URLs publicadas son las mismas que en la ejecución local. `.env.example` solo contiene configuración no sensible; no añadas secretos a variables `VITE_*`, porque quedan expuestas en el navegador.

## Verificación

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run format:check
```

## API

| Método | Ruta                                                    | Descripción                                                     |
| ------ | ------------------------------------------------------- | --------------------------------------------------------------- |
| GET    | `/health`                                               | Estado del servicio, rutas cargadas y vehículos activos         |
| GET    | `/api/routes`                                           | Catálogo de rutas con geometría y paradas                       |
| GET    | `/api/routes/:routeId`                                  | Una ruta o `404`                                                |
| GET    | `/api/vehicles?routeId=&mode=`                          | Última posición conocida de las unidades                        |
| POST   | `/api/telemetry`                                        | Ingesta de posiciones validadas (simulador o fuente GPS real)   |
| GET    | `/api/nearest-stop?latitude=&longitude=&mode=&routeId=` | Parada más cercana (Haversine) + ETA de las próximas 3 unidades |
| WS     | `/ws`                                                   | `snapshot` al conectar y `positions` con cada telemetría        |

## Lógica de parada cercana y ETA

1. Se obtiene la ubicación del navegador o un punto manual elegido en el mapa.
2. Se calcula la distancia de Haversine entre ese punto y cada parada habilitada por los filtros.
3. Se selecciona la menor distancia (desempate determinista) y se consultan las unidades activas de esa ruta.
4. Para cada unidad se estima la distancia restante **sobre la geometría de la ruta** (no en línea recta), incluyendo detenciones intermedias.
5. El ETA combina tiempo de recorrido (velocidad efectiva acotada) y tiempo de parada; se recalcula con cada mensaje de telemetría. Telemetría obsoleta se marca como tal y la más antigua se descarta.

La especificación está en [`docs/eta-y-parada-cercana.md`](docs/eta-y-parada-cercana.md).

## AI-DLC

El proyecto está configurado para AI-DLC con OpenCode (`.aidlc/`, `.opencode/`, `aidlc/`, `AGENTS.md`, `opencode.json`).

```bash
aidlc doctor
```

## Estructura

```text
.
├── frontend/                 # PWA (mapa, ETA, filtros, modo demo)
├── backend/                  # API REST + WebSocket + cálculo geoespacial
├── simulator/                # Simulador GPS (2 rutas, ida y vuelta)
├── data/routes/              # Fuente única de rutas demo (JSON)
├── docs/                     # Arquitectura y especificación ETA
├── netlify.toml              # Configuración de despliegue de la PWA
├── docker-compose.yml
└── package.json              # Workspaces y scripts comunes
```

## Seguridad (alcance demo)

- No hay autenticación en la ingesta de telemetría ni en el canal WS: es una decisión explícita del MVP de demostración y se revisará al conectar fuentes GPS reales.
- `CORS_ORIGIN` vacío refleja cualquier origen (necesario para la demo pública); configúralo con la lista de orígenes permitidos antes de exponer datos reales.
- La ubicación del usuario se procesa solo en el navegador y no se envía ni persiste.
- No se colocan secretos en variables `VITE_*` ni en el repositorio.

## Alcance para la demo del reto

- [x] Mapa con rutas, paradas y unidades diferenciadas por modo y color.
- [x] Ubicación del usuario y selección manual de punto.
- [x] Parada más cercana resaltada y explicada.
- [x] ETA de las próximas 3 unidades, actualizado en tiempo real.
- [x] Actualización en tiempo real (WebSocket) con respaldo por sondeo.
- [x] Simulación de una ruta Metro y una superficial (servidor y en cliente).
- [x] Filtros por modo y ruta, y detalle de parada al tocarla.
- [ ] Recorrido de demostración y pitch de cinco minutos.
