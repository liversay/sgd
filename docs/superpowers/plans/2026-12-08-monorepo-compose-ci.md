# Monorepo, Docker Compose y CI — Plan de implementación (issue #14)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Un esqueleto que funciona de punta a punta (navegador → API → PostgreSQL), con pruebas en los cuatro niveles, Docker Compose y CI.

**Architecture:** Monorepo pnpm con `apps/api` (Hono, Clean Architecture), `apps/web` (React SPA) y `packages/shared` (Zod). La única funcionalidad es `GET /api/v1/salud` y la página que la muestra.

**Tech Stack:** Node 22, pnpm 12, TypeScript ~6.0, Hono 5, Drizzle 0.45 + `pg`, Zod 4, Vite 8, React 19, Tailwind 4, shadcn/ui, TanStack Query 5, Vitest 5, Testing Library, MSW, Playwright 1.65, Testcontainers 12, ESLint 10 + typescript-eslint + Prettier, PostgreSQL 16.

**Spec:** `docs/superpowers/specs/2026-12-08-monorepo-compose-ci-design.md`

## Global Constraints
- TDD: ninguna línea de producción sin una prueba que haya fallado antes. La configuración (tsconfig, ESLint, Dockerfile, YAML) se verifica ejecutándola.
- Todo título de prueba empieza con su identificador (`CA-INF-01:` salvo que la tarea diga otro).
- TypeScript `strict`, `noUncheckedIndexedAccess`; ESM en todo el repo. Paquetes `@sgd/api`, `@sgd/web`, `@sgd/shared`; `packageManager: pnpm@12.28.0`.
- El dominio y la aplicación no importan Hono, Drizzle ni `pg`.
- Sin secretos en el repo: `.env.example` (sin valores reales) y `.env.test` (ficticios). Sin volumen ni escritura de PDF (BR-06).
- Commits Conventional Commits en español, cortos, uno por tarea en verde, con `Refs #14`. Sin líneas de atribución.
- Solo se crean las carpetas y abstracciones que usa `salud`.
- No tocar `docs/` salvo lo que indique la tarea.

## Review Focus
- La base acepta la conexión pero no responde: `/salud` debe contestar `503` en ~2 s, no quedarse colgado (Tarea 2).
- Una ruta inexistente bajo `/api` debe responder `404` JSON, nunca el `index.html` de la SPA (Tarea 5).
- La API no responde o devuelve algo que no es JSON: la página muestra «sin conexión», no queda en blanco (Tarea 4).
- Migración fallida o base ausente al arrancar: el contenedor termina con código distinto de 0 y no sirve peticiones (Tarea 3).
- El `503` y los errores no filtran host, usuario ni mensaje del driver (Tareas 2 y 3).

---

### Task 1: Base del monorepo y paquete compartido

**Files:** Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `.prettierignore`, `.nvmrc` (`22`), `vitest.config.ts`, `packages/shared/{package.json,tsconfig.json,src/index.ts,src/salud.ts,src/error.ts}`; Test: `packages/shared/src/salud.test.ts`. Modify: `.gitignore` si falta algo.

**Interfaces — Produces:**
- `@sgd/shared` exporta `respuestaSaludSchema` (`{ datos: { estado: 'ok', baseDatos: 'ok' } }`), `respuestaErrorSchema` (`{ error: { codigo: string, mensaje: string, regla?: string, detalles?: {campo,codigo,mensaje,regla?}[], traceId: string } }`) y los tipos `RespuestaSalud`, `RespuestaError`.
- Scripts raíz: `lint` (ESLint + `prettier --check`), `format`, `typecheck` (`tsc -b`), `test` (proyectos `unit` y `web`), `test:int`, `build`.
- `vitest.config.ts` con `test.projects`: `unit` (`apps/api/src/**/*.test.ts`, `packages/*/src/**/*.test.ts`, `scripts/**/*.test.ts`), `integration` (`apps/api/test/integracion/**/*.int.test.ts`), `web` (`apps/web/src/**/*.test.tsx`, jsdom). Los proyectos sin archivos aún no deben hacer fallar `pnpm test`.
- ESLint prohíbe `.only`/`.skip` en pruebas.

