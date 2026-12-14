---
title: "SGD — Estrategia de pruebas"
version: "0.8"
date: 2026-12-14
---

# Estrategia de pruebas

Este documento define cómo se prueba el SGD: los niveles de prueba, las herramientas, qué se prueba en cada área crítica, las convenciones y el pipeline de CI. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.3; los criterios de aceptación (`CA-xx`), en [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md) v0.4. La arquitectura que hace posibles estas pruebas está en [02-arquitectura.md](02-arquitectura.md) y el stack en [ADR-001](decisiones/ADR-001-stack.md).

## 1. Principios

| # | Principio | Qué significa en la práctica |
| --- | --- | --- |
| P1 | **TDD obligatorio** | Todo cambio de comportamiento sigue el ciclo *rojo → verde → refactor*: primero se escribe la prueba y se **ve fallar por el motivo esperado**, luego se escribe el código mínimo que la pone en verde y, con las pruebas en verde, se refactoriza. No se escribe código de producción sin una prueba que lo exija. |
| P2 | **Las pruebas son la especificación ejecutable de las BR** | Cada regla `BR-xx` tiene al menos una prueba cuyo nombre la cita. Si una regla cambia, el PR que la cambia actualiza sus pruebas (y viceversa). |
| P3 | **Nada se integra sin pruebas en verde** | Ningún PR entra a `main` si falla algún check requerido (§8.2). No se desactivan ni se marcan como `skip` pruebas para poder integrar. |
| P4 | **Verificar antes de declarar terminado** | Un agente o una persona solo declara una tarea terminada después de ejecutar las pruebas y el typecheck, y de adjuntar la salida al PR o a la tarea. "Debería funcionar" no es evidencia. |
| P5 | **Probar en el nivel más bajo posible** | Una regla de dominio se prueba con una prueba unitaria; la integración y el E2E se reservan para lo que solo se puede comprobar allí (SQL, transacciones, `CHECK`, concurrencia, navegador). |
| P6 | **Determinismo** | Ninguna prueba depende de la hora real, del orden de ejecución, de la red externa ni de datos dejados por otra prueba. El reloj, el calendario y los identificadores se inyectan. |

### 1.1 TDD con multiagentes (Superpowers)

El desarrollo lo hacen agentes que usan las skills de Superpowers (`test-driven-development`, `verification-before-completion`, `requesting-code-review`). Para que el ciclo sea auditable:

1. Cada tarea del plan nombra las `BR-xx`/`CA-xx` que cubre y la prueba que se escribirá primero.
2. El agente ejecuta la prueba nueva y registra la salida **en rojo** (el fallo debe ser por la aserción, no por un error de compilación o de importación).
3. Implementa lo mínimo, ejecuta la suite afectada y registra la salida **en verde**.
4. Antes de pedir revisión ejecuta `pnpm verify` (lint + typecheck + unitarias + integración del paquete afectado) y adjunta el resultado.
5. El revisor (humano o agente) comprueba que la prueba falla si se revierte la implementación, y que su nombre cita la regla correcta.

## 2. Pirámide de pruebas

```
                ▲  E2E (Playwright sobre Docker Compose)          pocas, lentas, flujos completos por CA
               ▲▲▲  Componentes (Vitest + Testing Library + MSW)  pantallas y formularios
             ▲▲▲▲▲  Integración (Vitest + PostgreSQL real)        repositorios, SQL, API vía app.request()
         ▲▲▲▲▲▲▲▲▲  Unitarias (Vitest + puertos falsos)           dominio y casos de uso, sin BD
```

| Nivel | Herramientas | Alcance | Qué **no** hace | Tiempo objetivo |
| --- | --- | --- | --- | --- |
| **Unitarias** | Vitest; puertos falsos en memoria (`RelojFijo`, `CalendarioHabilEnMemoria`, `ParametrosEnMemoria`, `DocumentoRepositorioEnMemoria`, `BitacoraEnMemoria`, `NotificacionesEnMemoria`, `ExtractorPdfFalso`) | Entidades, value objects y reglas del dominio (`apps/api/src/dominio`); casos de uso (`apps/api/src/aplicacion`); esquemas Zod de `packages/shared` | No abre conexiones, no lee archivos reales, no usa Hono ni Drizzle | Suite completa < 30 s |
| **Integración** | Vitest + PostgreSQL real: **Testcontainers** en local y **servicio Docker** (`services: postgres`) en CI; Hono `app.request()`; el adaptador real `ExtractorPdf` con los PDF de ejemplo de §6 | Repositorios Drizzle, migraciones, `CHECK`, triggers, índices, transacciones y concurrencia; la API completa (middleware de sesión, RBAC con alcance de oficina, Zod, mapeo de errores, bitácora) sin levantar un servidor HTTP; la extracción de datos de los PDF de ejemplo | No usa navegador; no mockea la base de datos | Suite completa < 5 min |
| **Componentes** | Vitest (entorno `jsdom`) + Testing Library + **MSW** + `user-event` | Pantallas y componentes de `apps/web`: formularios dinámicos y su prellenado desde la extracción, bandejas, semáforo, menús por categoría, ocultamiento de acciones según permisos, invalidación de TanStack Query | No llama a la API real; las respuestas de MSW se construyen con los esquemas de `packages/shared` | Suite completa < 2 min |
| **E2E** | Playwright (Chromium en CI; Firefox y WebKit en el job nocturno) sobre **Docker Compose** (`api` sirviendo la SPA compilada + `db` con el volumen `pgdata`) | Recorridos de usuario de punta a punta que demuestran los `CA-xx`: registrar (a mano y desde un PDF), tramitar, devolver (a una etapa o a la oficina de origen), reasignar, rechazar, anular, consultar y gestionar expedientes, auditar, ver el SIG (como jefe y como Gerencia), configurar catálogos, reglas de extracción y parámetros | No prueba combinaciones exhaustivas (eso es trabajo de los niveles inferiores) | Suite completa < 10 min |

### 2.1 Puertos falsos y pruebas de contrato

Los falsos en memoria viven en `apps/api/test/falsos/` e implementan los mismos puertos que la infraestructura (ver [02-arquitectura.md §3](02-arquitectura.md)). Para que no se desvíen del comportamiento real, cada puerto tiene una **suite de contrato** (`*.contrato.ts`) que se ejecuta dos veces: contra el falso (en la suite unitaria) y contra el adaptador real (Drizzle, o el `ExtractorPdf` con los PDF de ejemplo, en la suite de integración). Si el falso y el adaptador no cumplen el mismo contrato, falla la integración. `ExtractorPdfFalso` recibe el texto ya «extraído» y un hash fijo, de modo que las pruebas unitarias de las reglas de extracción no dependen de ninguna librería de PDF.

## 3. Qué probar en cada nivel: áreas críticas

Leyenda: **U** unitaria · **I** integración · **C** componente · **E** E2E.

### 3.1 Numeración concurrente sin huecos (BR-01 a BR-03, BR-90, BR-95)

