---
title: "SGD — AI log (detalle por sesión)"
version: "0.4"
date: 2026-12-10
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

---

## Sesión 2 — 2026-12-08 — Cierre de puntos abiertos y decisiones del product owner

**Herramienta:** Claude Code (Opus) como coordinador, con 3 subagentes revisores en paralelo.

### Prompt
> Dime todos los puntos abiertos aquí en el chat para realizar los cambios pertinentes.

La IA juntó en 26 decisiones (D-01 a D-26) los aproximadamente 40 puntos abiertos repartidos en los documentos 05 a 10, cada una con una propuesta. El humano respondió indicando solo lo que cambiaba; el resto de las propuestas quedó aceptado.

### Decisiones del humano

| Decisión | Efecto |
| --- | --- |
| La zona horaria es Panamá | `America/Panama`, fija en el MVP (BR-90) |
| Los jefes solo ven los datos de su área | BR-65 y `permiso.alcance_oficina` (`TODAS`/`PROPIA`) |
| El trámite empieza al registrar el documento (D-01, D-02) | Se eliminan el estado `REGISTRADO` y la acción `ENVIAR` (BR-32) |
| El semáforo es de 30 días por oficina | Plazo único de 30 días hábiles por oficina, como parámetro (BR-45); las etapas ya no tienen plazo propio |
| Todas las áreas tienen jefe (D-05) | BR-42 y `CHECK` en `area`; no se escala a áreas padre |
| Los montos siempre son en B/. | Se eliminan monedas, tipos de cambio y conversiones (BR-16, BR-81) |
| Debe existir un mantenimiento de días feriados (D-13) | BR-46, con recálculo de vencimientos |
| El PDF sirve para tomar sus campos y registrarlos automáticamente; no habrá repositorio de archivos | Extracción en memoria con reglas por tipo (BR-06, BR-25); se eliminan `adjunto` y el volumen de PDF; se guarda solo el hash. Issue #32 |

**Supuesto de la IA, pendiente de validar:** «30 días por oficina» se interpretó como **días hábiles**, porque el mantenimiento de feriados solo tiene efecto si se cuentan días hábiles.

### Ejecución
1. El coordinador actualizó `01` (v0.3), `02` (v0.2), `03` (v0.3) y `04` (v0.3). Además creó el issue #32 y actualizó los issues #16, #17, #19, #20, #23, #28 y #29.
2. Se lanzaron en paralelo 3 subagentes revisores que alinearon `05`+`06`, `07`+`08` y `09`+`10` con la v0.3 y eliminaron las secciones de puntos abiertos ya resueltos.

### Lecciones
- Juntar los puntos abiertos en una sola lista, cada uno con su propuesta, permitió que el humano respondiera solo con las excepciones.
- Las decisiones de negocio del humano cambiaron supuestos estructurales (almacenamiento de PDF, monedas, inicio del trámite) que la IA había dado por sentados. Conviene validar esos supuestos al principio.

---

## Sesión 3 — 2026-12-08 y 2026-12-09 — Monorepo, Docker Compose y CI (issue #14)

**Herramienta:** Claude Code (Opus) como coordinador, con un subagente implementador por tarea y subagentes revisores (skills `superpowers:brainstorming`, `writing-plans`, `using-git-worktrees`, `subagent-driven-development` y `test-driven-development`). Rama `chore/14-monorepo` en un worktree propio.

### Prompt
> Implementa el issue #14: monorepo, Docker Compose y CI.

### Decisiones del humano

