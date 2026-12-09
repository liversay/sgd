# AI Development Log

Esta es la bitácora de **proceso** del uso de IA en el SGD. El detalle de cada sesión (qué se pidió, qué produjo la IA y qué corrigió el humano) está en [docs/11-ai-log.md](docs/11-ai-log.md). La metodología está en [docs/12-metodologia-desarrollo.md](docs/12-metodologia-desarrollo.md).

## Herramientas

| Herramienta | Uso |
| --- | --- |
| Claude Code (modelo Opus) | Agente coordinador: definición, planes, coordinación de subagentes |
| Subagentes de Claude Code | Redacción e implementación de tareas acotadas, y revisión |
| Superpowers (plugin de skills) | Proceso: brainstorming → plan → worktrees → desarrollo por subagentes con TDD → revisión → verificación |
| GitHub CLI (`gh`) | Repositorio, issues, labels, milestones y PR |

## Principios

1. El humano define el problema, el stack y la arquitectura. La IA no impone tecnologías.
2. Todo lo que produce la IA pasa por un PR y una revisión humana antes de llegar a `main`.
3. Las correcciones humanas se registran: son la evidencia de la supervisión.
4. Nada se declara terminado sin evidencia: salida de las pruebas, comando ejecutado o enlace.

## Resumen por sesión

| Fecha | Sesión | Resultado | Detalle |
| --- | --- | --- | --- |
| 2026-12-06 | Definición de la solución (M0) | Repo privado, 32 issues en 5 milestones, documentación `docs/01`–`docs/12` y ADR-001. 6 documentos redactados por subagentes en paralelo y alineados por 3 revisores de consistencia | [docs/11-ai-log.md#sesión-1](docs/11-ai-log.md#sesión-1--2026-12-06--definición-de-la-solución-m0) |
| 2026-12-08 | Monorepo, Docker Compose y CI (#14) | Esqueleto de punta a punta (API Hono, SPA, PostgreSQL con dos roles, Compose, pruebas de los cuatro niveles, trazabilidad, cobertura y pipeline de 7 jobs). Un subagente implementador por tarea con revisión en dos etapas; los revisores encontraron una base colgada que agotaba el pool, la credencial del dueño en la API y pruebas muertas en la trazabilidad | [docs/11-ai-log.md#sesión-3](docs/11-ai-log.md#sesión-3--2026-12-08-y-2026-12-09--monorepo-docker-compose-y-ci-issue-14) |