| Nivel | Qué se prueba |
| --- | --- |
| U | Formato `SGD-AAAA-NNNNNN` (relleno a 6 dígitos); el año `AAAA` se obtiene del `Reloj` **en hora de Panamá** (`zona_horaria` del puerto `Parametros`, fija en el MVP, BR-02, BR-90), no en UTC: con `RelojFijo` en `2027-01-01T04:30Z` el año es 2026, y en `2027-01-01T05:00:05Z` es 2027; el número no se puede modificar en la entidad (BR-03); el caso de uso pide el número al puerto `SecuenciaDocumento` dentro de la transacción. Lo mismo para el código `EXP-AAAA-NNNNNN` de los expedientes con su propia secuencia (BR-95). |
| I | La sentencia del modelo, `INSERT INTO secuencia_documento (anio, ultimo) VALUES ($1, 1) ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_documento.ultimo + 1 RETURNING ultimo`, incrementa de uno en uno; el primer registro de un año crea la fila con `ultimo = 1` (reinicio en `000001`); **varios primeros registros del año en paralelo** no fallan por clave duplicada y dejan una sola fila (CA-RADM-08); restricción única `(anio, correlativo)`. `secuencia_expediente` se comporta igual y es independiente (CA-GEX-01). |
| I | **Rollback no deja huecos:** un registro que falla después de obtener el número (p. ej. violación de `CHECK`, o un tipo sin flujo vigente, CA-FLU-05) revierte también el incremento, y el siguiente registro recibe ese mismo correlativo. |
| I | **Prueba de concurrencia:** ver abajo. |
| E | `CA` de registro: el número aparece en pantalla y en el detalle, y un documento anulado conserva su número. |

**Prueba de concurrencia** (`apps/api/test/integracion/numeracion.concurrencia.int.test.ts`):

1. Partir de una base sin documentos del año y **sin la fila del año** en `secuencia_documento` (`RelojFijo` en una fecha fija), de modo que la carrera también cubra la creación de la fila por `ON CONFLICT`.
2. Lanzar **N = 50** registros en paralelo con `Promise.all`, cada uno en **su propia conexión** del pool (pool con al menos 10 conexiones) y mezclando ambas categorías (BR-02: el correlativo es global). Como el trámite empieza al registrar (BR-32), cada registro crea también su movimiento `REGISTRAR` y su evento de bitácora en la misma transacción.
3. Forzar que **algunos fallen** después de obtener el número (p. ej. 5 con datos que violan el `CHECK`).
4. Verificar: los correlativos confirmados son exactamente `1..45`, sin repetidos y sin huecos; `secuencia_documento.ultimo = 45` y hay una sola fila del año; hay exactamente 45 movimientos `REGISTRAR`; no hay errores de clave duplicada ni de interbloqueo.
5. Repetir el escenario 20 veces en el mismo test (`for`) para aumentar la probabilidad de detectar carreras.

Esta suite **no** usa aislamiento por transacción (necesita commits reales); usa limpieza por `TRUNCATE` (§5.4).

### 3.2 Validación dinámica de los campos adicionales (BR-18 a BR-23)

| Nivel | Qué se prueba |
| --- | --- |
| U | El generador del esquema Zod a partir de `campo_definicion` (en `packages/shared`): un caso por tipo de dato de BR-19 (`it.each`), con valores válidos e inválidos; `obligatorio`; `validacion` (`min`, `max`, `longitudMax`, `regex`); `lista` acepta solo una opción definida y `lista_multiple` solo un subconjunto; claves desconocidas rechazadas (incluido un campo `moneda`, que no existe, BR-16). |
| U | BR-20: clave única por tipo, inmutable y distinta de los nombres de columna base (`remitente`, `destinatario`, `asunto`, `monto`, `tercero_id`, `subtipo_documento_id`, `descripcion`, `fecha_vencimiento`; un caso por nombre con `it.each`). BR-21: **ningún** campo se elimina, tenga o no datos; solo se desactiva, y un campo desactivado no se exige ni se ofrece en registros nuevos. BR-22: un campo que pasa a obligatorio se exige al registrar o al editar un documento devuelto después del cambio, pero no invalida los documentos existentes al leerlos ni al aprobarlos. BR-23: tipo o subtipo inactivo rechazado en registros nuevos; los documentos en trámite terminan con su versión de flujo. |
| I | `datos_extra` se guarda y se recupera con los tipos correctos (fechas, decimales como texto exacto); la API devuelve `422` con el detalle por campo cuando la validación falla; la consulta por `datos_extra` usa el índice GIN; no existe ninguna ruta para eliminar un campo (BR-21). |
| C | El formulario de registro muestra los campos del tipo en su `orden`, con el control adecuado a cada tipo de dato; no muestra los campos inactivos; muestra los mensajes de error por campo; al cambiar de tipo, cambia el formulario. |
| E | El administrador agrega un campo a un tipo y el formulario de registro lo muestra **sin reiniciar la aplicación** (outcome «sin cambios de código»). |

### 3.3 `CHECK` por categoría y restricciones del modelo (BR-13, BR-14, BR-16, BR-24, BR-32, BR-42, BR-60)

| Nivel | Qué se prueba |
| --- | --- |
| U | Las entidades `DocumentoAdministrativo` y `DocumentoValor` rechazan datos incompletos o cruzados; `fecha_vencimiento` es opcional en valor y prohibida en administrativo (BR-14); monto en B/., > 0 y con máximo 2 decimales, y su formato de presentación `B/. 1,234.56` (BR-16); subtipo perteneciente al tipo (BR-15); un tipo de categoría `VALOR` exige `clase_valor` (BR-24); la marca de confidencial se hereda del tipo y nadie la puede quitar si el tipo la exige (BR-08). La entidad `Area` no se activa sin jefe ni pierde el jefe estando activa (BR-42). |
| I | **La base de datos es la última barrera:** se insertan filas directamente con Drizzle, saltándose el dominio, y se espera el error de violación con el nombre de la restricción. Matriz `it.each` (CA-INF-02): administrativo sin asunto; administrativo con monto; administrativo con `fecha_vencimiento`; valor sin tercero; valor con remitente; valor con `monto = 0`; valor con `monto < 0`; documento con estado `REGISTRADO`, que no existe en el enum (BR-32); área activa sin `jefe_usuario_id` (BR-42); permiso con categoría y tipo a la vez (BR-60). Un caso válido por categoría confirma que el `CHECK` no rechaza de más. |
| I | La migración contiene las restricciones: la prueba consulta `pg_constraint` y verifica que existen. |

### 3.4 Transiciones de la máquina de estados (BR-31 a BR-35, BR-40, BR-41, BR-51, BR-52)

La máquina de estados completa se describe en [07-flujos-tramitacion.md](07-flujos-tramitacion.md); la tabla de la prueba debe coincidir con [04-modelo-de-datos.md](04-modelo-de-datos.md) v0.3 y con BR-32 (si 07 difiere, manda 03).

