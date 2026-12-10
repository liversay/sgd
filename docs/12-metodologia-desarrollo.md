---
title: "SGD — Metodología de desarrollo multiagente (Superpowers)"
version: "0.2"
date: 2026-12-09
---

# Metodología de desarrollo multiagente

El SGD se desarrolla con **agentes de IA (Claude Code) coordinados mediante las skills de [Superpowers](https://github.com/obra/superpowers)**, siempre con supervisión humana. Los agentes proponen, implementan y revisan. Los humanos deciden, revisan y hacen el merge.

## 1. Roles

| Rol | Quién | Responsabilidad |
| --- | --- | --- |
| **Product owner / revisor** | Humano | Prioriza issues, aprueba los diseños y planes, revisa y hace el merge de los PR |
| **Agente coordinador** | Claude Code (sesión principal) | Ejecuta el ciclo de Superpowers, divide el trabajo y despacha y supervisa a los subagentes |
| **Subagente implementador** | Subagente | Ejecuta **una** tarea del plan con TDD dentro de su worktree |
| **Subagente revisor** | Subagente | Revisa el cumplimiento del spec y la calidad del código de cada tarea y del PR completo |

## 2. Ciclo por issue

```mermaid
flowchart LR
    I[Issue en GitHub] --> B[brainstorming<br/>diseño]
    B --> P[writing-plans<br/>plan TDD]
    P --> W[using-git-worktrees<br/>rama feat/n-...]
    W --> S[subagent-driven-development<br/>1 subagente por tarea]
    S --> T[test-driven-development<br/>rojo → verde → refactor]
    T --> R[requesting-code-review<br/>revisor por tarea]
    R --> S
    R --> V[verification-before-completion]
    V --> F[finishing-a-development-branch<br/>PR Closes #n]
    F --> H[Revisión y merge humano]
```

| Paso | Skill | Artefacto |
| --- | --- | --- |
| 1. Diseño | `superpowers:brainstorming` | `docs/superpowers/specs/AAAA-MM-DD-<tema>-design.md`, aprobado por el humano |
| 2. Plan | `superpowers:writing-plans` | `docs/superpowers/plans/AAAA-MM-DD-<tema>.md`: tareas de 2 a 5 minutos, cada una con su prueba, el código esperado y el comando de verificación |
| 3. Aislamiento | `superpowers:using-git-worktrees` | Worktree en `.worktrees/<rama>` y rama `feat/<issue>-<slug>` |
| 4. Ejecución | `superpowers:subagent-driven-development` | Un subagente nuevo por tarea, con revisión en dos etapas (cumplimiento del spec y luego calidad) |
| 4b. Paralelismo | `superpowers:dispatching-parallel-agents` | Solo para dominios **independientes** que no comparten archivos (p. ej. la pantalla web y el endpoint de un mismo módulo cuando el contrato ya está fijado en `packages/shared`) |
| 5. TDD | `superpowers:test-driven-development` | Una prueba que falla antes de cualquier código de producción. Los nombres de las pruebas citan BR/CA |
| 6. Revisión | `superpowers:requesting-code-review` / `receiving-code-review` | Comentarios del revisor resueltos con evidencia, sin aceptarlos a ciegas |
| 7. Verificación | `superpowers:verification-before-completion` | Salida real de `pnpm test`, `typecheck` y `lint` antes de declarar la tarea terminada |
| 8. Cierre | `superpowers:finishing-a-development-branch` | PR con `Closes #n`, entrada en `CHANGELOG.md` y entrada en `docs/11-ai-log.md` |
| Depuración | `superpowers:systematic-debugging` | Ante cualquier fallo: buscar la causa raíz antes de proponer una corrección |

## 3. Reglas para los agentes

1. **Fuente de verdad:** `docs/01` a `docs/10` y el ADR. Si el código contradice una regla BR, se corrige el código; si la regla está mal, se abre un issue `type:spec`.
2. **Contexto mínimo y explícito:** cada subagente recibe el issue, la tarea del plan y solo los documentos de `docs/` que necesita. No hereda el historial de la sesión.
3. **Alcance cerrado:** un subagente no modifica archivos fuera de su tarea ni refactoriza "de paso".
4. **Sin atajos de pruebas:** está prohibido saltarse, debilitar o borrar pruebas para que el pipeline pase.
5. **Sin secretos:** nunca se escriben credenciales en el código, en los prompts ni en los logs.
6. **Commits:** se usa Conventional Commits en español (`feat(registro-valor): valida subtipo del tipo (BR-15)`), con un commit por tarea en verde.
7. **Nada se integra sin un humano:** ningún agente hace merge en `main`.
8. **Registro:** cada sesión deja una entrada en `docs/11-ai-log.md`. El resumen del proceso va en `AI_DEVELOPMENT_LOG.md`.

## 4. Flujo git

- Todo cambio llega a `main` por un PR con los checks de CI en verde y una revisión humana. No se usa protección de rama en GitHub (decisión del product owner): es una convención y el humano que revisa no fusiona con un check en rojo.
- Ramas: `docs/<issue>-<slug>`, `feat/<issue>-<slug>`, `fix/<issue>-<slug>`, `chore/<issue>-<slug>`.
- Cada PR usa la plantilla `.github/pull_request_template.md`, que incluye la checklist de TDD, las BR y CA cubiertas y la entrada en el AI log.
- Los issues usan labels `type:*` y `mod:*` y un milestone `M0` a `M4`.

## 5. Orden sugerido de los milestones

| Milestone | Issues | Paralelizable |
| --- | --- | --- |
| M0 Definición | #1 – #13 | Sí, por documento (como se hizo en esta entrega) |
| M1 Núcleo | #14 → #15 → #34 → #16, luego #17 ∥ #18 ∥ #29, luego #32, luego #19 ∥ #20 | #34 (núcleo de la bitácora, BR-70) va antes del RBAC para que los cambios de roles y permisos ya se registren (BR-63). Registro administrativo y de valor en paralelo una vez que existen los tipos y campos |
| M2 Tramitación y seguimiento | #21 → #22 → #23 | Mayormente secuencial |
| M3 Expedientes y auditoría | #25 → #26, en paralelo con #24 y #27 | Sí |
| M4 SIG | #28 | Paralelo por grupo de indicadores |