- [ ] Configurar el workspace e instalar dependencias (pnpm 12 puede exigir aprobar *build scripts*: declararlo en `pnpm-workspace.yaml`, solo los necesarios).
- [ ] Escribir `salud.test.ts`: `CA-INF-01: acepta la respuesta de salud correcta`; `CA-INF-01: rechaza baseDatos distinto de ok`; `CA-INF-01: el error exige codigo, mensaje y traceId`.
- [ ] `pnpm test` → FALLA (módulos inexistentes). Implementar los esquemas. `pnpm test && pnpm typecheck && pnpm lint` → verde.
- [ ] Commit `chore(monorepo): configura workspace pnpm y paquete compartido`.

### Task 2: API — salud por capas

**Files:** Create: `apps/api/{package.json,tsconfig.json}`, `apps/api/src/aplicacion/salud/comprobar-salud.ts`, `apps/api/src/aplicacion/salud/verificador-base-datos.ts`, `apps/api/src/presentacion/app.ts`, `apps/api/src/presentacion/rutas/salud.ts`, `apps/api/test/falsos/verificador-base-datos-falso.ts`; Test: `apps/api/src/aplicacion/salud/comprobar-salud.test.ts`, `apps/api/src/presentacion/app.test.ts`.

**Interfaces — Consumes:** esquemas de `@sgd/shared`. **Produces:**
- `interface VerificadorBaseDatos { verificar(): Promise<void> }` (rechaza si la base no está disponible).
- `comprobarSalud(verificador: VerificadorBaseDatos, opciones: { tiempoMaximoMs: number }): Promise<boolean>`.
- `crearApp(deps: { verificadorBd: VerificadorBaseDatos; tiempoMaximoSaludMs?: number }): Hono` (por defecto 2000).

- [ ] Pruebas del caso de uso: devuelve `true` si resuelve; `false` si rechaza; `false` si no resuelve dentro de `tiempoMaximoMs` (usar 20 ms y un falso que nunca resuelve).
- [ ] Pruebas de la app con `app.request()`: `GET /api/v1/salud` → `200` y cuerpo válido; con falso que rechaza con `new Error('password authentication failed for user "sgd_app" at db:5432')` → `503`, `error.codigo === 'SERVICIO_NO_DISPONIBLE'`, `error.mensaje === 'La base de datos no responde.'`, el cuerpo no contiene `sgd_app` ni `5432`; toda respuesta trae `X-Request-Id` igual a `error.traceId`; cabeceras de `docs/06-seguridad-rbac.md` §8.5 (leerlas y afirmar sus valores); `GET /api/v1/no-existe` → `404` JSON con el formato de error (`codigo: 'NO_ENCONTRADO'`).
- [ ] Ver fallar, implementar (`secureHeaders` de Hono con los valores de §8.5), ver pasar.
- [ ] Commit `feat(api): agrega verificación de salud por capas`.

### Task 3: Base de datos, migraciones e integración

**Files:** Create: `apps/api/drizzle.config.ts`, `apps/api/drizzle/` (migración inicial), `apps/api/src/infraestructura/db/{conexion.ts,verificador-base-datos-pg.ts,migrar.ts}`, `apps/api/src/infraestructura/config.ts`, `apps/api/src/main.ts`, `apps/api/src/migrar.ts`, `docker/db/init/01-roles.sh`, `apps/api/test/integracion/{global-setup.ts,entorno.ts,salud.int.test.ts,permisos.int.test.ts,migrar.int.test.ts}`, `.env.example`, `.env.test`; Test: `apps/api/src/infraestructura/config.test.ts`.

**Interfaces — Consumes:** `VerificadorBaseDatos`, `crearApp`. **Produces:**
- `leerConfig(env: NodeJS.ProcessEnv): { puerto: number; databaseUrl: string; databaseMigrationUrl: string }` — variables `PORT` (3000), `DATABASE_URL` (usuario `sgd_app`), `DATABASE_MIGRATION_URL` (usuario `sgd_owner`); lanza con el nombre de la variable que falta, sin imprimir valores.
- `crearConexion(url: string)`, `new VerificadorBaseDatosPg(conexion)`, `aplicarMigraciones(url: string): Promise<void>`.
- Migración inicial (drizzle `--custom`): solo `GRANT USAGE ON SCHEMA public TO sgd_app;`. Sin `ALTER DEFAULT PRIVILEGES`.
- `01-roles.sh` crea `sgd_owner` (dueño de la base `sgd`) y `sgd_app` (`LOGIN`, sin `CREATEDB`/`CREATEROLE`), con contraseñas de `SGD_OWNER_PASSWORD` y `SGD_APP_PASSWORD`.
- Integración: `global-setup.ts` usa `TEST_ADMIN_DATABASE_URL` si existe (CI) o levanta `postgres:16` con Testcontainers; crea los roles, migra `sgd_plantilla` y cada worker crea `sgd_test_<n>` desde ella (`docs/10` §5.4).
- Build: `apps/api/dist/main.js` y `apps/api/dist/migrar.js`, ejecutables con `node`.