| Nivel | Qué se prueba |
| --- | --- |
| U | **Tabla exhaustiva** de `estado × acción` (6 estados de `estado_documento`: `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO`; × 8 acciones de `accion_tramite`: `REGISTRAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`): cada par se declara permitido (con su estado destino) o prohibido (con su error de dominio), y la prueba recorre toda la tabla. Así, agregar un estado o una acción sin decidir sus transiciones rompe la prueba. |
| U | BR-32: registrar deja el documento `EN_TRAMITE` en la primera etapa que aplica, con su plazo corriendo; no existe estado `REGISTRADO` ni acción `ENVIAR`; un tipo sin flujo vigente no se puede registrar. BR-33: aprobar con las validaciones de la etapa incumplidas (campo requerido, comentario) falla; aprobar en una etapa intermedia avanza; aprobar en la última finaliza. BR-34: rechazar exige un motivo de tipo `RECHAZO` y un comentario. BR-35: devolver exige un motivo de tipo `DEVOLUCION`, un comentario y un destino, que es una etapa **anterior** (queda en la bandeja de esa oficina, sin usuario asignado) o la **oficina de origen** (queda a cargo del registrador, con `area_actual_id` = oficina de origen y sin etapa); desde la etapa 1 solo se puede devolver a la oficina de origen; devolver a la misma etapa o a una posterior falla; al reenviar, el documento vuelve a la etapa de destino (o a la primera que aplique) y **recorre de nuevo** todas las etapas siguientes. BR-40: los estados terminales no aceptan acciones. BR-51: solo se anula en `EN_TRAMITE` o `DEVUELTO`; anular un `FINALIZADO` falla aunque no sea terminal. BR-52: los datos se editan **solo** en `DEVUELTO`, por quien quedó a cargo y con `REGISTRO · EDITAR`; en cualquier otro estado la edición falla con `409`. BR-41: reasignar no cambia el estado ni reinicia el plazo; al desactivar un usuario, sus documentos asignados vuelven a la bandeja de la oficina y los que tenía devueltos como registrador pasan a los usuarios de la oficina de origen con `REGISTRO · EDITAR`. BR-31: el documento sigue con la versión de flujo con que empezó aunque exista una nueva. |
| I | Cada acción genera exactamente un `movimiento` (con `area_id` de la oficina donde ocurrió) y un evento de `bitacora` **en la misma transacción** (BR-39, BR-70): si falla la escritura de la bitácora, no queda ni el cambio de estado ni el movimiento. Los movimientos no se pueden modificar (BR-39). |
| I | API: `POST /api/v1/documentos/{administrativos\|valor}/:id/acciones/{aprobar,rechazar,devolver,reenviar,reasignar,archivar,anular}` devuelve `409` ante una transición inválida y `422` ante datos faltantes; la ruta `…/acciones/enviar` no existe (`404`). |
| C | La pantalla de trámite muestra solo las acciones válidas para el estado (sin «Anular» en `FINALIZADO`), ofrece solo los motivos activos del tipo que corresponde a la acción y exige motivo, comentario y destino antes de enviar. |
| E | Recorridos completos: registrar → aprobar (n etapas) → finalizado → archivado; devolución a una etapa y reenvío; devolución a la oficina de origen, edición y reenvío; rechazo; anulación. |

### 3.5 Segregación de funciones y reasignación (BR-36, BR-37, BR-41)

| Nivel | Qué se prueba |
| --- | --- |
| U | Sin segregación de funciones (BR-37): un usuario que aprobó la etapa *k* sí puede aprobar la etapa *k+1*, y quien registró un documento de valor puede aprobarlo. BR-36: actuar exige el rol responsable **y** pertenecer a la oficina de la etapa **y** el permiso; faltar cualquiera de los tres falla. si el documento tiene un responsable asignado, solo él puede actuar y la asignación **reemplaza** la condición de oficina (un usuario de otra oficina asignado puede actuar, CA-TRA-22). BR-33: toda acción exige un comentario de al menos 20 caracteres.
| U | Una devolución y un reenvío no cambian quién puede aprobar (CA-TRA-20). |
| U | BR-41: solo el jefe de la oficina de la etapa (`area.jefe_usuario_id`) con `TRAMITACION · REASIGNAR` asigna o reasigna, en `EN_TRAMITE` o `DEVUELTO`, y solo a un usuario con el rol de la etapa; la reasignación genera un movimiento `REASIGNAR` con `usuario_destino_id` y no cambia `oficina_ingreso_en` ni `oficina_vence_en` (BR-49). |
| I | La API devuelve `403` con un código de error específico (`SEGREGACION_FUNCIONES`) y no registra movimiento. |
| E | Un `CA` demuestra que el registrador de un documento de valor no ve el botón *Aprobar* y que la API lo rechaza si se intenta directamente; otro, que el jefe reasigna un documento y solo el asignado puede actuar. |

### 3.6 Umbral de monto (BR-16, BR-38)

| Nivel | Qué se prueba |
| --- | --- |
| U | El monto se compara en B/., sin conversión (no existe ningún puerto de tipo de cambio); **casos límite** `umbral − 0,01` (no aplica), `umbral` (**sí aplica**, la comparación es `>=`) y `umbral + 0,01` (aplica); varios umbrales en el mismo flujo; un documento administrativo nunca agrega etapa. |
| U | La etapa adicional ocupa su propio `orden` en el flujo, se salta cuando no aplica y queda sujeta a BR-36 y BR-37. El umbral se evalúa al **registrar** y se **reevalúa al reenviar**: un monto editado durante una devolución puede agregar o quitar la etapa, y si la etapa de destino era la adicional y ya no aplica, el documento entra en la siguiente que aplique (CA-TRA-19). |
| I | Comparación con `numeric` exacto (sin errores de coma flotante). |
| E | Un documento de valor con monto igual o superior al umbral muestra la etapa adicional en su seguimiento y requiere esa aprobación para finalizar. |

### 3.7 Plazo por oficina y semáforo con reloj y calendario inyectables (BR-43, BR-45 a BR-49)

El dominio nunca llama a `new Date()`: usa los puertos `Reloj`, `CalendarioHabil` (feriados activos del mantenimiento) y `Parametros` (`zona_horaria`, `plazo_oficina_dias` y `semaforo_porcentaje_aviso`, BR-90).

| Nivel | Qué se prueba |
| --- | --- |
| U | Tabla `it.each` con `RelojFijo`, `CalendarioHabilEnMemoria` y `ParametrosEnMemoria` (BR-45): un documento que entra en una oficina el día *D* (hora de Panamá) vence al **final del trigésimo día hábil posterior a D**; el día *D* no cuenta; solo cuentan los **días hábiles completos**, de modo que un día hábil en curso no suma; entrada en viernes con fin de semana de por medio; feriado dentro del plazo; feriado el día de vencimiento; plazo que cruza el cambio de año; entrada a las 22:30 de Panamá, que en UTC ya es el día siguiente. Las fechas esperadas son las de la tabla de plazos de 09 §2. |
| U | BR-47: umbral de aviso `floor(plazo × porcentaje)`: con 30 días al 75 % el umbral es **22**; además, 30 al 50 % (15), 30 al 99 % (29), 10 al 75 % (7) y 1 al 75 % (0); *en tiempo* antes del umbral, *por vencer* desde el umbral hasta el vencimiento, *vencido* después. |
| U | BR-45 y BR-49: el plazo se calcula **por oficina** (`oficina_ingreso_en`, `oficina_vence_en`), no por etapa; corre también en la **oficina de origen** cuando se devuelve el documento al registrador; devolver y reenviar lo reinician en la oficina a la que entra el documento; reasignar no lo reinicia. Las pruebas no fijan qué pasa al aprobar hacia otra etapa de la **misma** oficina (punto abierto I-19 de 09). |
| U | BR-48: se genera un aviso **una sola vez** por transición: `ASIGNADO` al entrar en la bandeja, `POR_VENCER` y `DEVUELTO` al responsable (el usuario asignado o, si no hay, los usuarios de la oficina con el rol de la etapa; en la oficina de origen, el registrador), `VENCIDO` al responsable **y al jefe de la oficina** (toda oficina tiene jefe, BR-42), y `FINALIZADO`, `RECHAZADO` y `ANULADO` al registrador. |
| U | BR-46: agregar, editar o desactivar un feriado provoca el **recálculo** de `oficina_vence_en` y del `semaforo` de los documentos en curso (`EN_TRAMITE` y `DEVUELTO`), que pueden volver de *por vencer* a *en tiempo* (CA-CFG-02); los documentos cerrados y sus movimientos no cambian. |
| I | El job de plazos, ejecutado con `RelojFijo` avanzado manualmente, actualiza `oficina_vence_en` y `semaforo`, crea las `notificacion` y deja en la bitácora los vencimientos recalculados; dos ejecuciones simultáneas no duplican avisos gracias al *advisory lock*; usa el índice `(area_actual_id, semaforo)`. El intervalo del job se lee de `job_plazos_minutos` (BR-90). BR-43: el job avisa al administrador (`CONFIG_FLUJO`) cuando una etapa de un flujo vigente no tiene usuarios activos con su rol en su oficina o su oficina está desactivada, sin duplicar el aviso. |
| C | El componente semáforo muestra el color, el texto, los días hábiles transcurridos y el tiempo restante correctos para cada estado (con accesibilidad: el estado no se comunica solo por color). |
| E | Con la hora del servidor fijada por variable de entorno de prueba (§6), un documento aparece *por vencer* en la bandeja; el administrador agrega un feriado y el vencimiento mostrado cambia. |

