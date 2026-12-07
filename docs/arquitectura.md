# Arquitectura de la solución

## Objetivo del MVP

Ofrecer una demo local reproducible que muestre el flujo: ubicación del usuario → parada más cercana → seguimiento de unidades → actualización del ETA.

## Componentes

### Frontend

PWA React/TypeScript construida con Vite. Su responsabilidad será renderizar rutas y posiciones, obtener la ubicación del usuario, permitir filtros y presentar el detalle de parada y los próximos ETA. Leaflet usará teselas de OpenStreetMap; no se requerirá una clave de mapas comercial.

### Backend

API Fastify/TypeScript. Mantendrá el catálogo de rutas y paradas, recibirá telemetría validada, conservará el estado reciente en memoria y difundirá actualizaciones a los clientes. El cálculo de parada cercana y ETA vivirá en servicios independientes de los controladores para poder probarlo sin red.

### Simulador

Proceso Node.js/TypeScript separado. Reproducirá `metro-demo-01` y `surface-demo-01` con posiciones periódicas, cambios de velocidad y detenciones. Separarlo evita que la API dependa de un reloj interno y permite demostrar el mismo contrato que usaría una fuente GPS real.

## Contratos iniciales

Los tipos base son `TransportMode`, `Coordinates`, `Stop` y `VehiclePosition`. Antes de implementar el canal de tiempo real se definirán los endpoints, los esquemas de entrada/salida y un formato de error común. Toda telemetría externa se validará en el límite de la API.

## Datos

El MVP usa archivos JSON versionados y estado en memoria. No hay autenticación ni datos personales almacenados. La ubicación del usuario se procesará en el navegador y no se persistirá. Si más adelante se añade persistencia o cuentas, esos cambios requerirán una revisión específica de privacidad y seguridad.

## Decisiones de simplicidad

- Un solo lenguaje en los tres componentes.
- Sin base de datos, microservicios adicionales ni servicios de mapas de pago para el MVP.
- Un lockfile npm en la raíz.
- Docker Compose como alternativa de ejecución, no como requisito para desarrollar.
- Cálculo geoespacial local con Haversine antes de considerar PostGIS.

## Verificación

La base incluye lint, TypeScript estricto, una prueba de humo de la API y builds por workspace. La integración continua puede conectarse posteriormente. Docker Compose se valida por separado en un entorno con Docker disponible.