- [ ] Prueba unitaria de `leerConfig` (valores válidos; falta `DATABASE_URL`).
- [ ] Pruebas de integración: `/salud` real → 200; conexión a un puerto cerrado → 503 sin detalles; `sgd_app` no puede `CREATE TABLE` (error `42501`); `aplicarMigraciones` dos veces no falla; `aplicarMigraciones` contra una URL inalcanzable rechaza.
- [ ] Ver fallar, implementar, `pnpm test:int` → verde (requiere Docker). `migrar.ts` y `main.ts` terminan con código 1 ante error.
- [ ] Commit `feat(api): conecta PostgreSQL con migraciones y pruebas de integración`.

### Task 4: Web SPA

**Files:** Create: `apps/web/{package.json,tsconfig.json,vite.config.ts,index.html,components.json}`, `apps/web/src/{main.tsx,App.tsx,index.css}`, `apps/web/src/components/ui/{card.tsx,badge.tsx}` (shadcn/ui), `apps/web/src/lib/{utils.ts,api.ts}`, `apps/web/src/features/salud/EstadoSistema.tsx`, `apps/web/test/setup.ts`; Test: `apps/web/src/features/salud/EstadoSistema.test.tsx`.

**Interfaces — Consumes:** `respuestaSaludSchema`. **Produces:** `consultarSalud(): Promise<RespuestaSalud>`; página con el encabezado «Sistema de Gestión Documental» y el texto `Base de datos: conectada` o `Base de datos: sin conexión` (mientras carga, `Base de datos: comprobando…`). `vite.config.ts` redirige `/api` a `http://localhost:3000`. Salida del build en `apps/web/dist`.

- [ ] Pruebas con MSW: 200 → «conectada»; 503 → «sin conexión»; error de red → «sin conexión»; 200 con HTML en el cuerpo → «sin conexión». TanStack Query con `retry: false` en las pruebas.
- [ ] Ver fallar, implementar, `pnpm test && pnpm typecheck && pnpm lint && pnpm build` → verde.
- [ ] Commit `feat(web): muestra el estado del sistema`.

### Task 5: SPA servida por la API, Docker Compose y E2E

**Files:** Create: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `docker-compose.dev.yml`, `docker-compose.test.yml`, `playwright.config.ts`, `e2e/infra/arranque.spec.ts`; Modify: `apps/api/src/presentacion/app.ts` (+ su prueba), `apps/api/src/main.ts`, `apps/api/src/infraestructura/config.ts`, `package.json` (`test:e2e`).

**Interfaces — Produces:** `crearApp` acepta `dirEstaticos?: string` (variable `DIR_ESTATICOS`). Compose: servicios `db` (postgres:16, volumen `pgdata`, monta `docker/db/init`, sin puertos publicados) y `api` (puerto 3000, `depends_on: service_healthy`, arranca con `node migrar.js && node main.js`, usuario sin privilegios, healthcheck contra `/api/v1/salud`). Variables obligatorias con `${VAR:?mensaje}`. `docker-compose.dev.yml` publica `127.0.0.1:5432`.

- [ ] Prueba de la app con un directorio temporal: `/` y `/cualquier/ruta` → `index.html`; un asset existente se sirve; `/api/v1/no-existe` y `/api/otra` → 404 JSON; las cabeceras de seguridad también van en el HTML.
- [ ] E2E `CA-INF-01: la SPA servida por api muestra la base conectada y no hay volumen de PDF`: visita `/`, espera «Base de datos: conectada»; `docker compose config --volumes` devuelve exactamente `pgdata`.
- [ ] Ver fallar, implementar, verificar: `docker compose up -d --build --wait` con un `.env` generado desde `.env.example`, `pnpm test:e2e` → verde, `docker compose down -v`.
- [ ] Commit `chore(docker): agrega compose y prueba de arranque`.

