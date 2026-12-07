# Movilidad Inteligente ETA

Base de una aplicación web progresiva (PWA) para visualizar transporte público, localizar la parada más cercana y estimar la llegada de las próximas unidades mediante telemetría GPS simulada.

> **Estado actual:** esqueleto inicial ejecutable. El mapa interactivo, la emisión GPS, la actualización en tiempo real y el cálculo de ETA se desarrollarán en las siguientes etapas de AI-DLC. Las rutas incluidas son ficticias y solo sirven como datos de demostración.

## Arquitectura

El repositorio usa un monorepo npm con tres componentes:

- **`frontend/`**: PWA con React, TypeScript, Vite y `vite-plugin-pwa`. Leaflet y OpenStreetMap serán la base del mapa.
- **`backend/`**: API con Fastify y TypeScript. Actualmente expone `GET /health`; albergará los cálculos geoespaciales y el canal de tiempo real.
- **`simulator/`**: proceso Node.js que reproducirá una ruta de Metro y una de transporte superficial, con velocidades variables y detenciones.

Los componentes comparten un único `package-lock.json`. No se requiere base de datos para el MVP: las rutas y paradas iniciales viven en JSON. PostGIS queda como una posible evolución, no como una dependencia actual.

Consulta [`docs/arquitectura.md`](docs/arquitectura.md) para más detalle.

## Stack tecnológico

| Área                      | Tecnología                                                |
| ------------------------- | --------------------------------------------------------- |
| Lenguaje                  | TypeScript                                                |
| Frontend                  | React, Vite, Leaflet, React-Leaflet, PWA                  |
| Backend                   | Node.js, Fastify                                          |
| Tiempo real (planificado) | WebSocket                                                 |
| Simulador                 | Node.js                                                   |
| Geoespacial               | Fórmula de Haversine y seguimiento de progreso sobre ruta |
| Ejecución                 | npm workspaces, Docker Compose                            |
| Metodología               | AI-DLC con OpenCode                                       |
| Verificación              | ESLint, TypeScript, Node Test Runner                      |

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

El simulador inicia en modo de espera; todavía no publica telemetría.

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

## Lógica prevista para parada cercana y ETA

1. Se obtiene la ubicación del navegador o un punto manual elegido en el mapa.
2. Se calcula la distancia de Haversine entre ese punto y cada parada habilitada.
3. Se selecciona la menor distancia y se consultan las unidades que siguen activas en esa ruta y sentido.
4. Para cada una de las próximas tres unidades se estima la distancia restante sobre la geometría de la ruta, incluyendo detenciones conocidas.
5. El ETA combina tiempo de recorrido y tiempo de parada; se recalcula con cada mensaje de telemetría.

La especificación inicial está en [`docs/eta-y-parada-cercana.md`](docs/eta-y-parada-cercana.md). Estas reglas aún no están implementadas.

## AI-DLC

El proyecto ya está configurado para AI-DLC con OpenCode. Los archivos `.aidlc/`, `.opencode/`, `aidlc/`, `AGENTS.md` y `opencode.json` forman parte de esa configuración.

```bash
aidlc doctor
```

Para iniciar el siguiente trabajo, abre OpenCode en esta carpeta y usa `/aidlc` seguido de la tarea. AI-DLC propondrá los pasos y solicitará aprobación antes de avanzar.

## Estructura

```text
.
├── frontend/                 # PWA
├── backend/                  # API, ETA y tiempo real
├── simulator/                # Telemetría y rutas demo
├── docs/                     # Decisiones técnicas
├── .aidlc/                   # Integración AI-DLC para OpenCode
├── aidlc/                    # Espacio de trabajo AI-DLC
├── docker-compose.yml
└── package.json              # Workspaces y scripts comunes
```

## Alcance para la demo del reto

- [ ] Mapa con rutas, paradas y unidades diferenciadas por modo y sentido.
- [ ] Ubicación del usuario y selección manual de punto.
- [ ] Parada más cercana resaltada.
- [ ] ETA de las próximas 2–3 unidades.
- [ ] Actualización periódica o en tiempo real.
- [ ] Simulación de una ruta Metro y una superficial.
- [ ] Filtros por modo y ruta, y detalle de parada.
- [ ] Recorrido de demostración y pitch de cinco minutos.