### 3.8 RBAC por alcance, alcance de oficina y cuentas (BR-60 a BR-65)

| Nivel | Qué se prueba |
| --- | --- |
| U | El evaluador de permisos: alcance *todos*, por categoría y por tipo; un usuario con varios roles obtiene la unión; sin permiso explícito se deniega (BR-61); un permiso por tipo no concede otros tipos de la misma categoría. Ninguna regla compara nombres de rol: las pruebas usan también un rol personalizado con los mismos permisos y esperan el mismo resultado (BR-60, CA-RBAC-07). La anulación se decide por el alcance de `TRAMITACION · ANULAR` (BR-51) y la creación de terceros desde el registro por `ADMINISTRACION · CREAR` con alcance `VALOR` (BR-17). |
| U | **Alcance de oficina** (BR-65): con `PROPIA`, el usuario solo ve los documentos que se **originaron** en su oficina (`area_origen_id`) o que **pasaron o están** en ella según sus movimientos (`movimiento.area_id`, `area_actual_id`); con `TODAS`, ve todas las oficinas; la unión de roles con `PROPIA` y `TODAS` da `TODAS`. Tabla `it.each` con los usuarios de CA-RBAC-09: la jefa de LEG ve lo que pasó por LEG y no lo que solo pasó por FIN; la jefa de MESA ve todo lo registrado en MESA; Gerencia ve todo. |
| U | Visibilidad (BR-62): un documento confidencial lo ven solo el registrador, quienes **actuaron** sobre él según sus movimientos, los responsables de la etapa actual y quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`; un usuario con el rol de una etapa recorrida que no actuó no lo ve (CA-EXP-03). |
| I | **Matriz de autorización** de la API con `app.request()`: para cada ruta protegida, una sesión sin permiso recibe `403` y una sesión con el permiso exacto recibe `2xx`; una petición sin sesión recibe `401`. Un documento que el usuario **no puede ver** (por alcance, por oficina o por confidencialidad) responde `404`, no `403`, en todas las rutas que lo reciben por id o número (BR-62, BR-65). Una prueba recorre el registro de rutas de Hono y **falla si alguna ruta no declara su permiso**. |
| I | Los **listados, bandejas, seguimiento, expedientes, exportaciones y el SIG** filtran en SQL por alcance, por oficina y por confidencialidad (un usuario nunca recibe documentos que no puede ver, ni en el total de la paginación); en el SIG los confidenciales se cuentan, pero sin detalle. |
| I | BR-63: otorgar o revocar un permiso (incluido su `alcance_oficina`), y bloquear o desbloquear una cuenta, deja un evento en la bitácora. BR-64: no existe ruta pública de alta de cuentas; tras `login_max_intentos` intentos fallidos la cuenta queda bloqueada `login_bloqueo_minutos` minutos (con `RelojFijo`), una contraseña correcta durante el bloqueo no abre sesión, y el contador se reinicia con un inicio de sesión correcto o al vencer el bloqueo. |
| C | Los menús *Administrativos* y *De valor*, los filtros de oficina del SIG y los botones de acción se ocultan según los permisos de la sesión (comodidad de interfaz; la seguridad real se prueba en la API). |
| E | Un usuario de consulta no puede llegar por URL directa a una pantalla de administración ni ejecutar acciones; un jefe no ve en su bandeja ni en el SIG los documentos de otra oficina, y Gerencia sí. |

### 3.9 Cadena de hash de la bitácora, sello diario y detección de alteraciones (BR-70 a BR-75)

| Nivel | Qué se prueba |
| --- | --- |
| U | Serialización canónica del evento (orden de claves estable, fechas en ISO-8601 UTC, sin espacios); vector conocido: para un evento fijo y `hash_anterior = '0'*64` el hash esperado está escrito literalmente en la prueba; el verificador recorre una cadena en memoria y reporta el **primer** evento alterado, eliminado o insertado fuera de orden. |
| I | La inserción concurrente (N transacciones en paralelo) produce una cadena válida gracias al `pg_advisory_xact_lock`. |
| I | El rol de base de datos de la aplicación **no puede** hacer `UPDATE` ni `DELETE` sobre `bitacora` (se espera error de permisos o del trigger) (BR-71). |
| I | **Detección de alteraciones:** con una conexión de superusuario (solo disponible en la base de pruebas) se modifica el campo `despues` de un evento intermedio; la verificación de integridad reporta ese `id`. Variantes: borrar un evento, modificar el `hash` almacenado, modificar el primer y el último evento. |
| I | La verificación exige `AUDITORIA · VERIFICAR` y su resultado queda en la bitácora (BR-73). |
| I | La exportación a CSV respeta los filtros; **toda** exportación del sistema (bitácora, SIG, listados) deja su propio evento en la bitácora (BR-74): una prueba recorre las rutas de exportación y falla si alguna no registra el evento. |
| U | **Sello diario** (BR-75): con `RelojFijo` a las 23:59 de Panamá, el caso de uso toma el último `id` y el último `hash` de la bitácora, guarda una fila en `sello_bitacora`, crea una notificación `SELLO_BITACORA` para cada usuario con `AUDITORIA · VERIFICAR` (falso `NotificacionesEnMemoria`) y los registra en `notificados`. El verificador, con un sello como entrada, informa «Alterada» si el evento del sello ya no existe (truncado) o si su hash actual no coincide con el del sello (recálculo completo). |
| I | Con superusuario: se eliminan los últimos eventos, o se modifica un evento y se **recalculan todos los hashes siguientes**; la verificación sin sello no lo detecta y la verificación con el sello guardado sí (CA-BIT-08, CA-BIT-09). El job del sello genera una fila por día; solo quien tiene `AUDITORIA · VERIFICAR` descarga el sello. |
| E | El auditor ejecuta la verificación desde la interfaz y ve el resultado "cadena íntegra"; descarga el sello y exporta CSV. |

### 3.10 Extractor de datos desde PDF (BR-05 a BR-07, BR-25, BR-90)

El PDF **no se almacena** (BR-06): el adaptador `ExtractorPdf` lee el archivo en memoria, extrae su texto, aplica las reglas de extracción del tipo (`regla_extraccion`, BR-25), calcula el SHA-256 y devuelve los valores propuestos. Las pruebas usan los **PDF de ejemplo** de §6 como fixtures.

| Nivel | Qué se prueba |
| --- | --- |
| U | El **motor de reglas** con `ExtractorPdfFalso` (texto en memoria): una regla `ETIQUETA` toma el texto que sigue a la etiqueta hasta el fin de línea; una regla `PATRON` toma el primer grupo de captura; un campo **sin regla**, con la regla desactivada o cuyo valor no aparece queda **vacío**; los valores se normalizan al tipo del campo (`B/. 1,500.00` → `1500.00`, fechas, listas) y un valor que no se puede normalizar queda vacío; el proveedor/acreedor se busca por identificación y queda vacío si no existe. Validación de las reglas: el campo debe ser una columna base del tipo o una clave de sus campos adicionales; una sola regla por campo; un patrón debe compilar y tener un grupo de captura; `ETIQUETA` exige etiqueta. |
| U | El caso de uso de extracción no crea documentos, movimientos ni eventos `documento.registrar` y no consume correlativos; devuelve los valores propuestos, el nombre y el SHA-256 del archivo y, si existe un documento con el mismo `pdf_origen_sha256`, la advertencia de duplicado (BR-07). El registro posterior aplica las mismas validaciones que un registro manual (BR-05) y guarda solo `pdf_origen_nombre` y `pdf_origen_sha256`. |
| I | El adaptador real con los fixtures: `memo-dg.pdf` y `oc-papelera.pdf` devuelven exactamente los valores de CA-EXT-02 y el SHA-256 escrito en la prueba; `oc-sin-centro.pdf` deja vacíos `centro_costo` y el proveedor/acreedor (CA-EXT-03); `escaneado.pdf` se rechaza con `422` por no tener texto seleccionable (CA-EXT-04); `foto.jpg`, `falso.pdf` (sin la firma `%PDF-`) y `grande.pdf` (más que `pdf_max_mb`) se rechazan con `422` (CA-EXT-05). |
| I | **El archivo no queda guardado** (CA-EXT-07): después de extraer y registrar, ninguna tabla contiene los bytes del PDF (la prueba busca una cadena única del fixture en un volcado de la base de pruebas), el directorio temporal del proceso no contiene ninguna copia (se ejecuta con `TMPDIR` apuntando a un directorio vacío propio de la prueba y se comprueba que sigue vacío) y no existe ninguna ruta de descarga ni de adjuntos. La extracción exige `REGISTRO · CREAR` con alcance del tipo (`403` sin él). |
| I | **Duplicado por hash** (CA-EXT-08): registrar desde `memo-dg.pdf`, volver a extraer el mismo archivo con otro nombre y comprobar la advertencia con el número anterior, sin límite de 7 días, que no bloquea y que queda en la bitácora; un PDF distinto no la genera. La consulta usa el índice `(pdf_origen_sha256)`. |
| C | El formulario de registro se **prellena** con la respuesta de extracción (MSW), deja vacíos los campos sin valor, permite corregir cualquier valor antes de confirmar, muestra la advertencia de duplicado y, ante un PDF sin texto, muestra el mensaje y deja el formulario manual. |
| E | El registrador carga `memo-dg.pdf`, revisa y corrige el formulario prellenado, confirma y ve en la ficha el nombre y el hash del PDF de origen, sin opción de descarga. |

### 3.11 Indicadores del SIG con datos sembrados (BR-24, BR-62, BR-65, BR-80 a BR-83)

Las fórmulas de cada indicador están en [08-indicadores-sig.md](08-indicadores-sig.md); los valores esperados de la prueba se calculan a mano con esas fórmulas. Todos los montos están en B/., sin conversión (BR-81).

| Nivel | Qué se prueba |
| --- | --- |
| U | Las funciones puras de cálculo (promedios, porcentajes de cumplimiento, tasas de devolución y rechazo) con datos en memoria, incluidos los casos con divisor cero. |
| I | **Escenario sembrado** `escenarioSig` (`apps/api/test/semillas/escenario-sig.ts`): un conjunto pequeño y **calculable a mano** (≈ 20 documentos de ambas categorías, registrados en MESA y tramitados en dos oficinas, con aprobaciones, devoluciones a una etapa y a la oficina de origen, rechazos, vencimientos, 2 anulados y montos en B/.) y un `RelojFijo`. Cada indicador tiene su valor esperado escrito en la prueba: volumen por período/oficina/categoría/tipo, tiempo promedio por trámite y por oficina, cumplimiento de plazos, cuellos de botella, carga por oficina y por responsable, tasas de devolución y rechazo, montos en trámite (suma directa de `monto`) y agrupación por **clase de valor** del tipo (BR-24). |
| I | BR-82: los anulados no afectan tiempos ni cumplimiento y aparecen en su contador propio. BR-83: un documento devuelto a la oficina de origen se cuenta en esa oficina y aparece *con el registrador*. BR-80: no existe ninguna ruta para cargar cifras manualmente. BR-62: un documento confidencial se cuenta en los totales, pero no aparece en el detalle para quien no puede verlo. BR-65: con `SIG · VER` de oficina `PROPIA`, cada jefe obtiene solo los indicadores de su oficina (también si filtra por otra), y con `TODAS` se obtienen los de todas (CA-SIG-07). RBAC: solo quienes tienen `SIG · VER` acceden. Los cortes de período usan la hora de Panamá (BR-90). |
| C | El tablero muestra los valores devueltos por MSW, con montos `B/. 1,234.56`, y aplica los filtros (período, oficina, categoría, tipo); un jefe solo ve su oficina en el filtro. |
| E | Con la semilla E2E, el tablero muestra los totales esperados a Gerencia y los de su oficina a un jefe. |

### 3.12 Parámetros y catálogos de configuración (BR-42, BR-46, BR-90, #17, #29)

| Nivel | Qué se prueba |
| --- | --- |
| U | Cada caso de uso lee sus valores del puerto `Parametros` y no de constantes ni de variables de entorno: con `ParametrosEnMemoria` se cambian `plazo_oficina_dias`, `semaforo_porcentaje_aviso`, `pdf_max_mb`, `login_max_intentos` y `login_bloqueo_minutos`, y el resultado cambia en consecuencia (CA-CFG-06). **Rangos de BR-90** con `it.each` en los límites (CA-CFG-05): `zona_horaria` solo `America/Panama` en el MVP; `plazo_oficina_dias` entero de 1 a 365; `semaforo_porcentaje_aviso` de 1 a 99; `pdf_max_mb` de 1 a 50; `job_plazos_minutos` de 1 a 1440; `login_max_intentos` de 1 a 20; `login_bloqueo_minutos` de 1 a 1440; `sig_meta_a_tiempo` de 1 a 100; valores no enteros rechazados. Motivos: cada acción acepta solo motivos activos de su tipo. Feriados: fecha única. Áreas: toda oficina activa tiene jefe (BR-42). |
| I | Cambiar un parámetro exige `ADMINISTRACION · CONFIGURAR` (`403` sin él) y deja un evento con `entidad = parametro`, `entidad_id = <clave>`, `antes` y `despues` (BR-63). Feriados, motivos, reglas de extracción y áreas se **desactivan** y nunca se borran (BR-50); cambiar un feriado dispara el recálculo de BR-46 (§3.7). La semilla de producción tiene los valores por defecto de BR-90 (CA-CFG-04). |
| E | El administrador agrega un feriado y el vencimiento de un documento en curso se recalcula. |

### 3.13 Expedientes (BR-95, #30)

| Nivel | Qué se prueba |
| --- | --- |
| U | El código `EXP-AAAA-NNNNNN` lo asigna el sistema con su propia secuencia, que se reinicia cada año en hora de Panamá y no consume la de documentos; crear exige `EXPEDIENTES · CREAR`; asociar o desvincular exige `EXPEDIENTES · EDITAR` y poder ver el documento; la relación es una de `PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`; un documento activo no se asocia dos veces al mismo expediente; volver a vincular un documento desvinculado **reactiva** la fila existente. |
| I | Desvincular marca `documento_expediente.activo = false` y no borra la fila (BR-50); volver a vincular deja una sola fila con `activo = true` (BR-95); cada asociación, desvinculación y reactivación deja su evento en la bitácora (BR-70); asociar un documento que el usuario no puede ver responde `404`, y la consulta de un expediente no muestra ni cuenta los documentos que el usuario no puede ver, por confidencialidad o por oficina (BR-62, BR-65). |
| E | Crear un expediente, asociar dos documentos y verlos en la consulta del primero (CA-EXP-01, CA-GEX-02). |

## 4. Relación con los criterios de aceptación

- Cada `CA-xx` de [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md) tiene **al menos una prueba automatizada** de **E2E** o de **integración** cuyo nombre empieza por ese identificador.
- Se prefiere E2E cuando el criterio describe algo que ve el usuario; integración cuando describe un comportamiento de la API o de los datos (p. ej. "no hay números repetidos").
- Un script de trazabilidad (`pnpm trazabilidad`) extrae los identificadores `BR-xx` de 03 y `CA-xx` de 09, busca su mención en los nombres de prueba y genera `trazabilidad.md` como artefacto de CI. La trazabilidad es **incremental**, para que la CI no esté en rojo hasta terminar el proyecto: la consistencia **falla siempre** (una prueba, o la línea **Verifica** de un escenario de 09, cita un identificador que no existe, o alguna regla de 03 no tiene escenario en 09), y «sin prueba» falla solo para los `CA-xx` listados en `exigidos` de `trazabilidad.config.json` y para las `BR-xx` de su línea **Verifica**; para esos criterios solo cuentan los títulos de pruebas de integración (`*.int.test.ts`) y E2E (`*.spec.ts`), y las pruebas unitarias y de componentes que no demuestran un criterio llevan el prefijo `TEC:` (§5.2). Cada PR agrega a `exigidos` los criterios que completa. CA-INF-01 se exige desde #14; CA-INF-02 se agrega al completarse #19, el último issue que aporta filas a su tabla; CA-INF-03 queda exento porque se comprueba revisando el PR en GitHub (§8.2), no con una prueba. Al terminar el MVP, `exigidos` contiene todos los criterios salvo CA-INF-03.
- Un CA solo se considera cumplido cuando su prueba está en verde en `main`.

## 5. Convenciones

### 5.1 Ubicación y nombre de los archivos

| Tipo | Ubicación | Nombre |
| --- | --- | --- |
| Unitaria (dominio, aplicación, shared) | Junto al archivo probado | `<archivo>.test.ts` |
| Integración (repositorios, API, extractor) | `apps/api/test/integracion/` reflejando la estructura de `src/` | `<tema>.int.test.ts` |
| Concurrencia | `apps/api/test/integracion/` | `<tema>.concurrencia.int.test.ts` |
| Contrato de puertos | `apps/api/test/contratos/` | `<puerto>.contrato.ts` |
| Componentes | Junto al componente en `apps/web/src/features/**` | `<Componente>.test.tsx` |
| E2E | `e2e/` en la raíz del monorepo, una carpeta por módulo | `<flujo>.spec.ts` |
| Rendimiento | `perf/` en la raíz | `<escenario>.perf.ts` |

Vitest usa **proyectos** (la opción `test.projects` de `vitest.config.ts`; Vitest 5 ya no usa `vitest.workspace.ts`): `unit` (`**/*.test.ts` de dominio, aplicación y shared), `integration` (`**/*.int.test.ts`) y `web` (`**/*.test.tsx`, entorno `jsdom`). En CI, `unit` ejecuta los proyectos `unit` y `web`, e `integration` ejecuta todos los proyectos (§8.1).

### 5.2 Nombres de las pruebas

- El `describe` nombra la unidad o el caso de uso; cada `it`/`test` **empieza por el identificador** de la regla o criterio, seguido de dos puntos y el comportamiento esperado en presente:

```ts
describe('AprobarEtapa', () => {
  it('BR-33: aprobar en la última etapa finaliza el documento', ...);
  it('BR-33: aprobar con un campo requerido vacío falla con ValidacionEtapaIncumplida', ...);
  it('BR-37: quien aprobó la etapa anterior también puede aprobar la siguiente', ...);
});

