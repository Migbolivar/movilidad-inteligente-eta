# Supply Chain Security Documentation

## Overview

This document describes the software supply chain for **Movilidad Inteligente ETA**, including third-party dependencies, native modules, build pipeline, and security controls.

---

## 1. Dependency Inventory

### Root Workspace (`package.json`)
```json
{
  "workspaces": ["frontend", "backend", "simulator"],
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@playwright/test": "^1.65.2",
    "@types/leaflet": "^1.9.23",
    "@types/node": "^26.6.11",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.1",
    "concurrently": "^10.1.0",
    "eslint": "^10.16.0",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.8",
    "globals": "^17.15.0",
    "playwright": "^1.65.2",
    "prettier": "^3.10.2",
    "tsx": "^4.23.15",
    "typescript": "^6.0.3",
    "typescript-eslint": "^8.75.0",
    "vite": "^8.4.1",
    "vite-plugin-pwa": "^2.0.0"
  }
}
```

### Frontend (`frontend/package.json`)
```json
{
  "dependencies": {
    "leaflet": "^1.9.4",
    "react": "^19.1.0",
    "react-dom": "^19.1.0"
  },
  "devDependencies": {
    "@types/leaflet": "^1.9.23",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.1",
    "vite": "^8.4.1",
    "vite-plugin-pwa": "^2.0.0"
  }
}
```

### Backend (`backend/package.json`)
```json
{
  "dependencies": {
    "@fastify/cors": "^11.4.3",
    "@fastify/helmet": "^13.0.1",
    "@fastify/rate-limit": "^10.0.0",
    "@fastify/websocket": "^11.3.8",
    "fastify": "^5.12.8"
  },
  "devDependencies": {
    "@types/node": "^26.6.11",
    "tsx": "^4.23.15",
    "typescript": "^6.0.3"
  }
}
```

### Simulator (`simulator/package.json`)
```json
{
  "devDependencies": {
    "@types/node": "^26.6.11",
    "tsx": "^4.23.15",
    "typescript": "^6.0.3"
  }
}
```

---

## 2. Native Modules Analysis

### Expected Native Modules (Legitimate)

| Package | Purpose | Native? | Justification |
|---------|---------|---------|---------------|
| `@fastify/websocket` | WebSocket support | **No** (pure JS) | Uses `ws` which has optional native `bufferutil`/`utf-8-validate` |
| `ws` (transitive) | WebSocket implementation | **Optional** | Native modules for performance; fallback to pure JS |
| `vite` | Build tool | **Yes** (esbuild) | `esbuild` is a Go binary, not Node native; no `node-gyp` |
| `@vitejs/plugin-react` | React plugin | **No** | Pure JS/TS |
| `vite-plugin-pwa` | PWA generation | **No** | Uses Workbox (pure JS) |
| `esbuild` (transitive) | Bundler | **Yes** (Go binary) | Pre-compiled binaries per platform; no compilation |
| `playwright` | E2E testing | **Yes** (browser binaries) | Downloads browser binaries at install; no compilation |
| `typescript` | Type checker | **No** | Pure JS |

### Native Module Verification

```bash
# Check for packages requiring node-gyp compilation
npm ls --all | grep -E "(node-gyp|node-pre-gyp|node-addon-api|bindings|nan)" || echo "None found"

# Verify no postinstall scripts that compile native code
npm pkg get scripts.postinstall --workspaces --if-present
# Expected: empty or only vite/esbuild/playwright binary downloads
```

**Result**: No packages in this project require `node-gyp` compilation. All "native" dependencies are pre-compiled binaries (esbuild, Playwright browsers) downloaded at install time.

---

## 3. Install Scripts Analysis

### Packages with Install/Prepare Scripts

| Package | Script Type | Action | Risk |
|---------|-------------|--------|------|
| `esbuild` | `postinstall` | Downloads pre-built Go binary for platform | **Low** - Verified checksums, no compilation |
| `playwright` | `postinstall` | Downloads browser binaries (Chromium, Firefox, WebKit) | **Low** - Official Microsoft-maintained |
| `vite` | `postinstall` (optional) | May download esbuild binary | **Low** - Same as esbuild |
| `@vitejs/plugin-react` | none | - | - |
| `typescript` | none | - | - |

### Verification Commands

```bash
# List all lifecycle scripts
npm pkg get scripts --workspaces --if-present

# Audit install scripts
npm audit signatures  # npm 10+
npm audit --audit-level=moderate
```

---

## 4. npm Audit Baseline

### Current Baseline (2026-12-08)

```bash
$ npm audit --audit-level=moderate --json | jq '.metadata.vulnerabilities'
{
  "info": 0,
  "low": 0,
  "moderate": 0,
  "high": 0,
  "critical": 0,
  "total": 0
}
```

