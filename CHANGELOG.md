# Changelog

Todos los cambios relevantes del proyecto se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido
- Monorepo pnpm (`apps/api`, `apps/web`, `packages/shared`, `e2e`) con TypeScript estricto, ESLint y Prettier (#14).
- `GET /api/v1/salud`, público, con comprobación de PostgreSQL (`200`/`503`), `X-Request-Id` y cabeceras de seguridad; documentado en `docs/05-api.md` v0.4.
- API Hono por capas, que aplica las migraciones de Drizzle al arrancar con los roles `sgd_owner` y `sgd_app`, y sirve la SPA compilada.
- SPA React (Vite, Tailwind, TanStack Query) con el estado de la conexión a la base de datos.
- Docker Compose (`api` y `db`, volumen `pgdata`, sin volumen de PDF) y `docker-compose.dev.yml` para desarrollar con la base en `127.0.0.1`.
- Pruebas unitarias, de integración (PostgreSQL real con Testcontainers), de componentes (MSW) y E2E (Playwright sobre Compose).
- `pnpm trazabilidad`: informe BR/CA → pruebas, incremental con `trazabilidad.config.json`; umbrales de cobertura por capa.
- Pipeline de GitHub Actions (`lint`, `typecheck`, `unit`, `integration`, `security`, `build`, `e2e`).

### Cambiado
- `docs/09` v0.4: CA-INF-02 indica el issue que hace pasar cada ejemplo (#16, #17, #19, #25) y se completa con #25.
- `docs/10` v0.4: trazabilidad incremental, `test.projects` de Vitest 5, sin `dependency-review-action` y umbrales de cobertura por job.
- README con requisitos, arranque con Compose, desarrollo local y comandos de prueba.

## [0.1.0] - 2026-12-06

### Añadido
- Definición del problema y outcome v0.2 (`docs/01-problema-outcome.md`): catálogo de tipos abierto; categorías administrativo y de valor con menús y campos propios; mantenimiento de campos por tipo; rol Gerencia y módulo SIG; anulación y bitácora verificable.
- Arquitectura del MVP (`docs/02-arquitectura.md`) basada en el diagrama existente.
- Reglas de negocio BR-01 a BR-95 (64 reglas vigentes) (`docs/03-reglas-de-negocio.md`).
- Modelo de datos para Drizzle/PostgreSQL (`docs/04-modelo-de-datos.md`).
- Contrato de API, seguridad/RBAC, flujos de tramitación, indicadores SIG, criterios de aceptación y estrategia de pruebas (`docs/05` a `docs/10`).
- AI log, metodología multiagente con Superpowers y ADR-001 del stack.
- README, plantillas de issues y PR, y backlog de 32 issues en los milestones M0–M4.