test('CA-TRA-07: el aprobador devuelve un documento a la etapa 1 con motivo y comentario', ...);
```

- Una prueba que cubre varias reglas las cita todas: `BR-35, BR-49: devolver reinicia el plazo en la oficina de destino`.
- Las pruebas técnicas sin regla asociada (p. ej. mapeo de errores) usan el prefijo `TEC:`.

### 5.3 Fábricas, builders y semillas

| Pieza | Ubicación | Uso |
| --- | --- | --- |
| **Builders de dominio** | `apps/api/test/builders/` | Construyen entidades válidas por defecto en memoria, con métodos fluidos para variar solo lo relevante: `unDocumentoValor().conMonto('15000.00').registradoPor(ana).build()`. |
| **Fábricas de persistencia** | `apps/api/test/fabricas/` | Insertan en la BD de pruebas datos válidos con sus dependencias: `crearTipo(db, { categoria: 'VALOR' })`, `crearArea(db, { jefe })`, `crearUsuarioConRoles(db, ['APROBADOR'])`, `crearDocumentoEnTramite(db, { etapa: 2 })`, `crearDocumentoDevueltoAOrigen(db, { registrador })`. Devuelven la fila creada. |
| **Sesiones de prueba** | `apps/api/test/auth.ts` | `sesionDe(usuario)` crea una sesión de Better Auth y devuelve las cabeceras (cookie) para `app.request()`. |
| **Datos de la interfaz** | `apps/web/src/test/msw/` | *Handlers* de MSW y datos de ejemplo construidos y **validados con los esquemas Zod** de `packages/shared`, para que los mocks no se desvíen del contrato real. |
| **Semillas** | `apps/api/src/infraestructura/db/semillas/` | `base` (parámetros de BR-90, feriados, motivos, roles, permisos con su alcance de oficina, áreas con su jefe, tipos con su clase de valor, reglas de extracción y flujos), `e2e` (los usuarios de 09 §2 con contraseñas conocidas y documentos en cada estado), `sig` (escenario de §3.11) y `volumen` (100 mil documentos, §7.1). Son idempotentes y deterministas (generador con semilla fija). |

Reglas: los valores por defecto de builders y fábricas siempre son **válidos**; la prueba solo explicita lo que importa para su aserción; los identificadores y correos se generan únicos para que las pruebas puedan correr en paralelo.

### 5.4 Aislamiento de la base de datos

1. **Una base por worker:** el `globalSetup` de la suite de integración levanta PostgreSQL (Testcontainers en local; en CI se usa el servicio del job), ejecuta las migraciones una sola vez en `sgd_plantilla` y cada worker de Vitest crea `sgd_test_<worker>` con `CREATE DATABASE … TEMPLATE sgd_plantilla`. Esto evita conflictos entre workers sin reaplicar migraciones.
2. **Por defecto, transacción por prueba:** cada prueba corre dentro de una transacción que se revierte al final (`conRollback`); los casos de uso reciben esa transacción como unidad de trabajo (las transacciones internas pasan a ser *savepoints*).
3. **Excepción, limpieza explícita:** las pruebas que necesitan commits reales (concurrencia, *advisory locks*, job de plazos y recálculo de feriados, job del sello, cadena de bitácora) se marcan con `describe.sequential` y limpian con `TRUNCATE … RESTART IDENTITY CASCADE` en `afterEach`, volviendo a cargar la semilla `base`.
4. **Archivos:** ninguna prueba necesita un almacén de archivos, porque el SGD no guarda PDF. Las pruebas del extractor leen los fixtures de solo lectura y verifican, con un `TMPDIR` propio y vacío, que el proceso no escribe ninguna copia del archivo.
5. **E2E:** el Compose de pruebas parte de un volumen `pgdata` vacío, aplica migraciones y las semillas `base` + `e2e`. Cada prueba crea sus propios documentos por la API (fixtures de Playwright) con asuntos únicos, de modo que no dependen del orden.

## 6. Datos de prueba y entornos

| Entorno | Base de datos | Uso |
| --- | --- | --- |
| Local, unitarias y componentes | Ninguna | `pnpm test` |
| Local, integración | Contenedor efímero de Testcontainers | `pnpm test:int` (requiere Docker) |
| CI, integración | Servicio `postgres` del job | Job `integration` |
| Local y CI, E2E | `docker compose -f docker-compose.yml -f docker-compose.test.yml` | `pnpm test:e2e` |
| Rendimiento | Compose con la semilla `volumen` | Job nocturno `perf` |

**`.env.test`** se versiona y contiene solo valores ficticios (nunca secretos reales):

| Variable | Valor de prueba | Propósito |
| --- | --- | --- |
| `NODE_ENV` | `test` | |
| `DATABASE_URL` | la del servicio de CI o la que inyecta Testcontainers | |
| `BETTER_AUTH_SECRET` | cadena ficticia de 32+ caracteres | |
| `BETTER_AUTH_URL` | `http://localhost:3000` | |
| `TZ` | `UTC` | determinismo de fechas: el proceso trabaja en UTC y la hora de Panamá solo se aplica a través del parámetro `zona_horaria` |
| `JOB_SEMAFORO_ACTIVO` | `false` | el job se dispara a mano en las pruebas |
| `RELOJ_FIJO` | vacío; en E2E, una fecha ISO | fija el `Reloj` del servidor; **la API rechaza arrancar con esta variable si `NODE_ENV=production`** |