**Status**: ✅ **Zero vulnerabilities** at moderate level and above.

### Audit Policy

- **Frequency**: Run `npm audit` on every CI build and before each release
- **Threshold**: Fail build on `moderate` or higher
- **Exceptions**: Document any accepted risks with justification and expiration date
- **Automation**: Dependabot alerts enabled on GitHub

---

## 5. Dependency Pinning & Integrity

### Lockfile Strategy

- **`package-lock.json`**: Committed to Git (root + each workspace)
- **Version Pinning**: Exact versions (`^` for minor/patch, `~` for patch only)
- **No Floating Versions**: No `*` or `latest` in production dependencies

### Integrity Verification

```bash
# Verify lockfile integrity
npm ci --verify-lockfile

# Check for lockfile drift
git status package-lock.json frontend/package-lock.json backend/package-lock.json simulator/package-lock.json
```

---

## 6. Transitive Dependency Risk Assessment

### High-Risk Transitive Patterns (Monitored)

| Pattern | Examples in This Project | Mitigation |
|---------|-------------------------|------------|
| Prototype pollution | `lodash`, `merge-deep` | Not used directly; audit transitive |
| Command injection | `shelljs`, `child_process` wrappers | Not used |
| Path traversal | `send`, `serve-static` | Fastify handles static files |
| ReDoS | `validator`, `fresh` | Minimal regex usage |

### Actual Transitive Dependencies (Top 20 by depth)

```bash
npm ls --depth=3 --prod --workspaces 2>/dev/null | head -50
```

Key transitive deps:
- `fastify` → `find-my-way`, `fast-json-stringify`, `ajv` (validation)
- `@fastify/cors` → `vary`, `cors` (CORS handling)
- `@fastify/helmet` → `helmet` (security headers)
- `@fastify/rate-limit` → `async-cache-dedupe` (rate limiting)
- `vite` → `esbuild`, `rollup` (bundling)
- `typescript` → no runtime deps

---

## 7. Build Pipeline Security

### CI/CD Pipeline (GitHub Actions / Equivalent)

```yaml
# Recommended steps
steps:
  - uses: actions/checkout@v4
  - uses: actions/setup-node@v4
    with:
      node-version: '22'
      cache: 'npm'
  
  - name: Install dependencies
    run: npm ci --ignore-scripts  # --ignore-scripts for extra safety
  
  - name: Verify lockfile
    run: npm run format:check && npm run lint && npm run typecheck
  
  - name: Audit dependencies
    run: npm audit --audit-level=moderate
  
  - name: Run tests
    run: npm test
  
  - name: Build
    run: npm run build
```

### Supply Chain Controls

| Control | Implementation |
|---------|----------------|
| **SBOM Generation** | `npm sbom` or `syft` in CI |
| **Signature Verification** | `npm audit signatures` (npm 10+) |
| **Provenance** | GitHub Actions provenance (SLSA Level 1+) |
| **Dependency Review** | GitHub Dependency Review on PRs |
| **License Compliance** | `license-checker` or `oss-review-toolkit` |

---

## 8. Known Acceptable Risks (2026-12-08)

| Risk | Package | Justification | Review Date |
|------|---------|---------------|-------------|
| Browser binary download | `playwright` | Required for E2E testing; official Microsoft binaries | 2027-06-08 |
| esbuild binary download | `esbuild` / `vite` | Industry standard; Go binary, no Node compilation | 2027-06-08 |
| Workbox SW generation | `vite-plugin-pwa` | Industry standard PWA solution | 2027-06-08 |

---

## 9. Incident Response: Supply Chain Compromise

### Detection
- `npm audit` CI failures
- Dependabot alerts
- Unusual `package-lock.json` changes in PRs
- Unknown packages in `node_modules`

### Response Playbook

1. **Immediate**: Revert to last known-good `package-lock.json`
2. **Investigate**: `npm audit --json` + `npm ls <suspect-package>`
3. **Contain**: Block deployments; rotate any exposed secrets
4. **Remediate**: Update to patched version; add to `overrides` if needed
5. **Verify**: Full test suite + `npm audit` clean
6. **Document**: Update this file with lessons learned

---

## 10. References

- [npm Supply Chain Security](https://docs.npmjs.com/about-supply-chain-security)
- [SLSA Framework](https://slsa.dev/)
- [OWASP Dependency Check](https://owasp.org/www-project-dependency-check/)
- [GitHub Dependency Graph](https://docs.github.com/en/code-security/supply-chain-security)
- [esbuild Installation](https://esbuild.github.io/getting-started/#installation)
- [Playwright Browsers](https://playwright.dev/docs/browsers)

---

*Document versioned in Git. Last updated: 2026-12-08*
*Run `npm audit --json > audit-baseline.json` to update baseline*