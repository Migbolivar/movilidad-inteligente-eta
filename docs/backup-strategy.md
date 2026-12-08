# Estrategia de Backup y Recuperación

## Resumen

Este documento describe la estrategia de backup para el proyecto **Movilidad Inteligente ETA**, cubriendo el estado de la aplicación, datos de rutas, configuración de infraestructura y procedimientos de restauración.

---

## 1. Clasificación de Datos

| Tipo de Dato | Clasificación | Ubicación | Frecuencia de Backup | Retención |
|--------------|---------------|-----------|---------------------|-----------|
| Estado de vehículos (memoria) | Efímero / Transitorio | RAM del backend | N/A (reconstruible) | N/A |
| Definiciones de rutas (JSON) | Crítico / Versionado | `data/routes/` (Git) | Cada commit | Permanente |
| Configuración de Railway/Netlify | Importante | Dashboard del proveedor | Automático (proveedor) | Según política del proveedor |
| Secrets / Variables de entorno | Crítico | Vault externo / Dashboard | Manual / Rotación programada | Permanente (auditoría) |
| Logs de aplicación | Operativo | STDOUT / Proveedor | Continuo (streaming) | 30 días (proveedor) |

---

## 2. Estado Efímero en Memoria (Backend)

### Naturaleza
El backend mantiene el estado de vehículos en memoria (`VehicleStore`). Este estado es **transitorio** y se reconstruye automáticamente:

- Los vehículos son simulados por el **GPS Simulator** (servicio independiente)
- El simulador emite telemetría periódicamente (cada 4s por defecto)
- Tras un reinicio, el simulador repuebla el estado en < 1 minuto

### Justificación para MVP
- **Costo**: Añadir persistencia (Redis, DB) añade complejidad operacional
- **RTO/RPO**: El simulador recupera el estado en segundos (RTO < 60s, RPO ≈ 0)
- **Consistencia**: No hay riesgo de "split-brain" ni datos corruptos

### Plan Futuro (Post-MVP)
- Migrar a **Redis** con TTL para persistencia ligera
- O usar **Valkey** (fork open-source de Redis) en Railway

---

## 3. Datos de Rutas Versionados en Git

### Ubicación
```
data/routes/
├── metro-demo-01.json
├── surface-demo-01.json
└── ... (archivos JSON de definición de rutas)
```

### Estrategia
- **Source of Truth**: Git repository (GitHub/GitLab)
- **Backup**: Incluido en cada `git push` (replicado en remoto)
- **Historial**: `git log` provee auditoría completa de cambios
- **Restauración**: `git checkout <commit> -- data/routes/`

### Validación
```bash
# Verificar integridad de archivos de rutas
npm run typecheck  # Valida esquemas TypeScript
# O manualmente:
node -e "require('./data/routes/metro-demo-01.json'); console.log('OK')"
```

---

## 4. Configuración de Infraestructura (Railway / Netlify)

### Railway (Backend + Simulador)
| Recurso | Backup Automático | Restauración |
|---------|-------------------|--------------|
| Variables de entorno | Snapshot en dashboard | Re-deploy con mismas vars |
| Configuración de servicio | GitOps (railway.toml) | `railway up` desde repo |
| Base de datos (si aplica) | Snapshots diarios (Railway) | Point-in-time recovery |
| Logs | Streaming a observabilidad | N/A (no restaurable) |

### Netlify (Frontend)
| Recurso | Backup Automático | Restauración |
|---------|-------------------|--------------|
| Build artifacts | Por deploy (retiene últimos) | Re-deploy desde commit |
| Variables de entorno | Dashboard / CLI | Re-aplicar en nuevo sitio |
| Headers / Redirects | `netlify.toml` + `public/_headers` | Incluido en build |
| Form submissions | Netlify dashboard (si habilitado) | Export CSV |

### Configuración como Código (GitOps)
Todos los archivos de configuración crítica están versionados:
```
├── railway.toml              # Config Railway (si existe)
├── netlify.toml              # Config Netlify
├── docker-compose.yml        # Config local / CI
├── Dockerfile.backend
├── Dockerfile.simulator
├── Dockerfile.frontend
├── frontend/public/_headers  # Security headers Netlify
└── .github/workflows/        # CI/CD (si existe)
```

---

## 5. Procedimientos de Restauración

### Escenario A: Re-deploy Completo (RTO ~ 5-10 min)
```bash
# 1. Clonar repositorio
git clone https://github.com/<org>/<repo>.git
cd <repo>

# 2. Instalar dependencias
npm ci

# 3. Build de todos los workspaces
npm run build

# 4. Desplegar a Railway (backend + simulador)
railway up --service backend
railway up --service simulator

# 5. Desplegar a Netlify (frontend)
netlify deploy --prod --dir=frontend/dist

# 6. Verificar healthchecks
curl https://<backend-url>/health
curl https://<frontend-url>/
```

### Escenario B: Restaurar Solo Datos de Rutas (RTO ~ 1 min)
```bash
# Desde commit específico
git checkout <commit-hash> -- data/routes/

# O desde rama principal
git checkout main -- data/routes/

# Reiniciar backend para recargar catálogo
railway service restart backend
```

### Escenario C: Rotación de Secrets (RTO ~ 2 min)
```bash
# 1. Generar nuevo secret (32+ chars)
openssl rand -base64 48 | tr -d '\n'

# 2. Actualizar en Railway (backend + simulator)
railway variables set TELEMETRY_HMAC_SECRET=<nuevo-secret> --service backend
railway variables set TELEMETRY_HMAC_SECRET=<nuevo-secret> --service simulator

# 3. Reiniciar servicios
railway service restart backend
railway service restart simulator

# 4. Verificar telemetría
curl -H "X-Signature: sha256=..." https://<backend>/api/telemetry
```

---

## 6. Métricas de Disponibilidad (SLO)

| Métrica | Objetivo (MVP) | Medición |
|---------|----------------|----------|
| **RTO** (Recovery Time Objective) | < 10 min | Tiempo desde incidente a servicio restaurado |
| **RPO** (Recovery Point Objective) | 0 (datos en Git) | Pérdida máxima de datos aceptable |
| **Disponibilidad** | 99.5% (excl. deploy) | Uptime mensual |
| **MTTR** (Mean Time To Recovery) | < 15 min | Promedio histórico |

---

## 7. Checklist de Validación Periódica

| Frecuencia | Acción | Responsable |
|------------|--------|-------------|
| **Semanal** | Verificar `git status` limpio en `main` | DevOps |
| **Mensual** | Test de restore completo en staging | DevOps |
| **Trimestral** | Revisar y rotar secrets (HMAC, API keys) | Security |
| **Por release** | Validar `railway.toml` / `netlify.toml` sincronizados | Release Manager |

---

## 8. Contactos y Escalamiento

- **Responsable Principal**: Team Lead / DevOps
- **Escalamiento**: CTO / Engineering Manager
- **Proveedores**: Railway Support, Netlify Support

---

## 9. Referencias

- [Railway Documentation - Environment Variables](https://docs.railway.app/develop/variables)
- [Netlify Documentation - Deploys](https://docs.netlify.com/site-deploys/overview/)
- [NIST SP 800-34 Rev. 1 - Contingency Planning](https://csrc.nist.gov/publications/detail/sp/800-34/rev-1/final)

---

*Documento versionado en Git. Última actualización: 2026-12-08*