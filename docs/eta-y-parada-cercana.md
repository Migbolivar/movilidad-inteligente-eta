# Parada más cercana y cálculo del ETA

> Documento de diseño inicial. La lógica descrita se implementará y probará en una etapa posterior.

## Entrada

- Punto del usuario: `latitude`, `longitude`.
- Catálogo de paradas con modo, ruta y coordenadas.
- Última posición conocida de cada unidad, velocidad y progreso sobre su ruta.
- Duración prevista de las detenciones intermedias.

## Parada más cercana

Para dos coordenadas se utiliza la fórmula de Haversine:

```text
a = sin²(Δlat / 2) + cos(lat1) × cos(lat2) × sin²(Δlon / 2)
c = 2 × atan2(√a, √(1 − a))
distancia = radioTierra × c
```

Las coordenadas se convierten a radianes y se usa un radio terrestre medio de 6.371 km. La parada candidata es la de menor distancia entre las paradas permitidas por los filtros activos. El resultado incluirá la distancia para que la interfaz pueda explicar la selección.

## Progreso de una unidad

La distancia restante no se medirá en línea recta hasta la parada: se calculará sobre los segmentos pendientes de la geometría ordenada de la ruta. Esto evita subestimar el recorrido cuando la vía o el túnel cambia de dirección.

## ETA

Para cada unidad compatible con la parada y el sentido:

```text
tiempoRecorrido = distanciaRestante / velocidadEfectiva
ETA = tiempoRecorrido + detencionesIntermedias
```

La primera versión usará una velocidad efectiva acotada derivada de la telemetría simulada. Los valores extremos o obsoletos se descartarán y se mostrará un estado “sin estimación” cuando no haya datos suficientes. Se ordenarán las unidades por ETA y se devolverán como máximo las tres primeras.

## Actualización

Cada mensaje de telemetría actualizará posición y progreso, invalidará el ETA anterior y producirá una nueva estimación. La interfaz indicará la hora de la última actualización para no presentar datos obsoletos como si fueran actuales.

## Pruebas previstas

- Punto equidistante entre dos paradas con desempate determinista.
- Coordenadas válidas en los límites geográficos y entradas inválidas.
- Unidad antes y después de una parada.
- Distancia sobre ruta frente a distancia en línea recta.
- Velocidad cero durante una detención.
- Telemetría obsoleta o sin unidades disponibles.
- Orden y límite de tres resultados.