Los valores configurables **no** van en variables de entorno: son parámetros de la tabla `parametro` (BR-90), y el dominio los lee a través del puerto `Parametros`. La semilla `base` de pruebas carga `zona_horaria = America/Panama`, `plazo_oficina_dias = 30`, `semaforo_porcentaje_aviso = 75`, `pdf_max_mb = 20`, `job_plazos_minutos = 15`, `login_max_intentos = 5`, `login_bloqueo_minutos = 15` y `sig_meta_a_tiempo = 90`, los mismos valores de la semilla de producción (CA-CFG-04). Una prueba que necesita otro valor lo cambia en su propia transacción (integración) o en `ParametrosEnMemoria` (unitaria).

**PDF de ejemplo.** Los fixtures del extractor viven en `test/fixtures/pdf/`, son de solo lectura y tienen su SHA-256 documentado en `test/fixtures/pdf/SHA256SUMS`, que la prueba compara antes de usarlos. Son los de 09 §2: `memo-dg.pdf` y `oc-papelera.pdf` (texto seleccionable con las etiquetas de las reglas sembradas), `oc-sin-centro.pdf` (falta una etiqueta y el RUC no existe), `escaneado.pdf` (solo imagen, sin texto), `falso.pdf` (sin la firma `%PDF-`), `foto.jpg` y `grande.pdf` (21 MB; se genera en el `globalSetup` para no versionar un archivo grande). Cada fixture se genera con un script versionado (`test/fixtures/pdf/generar.ts`) para poder reconstruirlo si cambian las reglas de extracción de la semilla.