| Decisión | Efecto |
| --- | --- |
| **Opción A** para CA-INF-02: migración mínima, sin las tablas de negocio | CA-INF-02 conserva su ID, pero cada fila indica el issue que la hace pasar (permiso #16, área #17, documento #19, bitácora #25) y el escenario se completa con #25 (`docs/09` v0.4) |
| Aprobó el diseño (`docs/superpowers/specs/2026-12-08-monorepo-compose-ci-design.md`) con sus dos cambios a `docs/10` | Trazabilidad incremental con `trazabilidad.config.json` y sin `dependency-review-action` (`docs/10` v0.4) |
| Activar la protección de `main` con los siete checks requeridos | Queda a cargo del humano, en la configuración de GitHub; sin ella CA-INF-03 no se cumple por completo |
| Merge del PR #33, **sin protección de rama**, y **adelantar el BR-70** | Se crea #34 (núcleo de la bitácora: BR-70, BR-71, BR-72) en M1, antes de #16; #25 queda con la verificación y el sello (BR-73, BR-75). CA-INF-03 y `docs/10` §8.2 pasan a ser una convención de quien revisa. CA-INF-02 se completa con #19 |

### Ejecución multiagente

1. **Diseño y plan:** brainstorming con el humano, diseño aprobado y plan de 7 tareas (`docs/superpowers/plans/2026-12-08-monorepo-compose-ci.md`).
2. **Revisión previa del plan:** el coordinador buscó conflictos entre lo que produce y lo que consume cada tarea antes de despachar. Aparecieron seis, resueltos de antemano: `.gitignore` ocultaba `.env.test`; el proyecto `web` de Vitest necesitaba el plugin de React; las referencias de `tsconfig.json`; las variables de las contraseñas; `CONNECT` frente a `USAGE`; y que `gitleaks-action` exige `pull-requests: read`.
3. **Un subagente por tarea**, cada uno con su resumen y las restricciones globales: T1 workspace y paquete compartido, T2 verificación de salud por capas, T3 PostgreSQL con migraciones e integración, T4 SPA, T5 Compose y E2E, T6 trazabilidad y cobertura, T7 CI y documentación. TDD obligatorio: cada informe incluye la salida de la prueba en rojo.
4. **Revisión en dos etapas por tarea**, con un revisor distinto del implementador. Se hizo una pausa por el límite de uso de la plataforma: el revisor de T5 se detuvo sin resultado y se repitió al reanudar.

### Hallazgos de los revisores que cambiaron el código

| Tarea | Hallazgo | Corrección |
| --- | --- | --- |
| T3 | La API necesitaba la credencial de `sgd_owner` para arrancar, contra el menor privilegio de `06 §8.7` | La API solo lee `DATABASE_URL`; las migraciones leen `DATABASE_URL_MIGRACIONES`. El contenedor migra y arranca la API sin esa variable en su entorno |
| T3 | Sin tiempo máximo de consulta: una base colgada con la conexión abierta agotaba el pool y la API dejaba de responder | `connectionTimeoutMillis`, `query_timeout` y `keepAlive`; pruebas con un proxy que se cuelga (15 verificaciones, pool en 0 y recuperación). Las migraciones usan un pool sin `query_timeout` |
| T4 | La SPA esperaba sin límite la respuesta de `/salud` | Tiempo máximo en el cliente, sin reintentos |
| T6 | El script de trazabilidad pasaba en verde con un análisis vacío, y contaban como prueba títulos comentados o marcados `skip`/`todo` (pruebas muertas) | Falla si no reconoce ninguna BR o CA; extractor de títulos que ignora comentarios y pruebas deshabilitadas, con sus propias pruebas |

Además, el coordinador decidió sobre la marcha, con su razón registrada en el plan: `GET /salud` registra la causa del 503 en el log pero no la envía; `X-Request-Id` siempre lo genera el servidor; `testcontainers` y `jsdom` quedan fijados por la versión de Node instalada (22.19).

### Resultado verificable
- Monorepo `apps/api`, `apps/web`, `packages/shared`, `e2e/`; `docker compose up` levanta `api` y `db`; el E2E CA-INF-01 pasa sobre Compose.
- `pnpm lint`, `typecheck`, `test`, `test:int`, `build` y `trazabilidad` en verde.
- `.github/workflows/ci.yml` con los siete jobs; solo se pudo validar su sintaxis y los comandos en local, la primera ejecución real es la del PR.

### Lecciones
- Buscar conflictos entre tareas antes de despachar ahorró varias rondas de corrección.
- Los revisores encontraron fallos que las pruebas del implementador no podían ver (una base que se cuelga sin cerrar la conexión, una verificación que pasa en vacío): conviene pedir al implementador una prueba por cada modo de fallo de una dependencia externa, no solo el caso «responde» y el caso «error».
- Un script de verificación que pasa en verde sin haber verificado nada es peor que uno que falla: se probó explícitamente el caso vacío.

---

## Sesión 4 — 2026-12-09 — Autenticación con Better Auth (issue #15)

**Herramienta:** Claude Code como coordinador, con un subagente implementador por tarea y subagentes revisores (skills `superpowers:brainstorming`, `writing-plans`, `using-git-worktrees`, `subagent-driven-development` y `test-driven-development`). Rama `feat/15-autenticacion`.

### Decisiones del product owner

| Decisión | Efecto |
| --- | --- |
| No repartir los criterios CA-AUT entre issues (opción A del diseño) | #15 exige CA-AUT-02, 03, 04 y 06; CA-AUT-01, 05, 07 y 08 se exigirán cuando existan sus dependencias (#16, #17, #34) y `docs/09` conserva la asignación |
| Detuvo al agente de la Tarea 4 y después pidió continuarla | Se lanzó un agente nuevo desde el mismo punto |

El diseño (`docs/superpowers/specs/2026-12-09-autenticacion-design.md`) lista aparte las decisiones que tomó la IA y que el product owner puede corregir. En el registro de la sesión no consta que haya corregido ninguna.

### Ejecución multiagente

Diseño y plan, y luego 8 tareas: T0 trazabilidad más estricta, T1 esquema y migración, T2 política de bloqueo, T3 Better Auth, T4 sesión y CSRF, T5 *seed*, T6 pantalla, T7 E2E y documentación. Antes de despachar, el coordinador buscó conflictos entre tareas y resolvió cuatro: un adaptador de reloj que el plan omitía, variables de entorno que habrían roto Compose y la CI entre tareas, la firma de `crearApp` y el E2E existente, que dejaba de pasar con la pantalla de inicio de sesión.

### Hallazgos de las revisiones que cambiaron el código

| Tarea | Hallazgo | Corrección |
| --- | --- | --- |
| T3 | Revisión de seguridad automática y revisor: con peticiones en paralelo se verificaban más contraseñas que el máximo (16 de 16 en la prueba que lo reprodujo) | El intento se reserva de forma atómica **antes** de verificar la contraseña; se ajustó el diseño |
| T3 | `list-sessions` devolvía los tokens de sesión y había muchas rutas de Better Auth sin uso abiertas | Rutas desactivadas, lista blanca y borrado recursivo de `token` |
| T3 | `rememberMe: false` creaba una sesión de 24 horas | El servidor ignora el campo |
| T3 | Los errores internos escribían en el log la consulta con sus parámetros | Registro propio sin datos |
| T6 | Recargar o reabrir la página reiniciaba el conteo de inactividad y podían quedar datos de otra sesión en la caché | Una marca vencida no se pisa; la caché se limpia al terminar o cambiar la sesión |
| T7 | La verificación completa mostró una prueba intermitente (una de las primeras ejecuciones con cobertura): un fallo que terminaba tarde borraba la sesión de un quinto intento correcto, un menor que la revisión de T3 había aplazado | Se reprodujo con una prueba determinista y solo el intento que bloquea la cuenta revoca las sesiones |

### Decisiones de la IA, pendientes de que el product owner las confirme

- El intento se reserva antes de verificar (cambia la redacción del diseño).
- Al bloquear por intentos se revocan las sesiones del usuario (`docs/06` §2.5). Consecuencia: quien conozca un correo puede sacar a esa persona fallando 5 veces. **Confirmado por el product owner el 2026-12-10: se mantiene.**
- Un inicio de sesión rechazado por cualquier causa responde `401 NO_AUTENTICADO` con el mensaje genérico.

### Resultado verificable

Pruebas unitarias, de componentes y de integración (PostgreSQL real), y 5 E2E sobre Compose (CA-INF-01 y CA-AUT-02, 03, 04 y 06); `pnpm trazabilidad` en 0 errores con los cinco criterios exigidos. Los E2E de la Tarea 7 pasaron a la primera: describen comportamiento que ya cubrían las pruebas de integración.

### Pendiente

Bitácora de bloqueos y log de intentos fallidos con IP (#34); roles y permisos (#16); alta, desactivación con revocación, cambio de contraseña y desbloqueo (#17); parámetros en la base (#29). Menores aplazados por las revisiones: otras pestañas siguen mostrando contenido tras cerrar sesión, y un `401` de otras peticiones todavía no vuelve al inicio de sesión.

### Lecciones
- Un límite de intentos probado solo en secuencia puede no cumplirse: hay que probarlo en paralelo.
- Conviene listar las rutas que expone una librería de autenticación y abrir solo las que se usan, no confiar en sus opciones por defecto.

---

## Sesión 5 — 2026-12-10 — Núcleo de la bitácora (issue #34)

**Herramienta:** Claude Code como coordinador, con un subagente implementador por tarea y subagentes revisores (flujo de Superpowers: diseño, plan y desarrollo por subagentes con TDD). Rama `feat/34-nucleo-bitacora`.

### Decisiones del product owner

| Decisión | Efecto |
| --- | --- |
| Enfoque **A**: la aplicación registra los eventos (frente a meter las escrituras de Better Auth en la transacción o usar *triggers*) | Los cambios propios van en la misma transacción; el inicio de sesión se registra a continuación y, si falla, la sesión se anula |
| Aprobó el diseño (`docs/superpowers/specs/2026-12-10-nucleo-bitacora-design.md`) | El diseño lista aparte las decisiones que tomó la IA y que puede corregir; no consta ninguna corrección |

### Ejecución multiagente

Diseño (ajustado tras una revisión), plan y 5 tareas: T1 contenido canónico y hash, T2 tabla, repositorio y unidad de trabajo, T3 bloqueo e inicio de sesión, T4 cierre de sesión, *seed* e intentos fallidos, T5 trazabilidad y documentación. T1 a T4 tuvieron revisión propia; la de T5 no se hizo por separado, sino dentro de la revisión final de la rama, por el límite de uso. Los informes de T1 a T4 incluyen la salida en rojo anterior a la implementación; en T2 y T3 se rompió además el código a propósito para comprobar que las pruebas lo detectan.

### Hallazgos de las revisiones

| Tarea | Hallazgo | Resultado |
| --- | --- | --- |
| T1 | Menores: NUL y sustitutos sueltos en `antes`/`despues`, y ninguna prueba distinguía el orden por unidades de código del orden por idioma | Corregidos en T2 |
| T2 | La revisión pidió arreglos: el ejecutor seguía sirviendo después de la transacción, permitía abrir otra anidada (que confirmaba la exterior) y un texto suelto en `antes`/`despues` no se podía recalcular al leerlo con Drizzle | Corregidos en una ronda, junto con la limpieza de `accion` y `entidad` y un error de registro sin consulta ni parámetros |
| T2 | El coordinador añadió `UNIQUE (hash_anterior)`, que `docs/04` no tenía, como defensa contra bifurcar la cadena | Documentado en `docs/04` §3.5 |
| T3 | Revisión sin bloqueos. Menores aplazados: sesión huérfana si fallan a la vez el registro y su borrado, contexto de auditoría sin prueba de aislamiento en paralelo, *pool* sin máximo explícito | Pendientes |
| T4 | Revisión sin bloqueos. Menores aplazados: dos cierres simultáneos pueden dejar dos `sesion.cerrar`, un `415` no deja línea de log, las respuestas correctas de `/api/auth` no traen `X-Request-Id` (anterior a #34) y un administrador ya sembrado no recibe `usuario.crear` retroactivo | Pendientes; los visibles desde fuera quedan escritos en `docs/05` y `docs/06` |
| T2 | Menores aplazados: `sgd_app` podía insertar un `id` explícito, y un `COMMIT` que agota el tiempo es ambiguo | El primero se corrigió tras la revisión final; el segundo sigue aplazado |

En T5, al exigir `CA-BIT-02` se agregó la prueba que faltaba de su primer escenario (la API no tiene rutas para editar ni borrar) y la trazabilidad mostró que el título `it.each` de `BR-71` no se reconocía.

### Revisión final de la rama

Resultado: *con arreglos*, sin hallazgos críticos ni importantes. Se corrigieron tres menores en una sola ronda:

- El `INSERT` de `sgd_app` en `bitacora` pasó a ser por columnas, sin `id`: un `id` elegido a mano chocaba después con la secuencia y rompía las escrituras auditadas. Como Drizzle menciona en la consulta todas las columnas de la tabla (con `DEFAULT`), el repositorio inserta con una definición sin `id`.
- `docs/09`: la cabecera de `CA-BIT-01` dice que su núcleo está en #34 y que se completa con #19 y #21; `CA-INF-02` tiene una prueba propia para sus filas de `bitacora`.
- Esta bitácora de IA.

El resto queda aplazado: el `COMMIT` ambiguo al agotar el tiempo; el filtro de SQLSTATE, que acepta códigos de Node como `EPIPE`; `$client` y un `COMMIT` ejecutado a mano, que solo frena la convención; y los menores de T3 y T4 de la tabla anterior.

### Decisiones de la IA

El diseño (`docs/superpowers/specs/2026-12-10-nucleo-bitacora-design.md`) lista seis en «Decisiones mías que puedes corregir»: el desbloqueo con el quinto intento correcto, el cierre de sesión frente a su registro, el alta por *seed*, `X-Request-Id`, el log sin correo y lo que no genera evento. El product owner aprobó el diseño que las listaba.

### Resultado verificable

Pruebas unitarias y de integración contra PostgreSQL real (privilegios, *trigger*, cadena recalculada desde las filas, 50 escrituras en paralelo y fallos simulados al registrar), E2E sobre Compose y `pnpm trazabilidad` en 0 errores con ocho criterios exigidos.

### Pendiente

Verificación de integridad, sello diario, consulta y exportación (#25); desbloqueo manual (#17); `CA-BIT-01` cuando existan los documentos (#19, #21).

### Lecciones
- Una cadena de hash solo sirve si se puede recalcular leyendo la base: hay que sellar los valores ya normalizados y probar el recálculo desde las filas, con entradas raras.
- Una transacción que se entrega como objeto sigue siendo usable después si nada lo impide: conviene probar el uso tardío y el anidado.