### Task 6: Trazabilidad y cobertura

**Files:** Create: `scripts/trazabilidad.ts`, `scripts/trazabilidad-cli.ts`, `trazabilidad.config.json` (`{ "exigidos": ["CA-INF-01"] }`); Test: `scripts/trazabilidad.test.ts`; Modify: `package.json` (`trazabilidad`, `test:cov:unit`, `test:cov:total`), `vitest.config.ts`.

**Interfaces — Produces:** `analizar(entrada: { reglasMd: string; criteriosMd: string; titulosPruebas: string[]; exigidos: string[] }): { errores: string[]; informe: string }`. La CLI lee `docs/03`, `docs/09` y los títulos de `it`/`test`/`describe` de `*.test.ts(x)` y `*.spec.ts` (excluye `scripts/trazabilidad.test.ts`), escribe `trazabilidad.md` (ignorado en git) y sale con 1 si hay errores.

Reglas: una BR es una fila `| BR-nn |` de 03; un CA es un encabezado `### CA-X-nn ·` de 09 y sus BR salen de su línea `**Verifica:**` (`—` = ninguna). Falla si: un título o una línea Verifica cita un id inexistente; una BR de 03 no tiene escenario; un CA exigido no existe o ninguna prueba empieza por él; una BR del Verifica de un CA exigido no aparece en ningún título.

- [ ] Pruebas (títulos con `CA-INF-03:`), una por cada condición de fallo y una del caso limpio.
- [ ] Ver fallar, implementar, `pnpm trazabilidad` → 0 errores sobre el repo real. Si 03 y 09 tienen una inconsistencia real, reportarla, no ocultarla.
- [ ] Cobertura v8: `test:cov:unit` (proyectos unit y web; umbrales `apps/api/src/dominio/**` 90 y `apps/api/src/aplicacion/**` 80) y `test:cov:total` (todos; umbral global 70; excluye migraciones, configuración, puntos de entrada `main.ts`/`migrar.ts`, `components/ui` y `scripts/*-cli.ts`). Ambos en verde.
- [ ] Commit `chore(pruebas): agrega trazabilidad y umbrales de cobertura`.

### Task 7: CI y documentación

**Files:** Create: `.github/workflows/ci.yml`; Modify: `README.md`, `CHANGELOG.md`, `docs/05-api.md`, `docs/09-criterios-de-aceptacion.md`, `docs/10-estrategia-de-pruebas.md`, `docs/11-ai-log.md`.

- [ ] Workflow en `pull_request` a `main` y `push` a `main`, `permissions: contents: read`, pnpm con caché y Node 22. Jobs: `lint` (lint + trazabilidad, sube `trazabilidad.md`), `typecheck`, `unit` (`test:cov:unit`), `integration` (servicio `postgres:16`, `TEST_ADMIN_DATABASE_URL`, `test:cov:total`), `security` (`pnpm audit --audit-level=high` y `gitleaks/gitleaks-action`), `build` (`needs: [lint, typecheck]`; `pnpm build` y `docker build`, sube la imagen), `e2e` (`needs: build`; carga la imagen, compose con `.env.test`, Playwright Chromium, sube reporte y logs si falla, `down -v`). Artefactos y retención de `docs/10` §8.3.
- [ ] `docs/05`: agregar `GET /api/v1/salud` (público, 200/503). `docs/09`: en CA-INF-02 añadir la columna `issue` a los ejemplos (`permiso` #16, `area` #17, `documento` #19, `bitacora` #25) y ajustar su línea **Issue**. `docs/10`: §4 trazabilidad por `exigidos`; §5.1 `test.projects`; §7.2 y §8.1 sin `dependency-review-action`; §8.1 dónde se exige cada umbral. Subir versión e historial de los tres.
- [ ] README: requisitos, levantar con Compose, desarrollo local, comandos de prueba. Quitar «todavía no hay código». CHANGELOG «Sin publicar». Entrada «Sesión 3» en `docs/11-ai-log.md`.
- [ ] Verificar: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm build && pnpm trazabilidad` → verde.
- [ ] Commits `ci: agrega pipeline de GitHub Actions` y `docs: documenta el arranque del proyecto`.