## 7. Pruebas no funcionales mínimas

### 7.1 Rendimiento

Se ejecutan en el job nocturno `perf` (y a demanda), no en cada PR, sobre el Compose con la semilla `volumen`: **100 mil documentos** repartidos en ambas categorías, 20 tipos, 3 años y 4 oficinas, con movimientos y bitácora proporcionales.

**Objetivos aprobados por el product owner:** con 100 mil documentos, la **búsqueda** responde con **p95 < 2 s** y el **SIG** con **p95 < 3 s**.

| Escenario | Medición | Objetivo |
| --- | --- | --- |
| Búsqueda por número | p95 de `GET /api/v1/documentos?numero=` | < 2 s |
| Búsqueda combinada (tipo + estado + rango de fechas + texto en asunto/descripción) con paginación, con 10 usuarios concurrentes | p95 | < 2 s |
| Búsqueda por un campo de `datos_extra` | p95 | < 2 s |
| Búsqueda de un jefe con alcance de oficina `PROPIA` (BR-65) | p95 | < 2 s |
| Tablero del SIG para un año completo, sin filtros, con filtros por oficina/tipo y como jefe de una oficina | p95 | < 3 s |
| Job de plazos sobre todos los documentos en curso, incluido el recálculo completo tras cambiar un feriado (BR-46) | duración total | se mide y se informa; debe terminar dentro del intervalo `job_plazos_minutos` para que dos ejecuciones no se solapen |

Además, una prueba de integración ejecuta `EXPLAIN` sobre las consultas de búsqueda, bandeja y SIG con la semilla `volumen` y falla si aparece un `Seq Scan` sobre `documento` o `movimiento` en las consultas filtradas. La herramienta de carga es **k6**; el resultado (JSON + resumen) se publica como artefacto. **Una regresión** (un objetivo incumplido, o un empeoramiento mayor al 20 % respecto a la última ejecución) **abre un issue y no bloquea** el merge: `perf` no es un check requerido (§8.2).

**Tamaño de la SPA.** El job `build` ejecuta `pnpm presupuesto` después de compilar y falla si la carga inicial (lo que pide `index.html`: script de entrada, hoja de estilos y `modulepreload`) pasa de **160 KB** comprimidos con gzip, o si alguna sección que se descarga al abrirla pasa de **40 KB**. Cada sección de la SPA se carga con `React.lazy` ([13](13-plan-de-mejora.md) fase 3). Los límites están en `scripts/presupuesto-bundle.ts`; subirlos es una decisión explícita del PR que lo haga.

**Accesibilidad.** La E2E revisa con axe (`@axe-core/playwright`, reglas WCAG 2.1 A y AA) la pantalla de inicio de sesión y cada sección del menú con la sesión del administrador (`e2e/accesibilidad.ts`). Falla con cualquier problema de impacto grave o crítico. Antes de analizar espera a que terminen las animaciones que no son infinitas, porque a mitad de una animación de entrada el contraste medido no es el real ([13](13-plan-de-mejora.md) fase 6).

### 7.2 Seguridad

| Verificación | Cómo | Dónde |
| --- | --- | --- |
| Dependencias vulnerables | `pnpm audit --audit-level=high` | Job `security` (requerido) |
| Secretos en el repositorio | `gitleaks` | Job `security` |
| Cabeceras HTTP | Prueba de integración con `app.request()`: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy` y `Strict-Transport-Security` (detrás de HTTPS) | Job `integration` |
| Cookies de sesión | La cookie de Better Auth es `HttpOnly`, `SameSite` y `Secure` fuera de desarrollo | Job `integration` |
| CSRF | Una petición que cambia estado sin el origen o token válido se rechaza | Job `integration` |
| Validación de entrada | Cuerpos con campos desconocidos, tipos incorrectos o tamaños excesivos devuelven `400`/`422` sin filtrar detalles internos (sin *stack traces*) | Job `integration` |
| Carga de PDF para extraer | Tipo, firma `%PDF-` y tamaño máximo; el límite se aplica antes de leer todo el cuerpo; el archivo no se escribe en disco; el nombre original se guarda solo como texto y se escapa al mostrarlo; un patrón de extracción costoso no bloquea la API (tiempo máximo por regla) | Job `integration` |
| Inyección SQL | Búsquedas con caracteres especiales (`'`, `%`, `;--`) devuelven resultados correctos y no errores | Job `integration` |

## 8. Pipeline de CI (GitHub Actions)

### 8.1 Jobs

Workflow `.github/workflows/ci.yml`, se ejecuta en cada `pull_request` hacia `main` y en cada `push` a `main`. Usa `pnpm` con caché y Node 22 (LTS, con soporte hasta abril de 2027).

