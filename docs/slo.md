# SLOs — Movilidad Inteligente ETA

> Última actualización: 2026-03-13
> Servicio: Backend API (Railway) + Frontend PWA (Netlify) + GPS Simulator (Railway)

## Objetivos de Nivel de Servicio (SLO)

| SLI | SLO | Ventana | Notas |
|---|---:|---:|---|
| Availability (API + Frontend) | 99.5% | 30 días rolling | Medido por synthetic monitor externo |
| Latencia API (p95) | < 500 ms | 30 días rolling | Endpoints `/health`, `/api/routes`, `/api/nearest-stop` |
| Latencia Frontend (load) | < 3 s | 30 días rolling | LCP/TTFB desde synthetic browser/HTTP check |
| Error rate (5xx / total) | < 0.1% | 30 días rolling | Excluye 4xx esperados (validación) |

### Error budget

- 99.5% availability sobre 30 días = **~3h 39m** de downtime permitido/mes.
- Error rate budget: 0.1% de requests pueden fallar con 5xx.

## SLIs (cómo se miden)

- **Availability**: % de checks sintéticos exitosos (HTTP 2xx) / checks totales.
- **Latencia p95**: percentil 95 de `http_request_duration_seconds` (Prometheus) o latencia del monitor.
- **Error rate**: `rate(http_requests_total{status_code=~"5.."}[5m]) / rate(http_requests_total[5m])`.
- **Frontend load**: Web Vitals reportados en consola (`LCP`, `FCP`, `TTFB`, `CLS`, `INP`) + synthetic check.

## Monitores sintéticos recomendados (UptimeRobot)

Configurar 3 monitores HTTP(s):

1. **Frontend (PWA)**
   - URL: `https://<netlify-site>.netlify.app/`
   - Tipo: HTTP(s)
   - Intervalo: 5 min
   - Keyword opcional: `Movilidad` (o el título de la app)
   - Alerta: si no responde 200 en 2 checks consecutivos

2. **Backend /health**
   - URL: `https://<railway-backend>.up.railway.app/health`
   - Tipo: HTTP(s) / Keyword
   - Keyword: `"status":"ok"`
   - Intervalo: 5 min
   - Alerta: no 200 o keyword ausente

3. **Backend /metrics**
   - URL: `https://<railway-backend>.up.railway.app/metrics`
   - Tipo: HTTP(s) / Keyword
   - Keyword: `http_requests_total`
   - Intervalo: 5 min
   - Alerta: no 200 o keyword ausente

### Alertas

- Canal: email + Slack/Discord (según equipo).
- Escalamiento: warning tras 2 fallos, crítico tras 5 min continuos.
- Mantenimiento planificado: pausar monitores o anotar para no consumir error budget.

## Dashboards / Queries (Prometheus)

- Request rate: `sum(rate(http_requests_total[5m])) by (route, method)`
- Error rate: `sum(rate(http_requests_total{status_code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))`
- Latencia p95: `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[5m])) by (le, route))`
- WS activas: `ws_connections_active`
- Vehículos tracked: `vehicles_tracked`

## Operación

- Revisar SLOs mensualmente.
- Si se consume >50% del error budget en <15 días: congelar features y priorizar confiabilidad.
- Incidentes: registrar causa, duración, impacto en budget y acción correctiva.
