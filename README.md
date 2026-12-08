# Sistema de Gestión Documental (SGD)

Las organizaciones reciben y generan documentos **administrativos** (notas, memorandos, solicitudes…) y **de valor** (gestiones de cobro, órdenes de compra, contratos…), pero no tienen un lugar único y controlado para registrarlos y tramitarlos. Por eso los documentos se pierden o se atrasan, nadie sabe dónde están, no queda un rastro confiable de quién hizo qué y cuándo, y no hay datos para un Sistema de Información Gerencial.

El SGD centraliza el ciclo **registro → tramitación → seguimiento → consulta → auditoría → información gerencial**. Los flujos se configuran por tipo de documento, los campos se definen por tipo, el acceso se controla por roles y la bitácora es verificable.

> **Estado:** fase de definición (milestone **M0**). Todavía no hay código de la aplicación.

## Documentación

| # | Documento | Contenido |
| --- | --- | --- |
| 01 | [Problema / Outcome](docs/01-problema-outcome.md) | Problema, usuarios, resultado esperado por módulo |
| 02 | [Arquitectura](docs/02-arquitectura.md) | Diagrama del MVP, capas de Clean Architecture, flujo de una petición |
| 03 | [Reglas de negocio](docs/03-reglas-de-negocio.md) | Reglas BR-01 … BR-90 |
| 04 | [Modelo de datos](docs/04-modelo-de-datos.md) | Entidades, diagrama ER, notas sobre Drizzle |
| 05 | [API](docs/05-api.md) | Contrato REST `/api/v1` |
| 06 | [Seguridad y RBAC](docs/06-seguridad-rbac.md) | Better Auth, permisos módulo + acción + alcance |
| 07 | [Flujos de tramitación](docs/07-flujos-tramitacion.md) | Estados, transiciones, plazos, semáforo |
| 08 | [Indicadores SIG](docs/08-indicadores-sig.md) | Indicadores, fórmulas, tablero |
| 09 | [Criterios de aceptación](docs/09-criterios-de-aceptacion.md) | Escenarios Gherkin y trazabilidad BR → CA |
| 10 | [Estrategia de pruebas](docs/10-estrategia-de-pruebas.md) | Pirámide de pruebas, TDD, CI |
| 11 | [AI log](docs/11-ai-log.md) | Detalle de las sesiones con IA |
| 12 | [Metodología](docs/12-metodologia-desarrollo.md) | Desarrollo multiagente con Superpowers |
| ADR | [ADR-001 Stack](docs/decisiones/ADR-001-stack.md) | Decisión tecnológica |

También: [CHANGELOG](CHANGELOG.md) · [AI Development Log](AI_DEVELOPMENT_LOG.md)

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | React SPA · shadcn/ui · Tailwind CSS · TanStack Query |
| Backend | Node.js · Hono (monolito con Clean Architecture) |
| Datos | PostgreSQL · Drizzle ORM (los PDF no se almacenan: solo se extraen sus datos) |
| Autenticación | Better Auth + RBAC propio |
| Ejecución | Docker Compose |
| Pruebas | Vitest · Testing Library · Playwright · GitHub Actions |

## Estructura del repositorio

```
.
├── docs/                 # Especificación (fuente de verdad)
│   ├── decisiones/       # ADRs
│   └── superpowers/      # Diseños (specs/) y planes (plans/) por issue
├── .github/              # Plantillas de issues y PR
├── AI_DEVELOPMENT_LOG.md
├── CHANGELOG.md
└── README.md
```

La estructura prevista para la implementación (`apps/web`, `apps/api`, `packages/shared`) está en [docs/02-arquitectura.md §6](docs/02-arquitectura.md).

## Cómo trabajamos

- **Issues:** todo trabajo nace de un issue, con labels `type:*` y `mod:*` y un milestone (`M0 Definición` … `M4 SIG`).
- **Ramas:** `docs/`, `feat/`, `fix/` y `chore/` seguidas de `<issue>-<slug>`. `main` está protegida.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/es/) en español.
- **PRs:** siguen la plantilla, cierran su issue (`Closes #n`) y requieren CI en verde y aprobación humana.
- **Desarrollo multiagente** con [Superpowers](docs/12-metodologia-desarrollo.md): brainstorming → plan → worktree → subagentes con TDD → revisión → verificación → PR.
- **Pruebas:** TDD obligatorio. Cada regla BR y cada criterio CA tienen su prueba automatizada ([estrategia](docs/10-estrategia-de-pruebas.md)).

## Autor

Simon Espino. Proyecto semestral de Tópicos.
