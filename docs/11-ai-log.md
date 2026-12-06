---
title: "SGD — AI log (detalle por sesión)"
version: "0.1"
date: 2026-12-06
---

# AI log

Registro detallado de cada sesión de desarrollo asistida por IA: **qué se pidió, qué produjo la IA, qué corrigió el humano y qué decisiones quedaron**. El resumen de proceso está en [AI_DEVELOPMENT_LOG.md](../AI_DEVELOPMENT_LOG.md) y la metodología en [12-metodologia-desarrollo.md](12-metodologia-desarrollo.md).

**Formato de cada entrada:** contexto · prompt(s) del humano · producción de la IA · correcciones humanas · agentes utilizados · resultado verificable · lecciones.

---

## Sesión 1 — 2026-12-06 — Definición de la solución (M0)

**Herramienta:** Claude Code (Opus) como coordinador, en *plan mode* durante la definición, con subagentes `general-purpose` y skills de Superpowers.

### Prompt inicial
> Organizaciones que reciben y generan documentos (notas, memorandos, gestiones de cobro, órdenes de compra, contratos), administrativas o de valor, necesitan que cada documento se registre, pase por las áreas que deben revisarlo y quede con un historial verificable [...] tampoco existe una data de la cual realizar un SIG. Ayúdame a construir una aplicación que resuelva esto; realiza solo la definición de la solución.

### Iteraciones y correcciones humanas

| # | Qué propuso la IA | Corrección del humano | Efecto |
| --- | --- | --- | --- |
| 1 | Definición completa que incluía stack (Flask/PostgreSQL), modelo de datos y arquitectura | *"No hablemos de implementación técnica. No me ofrezcas tecnologías, frameworks o modelo de datos. Solo hablemos del problema."* | Se rehizo la definición centrada en el problema, sin tecnología |
| 2 | Definición del problema y de la solución en términos de negocio | El humano aportó su documento **Problema / Outcome v0.1** como base | Se integró ese documento sin reescribirlo y solo se agregó lo que faltaba (documentos de valor, SIG, anulación, bitácora verificable) |
| 3 | Integración v0.2 con los tipos de documento listados | (1) los tipos son **solo ejemplos**, faltan muchos; (2) administrativos y de valor van en **menús diferentes**; (3) **campos distintos** por categoría: valor = tipo, subtipo, monto, proveedor/acreedor, descripción; administrativo = tipo, de, para, asunto, descripción, más los datos de auditoría; (4) **mantenimiento de campos por tipo**. Además: repo git con branches, issues, commits y PRs; pruebas; changelog; modelo de datos; README; AI log; specs | Catálogo de tipos abierto, categorías fijas, `campo_definicion` + `datos_extra jsonb`, plan de repositorio |
| 4 | Pregunta sobre el stack, el repositorio y el alcance | El humano definió el stack: **React SPA + shadcn/ui + Tailwind + TanStack Query; Hono + Drizzle + Better Auth + PostgreSQL**. Pidió GitHub privado y solo definición, sin código | ADR-001 |
| 5 | Specs en una carpeta `specs/`, con glosario | *"Mete la documentación en /docs, ahí ya tengo el diagrama de arquitectura y un archivo inicial de problema y outcome; actualiza este último. No crees los archivos glossary."* | Todo va en `docs/`, numerado; `02-arquitectura.md` sigue el diagrama del humano |
| 6 | Plan de ejecución con un solo agente | *"Utilizaremos multiagentes con ayuda de superpowers para el desarrollo."* | `12-metodologia-desarrollo.md`; esta misma entrega usó agentes en paralelo |

### Ejecución multiagente

1. **Coordinador:** escribió los documentos base de los que dependen los demás: `01` v0.2, `02`, `03`, `04` y `ADR-001`.
2. **`superpowers:dispatching-parallel-agents`:** 6 subagentes redactores en paralelo, uno por documento (`05` API, `06` seguridad/RBAC, `07` flujos, `08` SIG, `09` criterios, `10` pruebas). Cada uno recibió solo los documentos base, tenía prohibido editar las fuentes y debía reportar vacíos.
3. **Hallazgos de los redactores:** detectaron unos 60 vacíos o inconsistencias, muchos repetidos entre agentes. Por ejemplo: umbral `>` frente a `≥`, falta de acciones de permiso (ENVIAR, REENVIAR, ARCHIVAR), reglas que dependían de nombres de rol, falta de reasignación, zona horaria, sentido del tipo de cambio, motivos en texto libre, clase de documento de valor para el SIG, anulación de documentos finalizados, ancla externa de la cadena de hash.
4. **Coordinador:** resolvió los vacíos en `03` y `04` v0.2 (BR-08, BR-24, BR-41, BR-64, BR-75, BR-90, más las aclaraciones de BR-35/37/38/51/52/60/62/81; tablas `motivo`, `parametro`, `sello_bitacora`; columnas nuevas) y creó los issues #29 y #30 para catálogos y expedientes que no estaban cubiertos.
5. **Revisión de consistencia:** 3 subagentes revisores en paralelo (05+06, 07+08, 09+10) alinearon sus documentos con `03` y `04` v0.2 y dejaron una sección de **Puntos abiertos** con lo que sigue sin resolver.

### Resultado verificable
- Repositorio privado `liversay/sgd`, rama `docs/1-definicion-solucion`, PR hacia `main` que cierra los issues de M0.
- 30 issues en 5 milestones, con labels `type:*` y `mod:*`.
- Commits convencionales, uno por documento.

### Lecciones
- Pedir a los agentes que **reporten vacíos sin editar las fuentes** fue muy útil: aparecieron los mismos vacíos desde varios ángulos, lo que ayudó a priorizar.
- Escribir primero los documentos base y después paralelizar evitó conflictos de edición.
- La IA tendió a adelantar decisiones técnicas que no le correspondían (iteración 1). Para próximas sesiones: **preguntar antes de proponer tecnología**.