| Job | Depende de | Pasos principales |
| --- | --- | --- |
| `lint` | — | ESLint, Prettier (`--check`), `pnpm trazabilidad` (§4) |
| `typecheck` | — | `tsc -b` en todo el monorepo (TypeScript estricto) |
| `unit` | — | Vitest proyectos `unit` y `web` con cobertura; **exige aquí** los umbrales de dominio (90 %) y aplicación (80 %) de §9 |
| `integration` | — | Servicio `postgres:16`; Vitest con **todos** los proyectos (`unit`, `web` e `integration`), cobertura y JUnit; **exige aquí** el umbral global (70 %) de §9, que mide lo que solo cubre la integración (adaptadores, repositorios). No hace falta un job que una las coberturas |
| `security` | — | `pnpm audit --audit-level=high`, `gitleaks`. No usa `dependency-review-action`: en un repositorio privado requiere GitHub Advanced Security |
| `build` | `lint`, `typecheck` | `vite build` de `apps/web`, build de `apps/api`, `docker build` de la imagen |
| `e2e` | `build` | `docker compose … up -d --wait` con la imagen construida; semillas; Playwright (Chromium); `compose down -v` |
| `perf` | — | Solo en `schedule` (nocturno) y `workflow_dispatch` (§7.1); no es requerido y una regresión abre un issue |
| `e2e-navegadores` | — | Solo nocturno: Playwright en Firefox y WebKit |

### 8.2 Condiciones para hacer merge

No se usa protección de rama en GitHub (decisión del product owner, 2026-12-09): las condiciones son una **convención** que cumple quien revisa y fusiona.

- **Checks esperados:** `lint`, `typecheck`, `unit`, `integration`, `security`, `build` y `e2e`. Todos en verde antes de fusionar; el PR muestra los que fallan.
- La rama del PR debe estar **actualizada** con `main` antes del merge.
- Al menos **una revisión humana**. La revisión de un agente revisor (`requesting-code-review`) es previa y no la sustituye.
- El PR cierra su issue (`Closes #n`) y sigue la plantilla del repositorio.
- Sin `push` directo ni `force push` a `main` (por convención); merge por *squash*, que **siempre hace un humano** ([12-metodologia-desarrollo.md](12-metodologia-desarrollo.md)): ningún agente integra en `main`.
- Prohibido integrar con pruebas marcadas `skip`/`only`: una regla de ESLint (`vitest/no-disabled-tests`, `vitest/no-focused-tests`, `playwright/no-skipped-test`, `playwright/no-focused-test`) lo detecta en `lint`.
- Una prueba inestable (*flaky*) no se reintenta en silencio: Playwright tiene `retries: 1` solo en CI y cualquier prueba que pase en el reintento se reporta como *flaky* y abre un issue.

### 8.3 Artefactos

| Artefacto | Job | Retención |
| --- | --- | --- |
| Reporte de cobertura (`lcov` + HTML) de `unit` e `integration`, y su resumen en el resumen del job (`$GITHUB_STEP_SUMMARY`, visible en la pestaña *Checks* del PR; no comenta en el PR, así no hacen falta permisos de escritura y funciona en PR desde forks) | `unit`, `integration` | 14 días |
| Reportes JUnit de Vitest | `unit`, `integration` | 14 días |
| Reporte HTML de Playwright, **trazas** (`trace: 'retain-on-failure'`), capturas y videos de las pruebas fallidas | `e2e` | 14 días |
| Logs de los contenedores (`docker compose logs`) si falla | `e2e` | 7 días |
| `trazabilidad.md` (matriz BR/CA → pruebas) | `lint` | 30 días |
| Resultados de k6 | `perf` | 90 días |

## 9. Cobertura mínima

Medida con `@vitest/coverage-v8` (líneas y ramas). El job falla si no se alcanza el umbral.

| Ámbito | Ruta | Mínimo |
| --- | --- | --- |
| Dominio | `apps/api/src/dominio/**` | **≥ 90 %** |
| Aplicación (casos de uso) | `apps/api/src/aplicacion/**` | **≥ 80 %** |
| Global (api + web + shared) | todo, excepto migraciones, semillas, archivos de configuración y código generado | **≥ 70 %** |

La cobertura es un piso, no un objetivo: una línea cubierta sin aserción significativa no cuenta como probada. Los umbrales solo pueden subir; bajarlos exige un ADR.

## 10. Resumen de responsabilidades

| Pregunta | Respuesta |
| --- | --- |
| ¿Dónde se prueba una regla de negocio pura? | Unitaria, con puertos falsos |
| ¿Dónde se prueba un `CHECK`, un trigger o la concurrencia? | Integración, con PostgreSQL real |
| ¿Dónde se prueba que la API niega un acceso o filtra por oficina? | Integración, con `app.request()` |
| ¿Dónde se prueba la extracción de un PDF? | Unitaria para las reglas (texto en memoria); integración con los PDF de ejemplo |
| ¿Dónde se prueba un formulario dinámico? | Componente (y un E2E del recorrido) |
| ¿Dónde se demuestra un `CA`? | E2E o integración, con el `CA-xx` en el nombre |
| ¿Quién garantiza que todo esto se cumple? | El pipeline: sin checks en verde no hay merge |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Zona horaria como parámetro, `ON CONFLICT` en la numeración, segregación por pasada, sello diario de la bitácora; puntos abiertos P-01 a P-05 |
| 0.3 | 2026-12-08 | Alineado con 03 y 04 v0.3 y 09 v0.3: sin estado `REGISTRADO` ni acción `ENVIAR` (tabla de 6 estados × 8 acciones); plazo de 30 días hábiles por oficina, también en la oficina de origen, con días hábiles completos, aviso a los 22 días y recálculo por feriados (BR-45 a BR-49); montos solo en B/., sin puerto de tipo de cambio; las pruebas del almacenamiento y del hash de los PDF se reemplazan por las del extractor, con PDF de ejemplo como fixtures (§3.10), y desaparecen el volumen `pdfs` y `PDF_DIR`; alcance de oficina `PROPIA`/`TODAS` en RBAC, SIG y expedientes (BR-65); rangos de BR-90, jefe obligatorio (BR-42), avisos de configuración (BR-43) y expedientes (BR-95); objetivos de rendimiento aprobados (búsqueda p95 < 2 s y SIG p95 < 3 s con 100 mil documentos; una regresión abre un issue y no bloquea). P-01 a P-05 quedan resueltos y se elimina la sección de puntos abiertos |
| 0.4 | 2026-12-09 | Ajustes al implementar el issue #14: la trazabilidad es incremental (§4, `trazabilidad.config.json` con los CA exigidos); Vitest 5 usa `test.projects` en lugar de `vitest.workspace.ts` (§5.1); se quita `dependency-review-action` (§7.2, §8.1) porque exige GitHub Advanced Security en repositorios privados; §8.1 indica en qué job se exige cada umbral de cobertura; Node 22; §5.1: en CI `unit` ejecuta `unit` y `web` e `integration` ejecuta todos los proyectos; §8.3: el resumen de cobertura va en el resumen del job y no en un comentario del PR |
| 0.5 | 2026-12-09 | §8.2: sin protección de rama (decisión del product owner): los checks y la revisión humana son una convención y no una regla de GitHub; la trazabilidad agrega CA-INF-02 al completarse #19 |
| 0.6 | 2026-12-10 | Trazabilidad endurecida (§4): para los CA exigidos y las BR de su línea Verifica solo cuentan los títulos de pruebas de integración y E2E; las pruebas técnicas unitarias o de componentes usan `TEC:` |
| 0.7 | 2026-12-14 | §7.1: presupuesto de tamaño de la SPA en el job `build` (carga inicial ≤ 160 KB y cada sección ≤ 40 KB, gzip), del plan de mejora ([13](13-plan-de-mejora.md) fase 3) |
| 0.8 | 2026-12-14 | §7.1: revisión de accesibilidad con axe en la E2E (inicio de sesión y cada sección; falla con impacto grave o crítico) |
