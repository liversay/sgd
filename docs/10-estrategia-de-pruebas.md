---
title: "SGD — Estrategia de pruebas"
version: "0.2"
date: 2026-12-06
---

# Estrategia de pruebas

Este documento define cómo se prueba el SGD: los niveles de prueba, las herramientas, qué se prueba en cada área crítica, las convenciones y el pipeline de CI. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md); los criterios de aceptación (`CA-xx`), en [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md). La arquitectura que hace posibles estas pruebas está en [02-arquitectura.md](02-arquitectura.md) y el stack en [ADR-001](decisiones/ADR-001-stack.md).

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
| **Unitarias** | Vitest; puertos falsos en memoria (`RelojFijo`, `CalendarioHabilEnMemoria`, `ParametrosEnMemoria`, `TipoCambioEnMemoria`, `DocumentoRepositorioEnMemoria`, `BitacoraEnMemoria`, `AlmacenArchivosEnMemoria`, `EnvioSellosEnMemoria`) | Entidades, value objects y reglas del dominio (`apps/api/src/dominio`); casos de uso (`apps/api/src/aplicacion`); esquemas Zod de `packages/shared` | No abre conexiones, no lee archivos reales, no usa Hono ni Drizzle | Suite completa < 30 s |
| **Integración** | Vitest + PostgreSQL real: **Testcontainers** en local y **servicio Docker** (`services: postgres`) en CI; Hono `app.request()` | Repositorios Drizzle, migraciones, `CHECK`, triggers, índices, transacciones y concurrencia; la API completa (middleware de sesión, RBAC, Zod, mapeo de errores, bitácora) sin levantar un servidor HTTP | No usa navegador; no mockea la base de datos | Suite completa < 5 min |
| **Componentes** | Vitest (entorno `jsdom`) + Testing Library + **MSW** + `user-event` | Pantallas y componentes de `apps/web`: formularios dinámicos, bandejas, semáforo, menús por categoría, ocultamiento de acciones según permisos, invalidación de TanStack Query | No llama a la API real; las respuestas de MSW se construyen con los esquemas de `packages/shared` | Suite completa < 2 min |
| **E2E** | Playwright (Chromium en CI; Firefox y WebKit en el job nocturno) sobre **Docker Compose** (`api` sirviendo la SPA compilada + `db` + volumen `pdfs`) | Recorridos de usuario de punta a punta que demuestran los `CA-xx`: registrar, tramitar, devolver (a una etapa o al registrador), reasignar, rechazar, anular, consultar y gestionar expedientes, auditar, ver el SIG, configurar catálogos y parámetros | No prueba combinaciones exhaustivas (eso es trabajo de los niveles inferiores) | Suite completa < 10 min |

### 2.1 Puertos falsos y pruebas de contrato

Los falsos en memoria viven en `apps/api/test/falsos/` e implementan los mismos puertos que la infraestructura (ver [02-arquitectura.md §3](02-arquitectura.md)). Para que no se desvíen del comportamiento real, cada puerto tiene una **suite de contrato** (`*.contrato.ts`) que se ejecuta dos veces: contra el falso (en la suite unitaria) y contra el adaptador Drizzle o de archivos (en la suite de integración). Si el falso y el adaptador no cumplen el mismo contrato, falla la integración.

## 3. Qué probar en cada nivel: áreas críticas

Leyenda: **U** unitaria · **I** integración · **C** componente · **E** E2E.

### 3.1 Numeración concurrente sin huecos (BR-01 a BR-03, BR-90)

| Nivel | Qué se prueba |
| --- | --- |
| U | Formato `SGD-AAAA-NNNNNN` (relleno a 6 dígitos); el año `AAAA` se obtiene del `Reloj` **en la zona horaria de la organización** que da el puerto `Parametros` (BR-02, BR-90), no en UTC: con `RelojFijo` en `2027-01-01T04:30Z` y `zona_horaria = America/Panama` el año es 2026, y en `2027-01-01T05:00:05Z` es 2027; el número no se puede modificar en la entidad (BR-03); el caso de uso pide el número al puerto `SecuenciaDocumento` dentro de la transacción. |
| I | La sentencia del modelo, `INSERT INTO secuencia_documento (anio, ultimo) VALUES ($1, 1) ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_documento.ultimo + 1 RETURNING ultimo`, incrementa de uno en uno; el primer registro de un año crea la fila con `ultimo = 1` (reinicio en `000001`); **varios primeros registros del año en paralelo** no fallan por clave duplicada y dejan una sola fila (CA-RADM-09); restricción única `(anio, correlativo)`. |
| I | **Rollback no deja huecos:** un registro que falla después de obtener el número (p. ej. violación de `CHECK`) revierte también el incremento, y el siguiente registro recibe ese mismo correlativo. |
| I | **Prueba de concurrencia:** ver abajo. |
| E | `CA` de registro: el número aparece en pantalla y en el detalle, y un documento anulado conserva su número. |

**Prueba de concurrencia** (`apps/api/test/integracion/numeracion.concurrencia.int.test.ts`):

1. Partir de una base sin documentos del año y **sin la fila del año** en `secuencia_documento` (`RelojFijo` en una fecha fija), de modo que la carrera también cubra la creación de la fila por `ON CONFLICT`.
2. Lanzar **N = 50** registros en paralelo con `Promise.all`, cada uno en **su propia conexión** del pool (pool con al menos 10 conexiones) y mezclando ambas categorías (BR-02: el correlativo es global).
3. Forzar que **algunos fallen** después de obtener el número (p. ej. 5 con datos que violan el `CHECK`).
4. Verificar: los correlativos confirmados son exactamente `1..45`, sin repetidos y sin huecos; `secuencia_documento.ultimo = 45` y hay una sola fila del año; no hay errores de clave duplicada ni de interbloqueo.
5. Repetir el escenario 20 veces en el mismo test (`for`) para aumentar la probabilidad de detectar carreras.

Esta suite **no** usa aislamiento por transacción (necesita commits reales); usa limpieza por `TRUNCATE` (§5.4).

### 3.2 Validación dinámica de los campos adicionales (BR-18 a BR-23)

| Nivel | Qué se prueba |
| --- | --- |
| U | El generador del esquema Zod a partir de `campo_definicion` (en `packages/shared`): un caso por tipo de dato de BR-19 (`it.each`), con valores válidos e inválidos; `obligatorio`; `validacion` (`min`, `max`, `longitudMax`, `regex`); `lista` acepta solo una opción definida y `lista_multiple` solo un subconjunto; claves desconocidas rechazadas. |
| U | BR-20: clave única por tipo, inmutable y distinta de los nombres de columna base (`remitente`, `destinatario`, `asunto`, `monto`, `moneda_codigo`, `tercero_id`, `subtipo_documento_id`, `descripcion`, `fecha_vencimiento`; un caso por nombre con `it.each`). BR-21: **ningún** campo se elimina, tenga o no datos; solo se desactiva, y un campo desactivado no se exige ni se ofrece en registros nuevos. BR-22: un campo que pasa a obligatorio se exige al registrar o editar después del cambio, pero no invalida los documentos existentes al leerlos. BR-23: tipo o subtipo inactivo rechazado en registros nuevos. |
| I | `datos_extra` se guarda y se recupera con los tipos correctos (fechas, decimales como texto exacto); la API devuelve `422` con el detalle por campo cuando la validación falla; la consulta por `datos_extra` usa el índice GIN; no existe ninguna ruta para eliminar un campo (BR-21). |
| C | El formulario de registro muestra los campos del tipo en su `orden`, con el control adecuado a cada tipo de dato; no muestra los campos inactivos; muestra los mensajes de error por campo; al cambiar de tipo, cambia el formulario. |
| E | El administrador agrega un campo a un tipo y el formulario de registro lo muestra **sin reiniciar la aplicación** (outcome «sin cambios de código»). |

### 3.3 `CHECK` por categoría (BR-13, BR-14, BR-16, BR-24)

| Nivel | Qué se prueba |
| --- | --- |
| U | Las entidades `DocumentoAdministrativo` y `DocumentoValor` rechazan datos incompletos o cruzados; `fecha_vencimiento` es opcional en valor y prohibida en administrativo (BR-14); monto > 0 y con máximo 2 decimales (BR-16); subtipo perteneciente al tipo (BR-15); un tipo de categoría `VALOR` exige `clase_valor` (BR-24); la marca de confidencial se hereda del tipo y el registrador no la puede quitar si el tipo la exige (BR-08). |
| I | **La base de datos es la última barrera:** se insertan filas directamente con Drizzle, saltándose el dominio, y se espera el error de violación del `CHECK` con el nombre de la restricción. Matriz `it.each`: administrativo sin asunto; administrativo con monto; administrativo con `fecha_vencimiento`; valor sin tercero; valor con remitente; valor con `monto = 0`; valor con `monto < 0`; permiso con categoría y tipo a la vez (BR-60). Un caso válido por categoría confirma que el `CHECK` no rechaza de más. |
| I | La migración contiene las restricciones: la prueba consulta `pg_constraint` y verifica que existen. |

### 3.4 Transiciones de la máquina de estados (BR-32 a BR-35, BR-40, BR-41, BR-51, BR-52)

La máquina de estados completa se describe en [07-flujos-tramitacion.md](07-flujos-tramitacion.md); la tabla de la prueba debe coincidir con ella.

| Nivel | Qué se prueba |
| --- | --- |
| U | **Tabla exhaustiva** de `estado × acción` (7 estados × 9 acciones de `accion_tramite`: `REGISTRAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`): cada par se declara permitido (con su estado destino) o prohibido (con su error de dominio), y la prueba recorre toda la tabla. Así, agregar un estado o una acción sin decidir sus transiciones rompe la prueba. |
| U | BR-33: aprobar con las validaciones de la etapa incumplidas (campo requerido, adjunto, comentario) falla; aprobar en una etapa intermedia avanza; aprobar en la última finaliza. BR-34: rechazar exige un motivo de tipo `RECHAZO` y un comentario. BR-35: devolver exige un motivo de tipo `DEVOLUCION`, un comentario y un destino, que es una etapa **anterior** o el **registrador**; desde la etapa 1 solo se puede devolver al registrador; devolver a la misma etapa o a una posterior falla; al reenviar, el documento vuelve a la etapa de destino (o a la primera, si el destino era el registrador) y **recorre de nuevo** todas las etapas siguientes. BR-40: los estados terminales no aceptan acciones. BR-51: solo se anula en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`; anular un `FINALIZADO` falla aunque no sea terminal. BR-52: los datos se editan solo en `REGISTRADO` (registrador o usuario del área del registro con `REGISTRO · EDITAR`) o en `DEVUELTO` (quien quedó a cargo); en `EN_TRAMITE` el responsable de la etapa actual solo agrega adjuntos. BR-41: reasignar no cambia el estado ni reinicia el plazo. BR-31: el documento sigue con la versión de flujo con que empezó aunque exista una nueva. |
| I | Cada acción genera exactamente un `movimiento` y un evento de `bitacora` **en la misma transacción** (BR-39, BR-70): si falla la escritura de la bitácora, no queda ni el cambio de estado ni el movimiento. Los movimientos no se pueden modificar (BR-39). |
| I | API: `POST /api/v1/documentos/:id/acciones/{aprobar,rechazar,devolver,…}` devuelve `409` ante una transición inválida y `422` ante datos faltantes. |
| C | La pantalla de trámite muestra solo las acciones válidas para el estado (sin «Anular» en `FINALIZADO`), ofrece solo los motivos activos del tipo que corresponde a la acción y exige motivo, comentario y destino antes de enviar. |
| E | Recorridos completos: registrar → enviar → aprobar (n etapas) → finalizado → archivado; devolución a una etapa y reenvío; devolución al registrador, edición y reenvío; rechazo; anulación. |

### 3.5 Segregación de funciones y reasignación (BR-36, BR-37, BR-41)

| Nivel | Qué se prueba |
| --- | --- |
| U | Un usuario que aprobó la etapa *k* no puede aprobar la etapa *k+1* del mismo documento **en la misma pasada**; sí puede aprobar la etapa *k+2*. En un documento de valor, quien lo registró no puede aprobarlo en ninguna etapa. BR-36: actuar exige el rol responsable **y** el área de la etapa **y** el permiso; faltar cualquiera de los tres falla; si la etapa tiene un responsable asignado, solo él puede actuar. |
| U | BR-37 con devolución: una devolución abre una **pasada nueva**, de modo que las aprobaciones de la pasada anterior no bloquean; **reenviar no cuenta como aprobación** (CA-TRA-22). |
| U | BR-41: solo la jefatura del área de la etapa (`area.jefe_usuario_id`) con el permiso de reasignar asigna o reasigna, y solo a un usuario con el rol de la etapa; la reasignación genera un movimiento `REASIGNAR` con `usuario_destino_id` y no cambia `etapa_vence_en`; al desactivar un usuario, sus documentos asignados vuelven a la bandeja del área (`responsable_usuario_id` nulo). |
| I | La API devuelve `403` con un código de error específico (`SEGREGACION_FUNCIONES`) y no registra movimiento. |
| E | Un `CA` demuestra que el registrador de un documento de valor no ve el botón *Aprobar* y que la API lo rechaza si se intenta directamente; otro, que la jefatura reasigna un documento y solo el asignado puede actuar. |

### 3.6 Umbral de monto (BR-38, BR-81)

| Nivel | Qué se prueba |
| --- | --- |
| U | Con `TipoCambio` falso: monto en moneda extranjera × `tipo_cambio.valor` (unidades de moneda base por 1 unidad de la moneda), con el **último** tipo de cambio registrado en la fecha de registro o antes (BR-81); **casos límite** `umbral − 0,01` (no aplica), `umbral` (**sí aplica**, la comparación es `>=`) y `umbral + 0,01` (aplica); varios umbrales en el mismo flujo; documento administrativo nunca agrega etapa. |
| U | La etapa adicional ocupa su propio `orden` en el flujo, se salta cuando no aplica y queda sujeta a BR-36 y BR-37. El umbral se evalúa al **enviar** y se **reevalúa al reenviar** (un monto editado durante una devolución puede agregar o quitar la etapa, CA-TRA-20). |
| I | Conversión con `numeric` exacto (sin errores de coma flotante). Si la moneda no tiene **ningún** tipo de cambio, enviar a trámite falla con `422` y el documento sigue en `REGISTRADO`, sin movimiento `ENVIAR` (BR-81, CA-TRA-21). |
| E | Un documento de valor con monto igual o superior al umbral muestra la etapa adicional en su seguimiento y requiere esa aprobación para finalizar. |

### 3.7 Semáforo con reloj y calendario inyectables (BR-45 a BR-48)

El dominio nunca llama a `new Date()`: usa los puertos `Reloj`, `CalendarioHabil` y `Parametros` (zona horaria y porcentaje de aviso, BR-90).

| Nivel | Qué se prueba |
| --- | --- |
| U | Tabla `it.each` con `RelojFijo`, `CalendarioHabilEnMemoria` y `ParametrosEnMemoria`: una etapa con plazo *N* que comienza el día *D* vence al **final del N-ésimo día hábil posterior a D** en la zona horaria de la organización (BR-45); umbral de aviso `floor(N × porcentaje)` con los casos `N = 1, 2, 3, 4` al 75 % (umbrales 0, 1, 2, 3) y `N = 4` al 50 % (BR-46); *en tiempo* antes del umbral, *por vencer* desde el umbral hasta el vencimiento, *vencido* después; entrada en viernes con fin de semana de por medio; feriado dentro del plazo; feriado el día de vencimiento; entrada a las 22:30 de Panamá, que en UTC ya es el día siguiente; devolución y reenvío que reinician el plazo (BR-48). Los instantes de prueba evitan la frontera de un día hábil en curso (punto abierto P-02). |
| U | Cálculo de `etapa_vence_en` al entrar en una etapa; la reasignación no lo cambia (BR-41). BR-47: se genera un aviso **una sola vez** por transición: `ASIGNADO` al entrar en la bandeja, `POR_VENCER` y `DEVUELTO` al responsable (el usuario asignado o, si no hay, los usuarios del área con el rol de la etapa), `VENCIDO` también a la jefatura del área o, si no tiene jefe, a la del área padre, y `FINALIZADO`, `RECHAZADO` y `ANULADO` al registrador. |
| I | El job de plazos, ejecutado con `RelojFijo` avanzado manualmente, actualiza la columna `semaforo` y crea las `notificacion`; dos ejecuciones simultáneas no duplican avisos gracias al *advisory lock*; el uso del índice `(etapa_actual_id, semaforo)`. El intervalo del job se lee del parámetro `job_plazos_minutos` (BR-90). |
| C | El componente semáforo muestra el color, el texto y el tiempo restante correctos para cada estado (con accesibilidad: el estado no se comunica solo por color). |
| E | Con la hora del servidor fijada por variable de entorno de prueba (§6), un documento aparece *por vencer* en la bandeja. |

### 3.8 RBAC por alcance y cuentas (BR-60 a BR-64)

| Nivel | Qué se prueba |
| --- | --- |
| U | El evaluador de permisos: alcance *todos*, por categoría y por tipo; un usuario con varios roles obtiene la unión; sin permiso explícito se deniega (BR-61); un permiso por tipo no concede otros tipos de la misma categoría. Ninguna regla compara nombres de rol: las pruebas usan también un rol personalizado con los mismos permisos y esperan el mismo resultado (BR-60, CA-RBAC-07). La anulación se decide por el alcance de `TRAMITACION · ANULAR` (BR-51) y la creación de terceros desde el registro por `ADMINISTRACION · CREAR` con alcance `VALOR` (BR-17). |
| U | Visibilidad (BR-62): un documento confidencial lo ven solo los participantes de su flujo (registrador, responsables de las etapas recorridas y de la actual, y asignados) y quienes tienen `EXPEDIENTES · VER_CONFIDENCIAL`. |
| I | **Matriz de autorización** de la API con `app.request()`: para cada ruta protegida, una sesión sin permiso recibe `403` y una sesión con el permiso exacto recibe `2xx`; una petición sin sesión recibe `401`. Un documento que el usuario **no puede ver** responde `404`, no `403`, en todas las rutas que lo reciben por id o número (BR-62). Una prueba recorre el registro de rutas de Hono y **falla si alguna ruta no declara su permiso**. |
| I | Los **listados y búsquedas** filtran en SQL por alcance y confidencialidad (un usuario nunca recibe documentos que no puede ver, ni en el total de la paginación); en el SIG los confidenciales se cuentan, pero sin detalle. |
| I | BR-63: otorgar o revocar un permiso, y bloquear o desbloquear una cuenta, deja un evento en la bitácora. BR-64: no existe ruta pública de alta de cuentas; tras `login_max_intentos` intentos fallidos la cuenta queda bloqueada `login_bloqueo_minutos` minutos (con `RelojFijo`), y una contraseña correcta durante el bloqueo no abre sesión. |
| C | Los menús *Administrativos* y *De valor* y los botones de acción se ocultan según los permisos de la sesión (comodidad de interfaz; la seguridad real se prueba en la API). |
| E | Un usuario de consulta no puede llegar por URL directa a una pantalla de administración ni ejecutar acciones. |

### 3.9 Cadena de hash de la bitácora, sello diario y detección de alteraciones (BR-70 a BR-75)

| Nivel | Qué se prueba |
| --- | --- |
| U | Serialización canónica del evento (orden de claves estable, fechas en ISO-8601 UTC, sin espacios); vector conocido: para un evento fijo y `hash_anterior = '0'*64` el hash esperado está escrito literalmente en la prueba; el verificador recorre una cadena en memoria y reporta el **primer** evento alterado, eliminado o insertado fuera de orden. |
| I | La inserción concurrente (N transacciones en paralelo) produce una cadena válida gracias al `pg_advisory_xact_lock`. |
| I | El rol de base de datos de la aplicación **no puede** hacer `UPDATE` ni `DELETE` sobre `bitacora` (se espera error de permisos o del trigger) (BR-71). |
| I | **Detección de alteraciones:** con una conexión de superusuario (solo disponible en la base de pruebas) se modifica el campo `despues` de un evento intermedio; la verificación de integridad reporta ese `id`. Variantes: borrar un evento, modificar el `hash` almacenado, modificar el primer y el último evento. |
| I | La verificación exige `AUDITORIA · VERIFICAR` y su resultado queda en la bitácora (BR-73). |
| I | La exportación a CSV respeta los filtros; **toda** exportación del sistema (bitácora, SIG, listados) deja su propio evento en la bitácora (BR-74): una prueba recorre las rutas de exportación y falla si alguna no registra el evento. |
| U | **Sello diario** (BR-75): el caso de uso toma el último `id` y el último `hash` de la bitácora, guarda una fila en `sello_bitacora` y lo entrega al puerto `EnvioSellos` (falso en memoria). El verificador, con un sello como entrada, informa «Alterada» si el evento del sello ya no existe (truncado) o si su hash actual no coincide con el del sello (recálculo completo). |
| I | Con superusuario: se eliminan los últimos eventos, o se modifica un evento y se **recalculan todos los hashes siguientes**; la verificación sin sello no lo detecta y la verificación con el sello guardado sí (CA-BIT-09, CA-BIT-10). El job del sello genera una fila por día. |
| E | El auditor ejecuta la verificación desde la interfaz y ve el resultado "cadena íntegra"; exporta CSV y el archivo se descarga. |

### 3.10 SHA-256 de los PDF (BR-06, BR-73)

| Nivel | Qué se prueba |
| --- | --- |
| U | El cálculo del hash con un vector conocido; el caso de uso rechaza un tipo distinto de `application/pdf` y un tamaño mayor al límite del parámetro `pdf_max_mb` (BR-90); un adjunto nuevo crea la versión `n+1` y no reemplaza la anterior. |
| I | El adaptador de archivos guarda en `AAAA/MM/<documento_id>/v<n>.pdf` (en un directorio temporal por prueba), y el `sha256` guardado coincide con el del archivo fixture `test/fixtures/pdf/minimo.pdf`, cuyo hash está escrito en la prueba. Un archivo con extensión `.pdf` pero contenido que no es PDF (sin la firma `%PDF-`) se rechaza. |
| I | Si se modifica un byte del archivo en el volumen, la verificación de integridad (BR-73) reporta ese adjunto. |
| E | Subir un PDF al registrar y descargarlo desde el detalle; el hash se muestra en la ficha del adjunto. |

### 3.11 Indicadores del SIG con datos sembrados (BR-24, BR-62, BR-80 a BR-82)

Las fórmulas de cada indicador están en [08-indicadores-sig.md](08-indicadores-sig.md); los valores esperados de la prueba se calculan a mano con esas fórmulas.

| Nivel | Qué se prueba |
| --- | --- |
| U | Las funciones puras de cálculo (promedios, porcentajes de cumplimiento, tasas de devolución y rechazo) con datos en memoria, incluidos los casos con divisor cero. |
| I | **Escenario sembrado** `escenarioSig` (`apps/api/test/semillas/escenario-sig.ts`): un conjunto pequeño y **calculable a mano** (≈ 20 documentos de ambas categorías, en dos áreas, con aprobaciones, devoluciones, rechazos, vencimientos, 2 anulados y montos en dos monedas con tipos de cambio conocidos) y un `RelojFijo`. Cada indicador tiene su valor esperado escrito en la prueba: volumen por período/área/categoría/tipo, tiempo promedio por trámite y por área, cumplimiento de plazos, cuellos de botella, carga por responsable, tasas de devolución y rechazo, montos en trámite en moneda base (BR-81: monto × `tipo_cambio.valor` del último tipo de cambio en la fecha de registro o antes) y agrupación por **clase de valor** del tipo (BR-24). |
| I | BR-82: los anulados no afectan tiempos ni cumplimiento y aparecen en su contador propio. BR-80: no existe ninguna ruta para cargar cifras manualmente. BR-62: un documento confidencial se cuenta en los totales, pero no aparece en el detalle para quien no puede verlo. RBAC: solo quienes tienen `SIG · VER` acceden. Los cortes de período usan la zona horaria de la organización (BR-90). |
| C | El tablero muestra los valores devueltos por MSW y aplica los filtros (período, área, categoría, tipo). |
| E | Con la semilla E2E, el tablero muestra los totales esperados. |

### 3.12 Parámetros y catálogos de configuración (BR-90, #29)

| Nivel | Qué se prueba |
| --- | --- |
| U | Cada caso de uso lee sus valores del puerto `Parametros` y no de constantes ni de variables de entorno: con `ParametrosEnMemoria` se cambia `zona_horaria`, `semaforo_porcentaje_aviso`, `pdf_max_mb`, `login_max_intentos` y `login_bloqueo_minutos`, y el resultado cambia en consecuencia (CA-CFG-07). Validación de los valores (zona horaria IANA, moneda del catálogo, rangos; ver punto abierto P-05). Tipo de cambio: único por `(moneda, fecha)`, valor > 0. Motivos: cada acción acepta solo motivos activos de su tipo. |
| I | Cambiar un parámetro exige `ADMINISTRACION · CONFIGURAR` (`403` sin él) y deja un evento con `entidad = parametro`, `entidad_id = <clave>`, `antes` y `despues` (BR-63). Monedas, tipos de cambio, feriados y motivos se **desactivan** y nunca se borran (BR-50); siempre hay una sola moneda con `es_base = true`. La semilla de producción tiene los valores por defecto de BR-90 (CA-CFG-05). |
| E | El administrador agrega un feriado y el vencimiento de una etapa que comienza después lo excluye. |

### 3.13 Expedientes (#30)

| Nivel | Qué se prueba |
| --- | --- |
| U | El código `EXP-AAAA-NNNNNN` lo asigna el sistema con su propia secuencia (no consume la de documentos); la relación es una de `PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`; un documento activo no se asocia dos veces al mismo expediente. |
| I | Desvincular marca `documento_expediente.activo = false` y no borra la fila (BR-50); cada asociación y desvinculación deja su evento en la bitácora (BR-70); asociar un documento que el usuario no puede ver responde `404` y la consulta de un expediente no muestra ni cuenta los documentos confidenciales que el usuario no puede ver (BR-62). |
| E | Crear un expediente, asociar dos documentos y verlos en la consulta del primero (CA-EXP-01, CA-GEX-02). |

## 4. Relación con los criterios de aceptación

- Cada `CA-xx` de [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md) tiene **al menos una prueba automatizada** de **E2E** o de **integración** cuyo nombre empieza por ese identificador.
- Se prefiere E2E cuando el criterio describe algo que ve el usuario; integración cuando describe un comportamiento de la API o de los datos (p. ej. "no hay números repetidos").
- Un script de trazabilidad (`pnpm trazabilidad`) extrae los identificadores `BR-xx` de 03 y `CA-xx` de 09, busca su mención en los nombres de prueba y **falla** si algún `CA-xx` no tiene prueba o si alguna `BR-xx` no aparece en ninguna prueba. También falla si una prueba cita un identificador que no existe. Genera `trazabilidad.md` como artefacto de CI.
- Un CA solo se considera cumplido cuando su prueba está en verde en `main`.

## 5. Convenciones

### 5.1 Ubicación y nombre de los archivos

| Tipo | Ubicación | Nombre |
| --- | --- | --- |
| Unitaria (dominio, aplicación, shared) | Junto al archivo probado | `<archivo>.test.ts` |
| Integración (repositorios, API) | `apps/api/test/integracion/` reflejando la estructura de `src/` | `<tema>.int.test.ts` |
| Concurrencia | `apps/api/test/integracion/` | `<tema>.concurrencia.int.test.ts` |
| Contrato de puertos | `apps/api/test/contratos/` | `<puerto>.contrato.ts` |
| Componentes | Junto al componente en `apps/web/src/features/**` | `<Componente>.test.tsx` |
| E2E | `e2e/` en la raíz del monorepo, una carpeta por módulo | `<flujo>.spec.ts` |
| Rendimiento | `perf/` en la raíz | `<escenario>.perf.ts` |

Vitest usa **proyectos** (`vitest.workspace.ts`): `unit` (`**/*.test.ts` de dominio, aplicación y shared), `integration` (`**/*.int.test.ts`) y `web` (`**/*.test.tsx`, entorno `jsdom`). Así cada job de CI ejecuta solo su proyecto.

### 5.2 Nombres de las pruebas

- El `describe` nombra la unidad o el caso de uso; cada `it`/`test` **empieza por el identificador** de la regla o criterio, seguido de dos puntos y el comportamiento esperado en presente:

```ts
describe('AprobarEtapa', () => {
  it('BR-33: aprobar en la última etapa finaliza el documento', ...);
  it('BR-33: aprobar con un campo requerido vacío falla con ValidacionEtapaIncumplida', ...);
  it('BR-37: quien aprobó la etapa anterior no puede aprobar la siguiente', ...);
});

test('CA-TRA-07: el aprobador devuelve un documento a la etapa 1 con motivo y comentario', ...);
```

- Una prueba que cubre varias reglas las cita todas: `BR-35, BR-48: devolver reinicia el plazo de la etapa destino`.
- Las pruebas técnicas sin regla asociada (p. ej. mapeo de errores) usan el prefijo `TEC:`.

### 5.3 Fábricas, builders y semillas

| Pieza | Ubicación | Uso |
| --- | --- | --- |
| **Builders de dominio** | `apps/api/test/builders/` | Construyen entidades válidas por defecto en memoria, con métodos fluidos para variar solo lo relevante: `unDocumentoValor().conMonto('15000.00', 'USD').registradoPor(ana).build()`. |
| **Fábricas de persistencia** | `apps/api/test/fabricas/` | Insertan en la BD de pruebas datos válidos con sus dependencias: `crearTipo(db, { categoria: 'VALOR' })`, `crearUsuarioConRoles(db, ['APROBADOR'])`, `crearDocumentoEnTramite(db, { etapa: 2 })`. Devuelven la fila creada. |
| **Sesiones de prueba** | `apps/api/test/auth.ts` | `sesionDe(usuario)` crea una sesión de Better Auth y devuelve las cabeceras (cookie) para `app.request()`. |
| **Datos de la interfaz** | `apps/web/src/test/msw/` | *Handlers* de MSW y datos de ejemplo construidos y **validados con los esquemas Zod** de `packages/shared`, para que los mocks no se desvíen del contrato real. |
| **Semillas** | `apps/api/src/infraestructura/db/semillas/` | `base` (parámetros de BR-90, monedas, tipos de cambio, motivos, roles, permisos, áreas, tipos con su clase de valor, flujos, feriados), `e2e` (usuarios por rol con contraseñas conocidas y documentos en cada estado), `sig` (escenario de §3.11) y `volumen` (100 mil documentos, §7.1). Son idempotentes y deterministas (generador con semilla fija). |

Reglas: los valores por defecto de builders y fábricas siempre son **válidos**; la prueba solo explicita lo que importa para su aserción; los identificadores y correos se generan únicos para que las pruebas puedan correr en paralelo.

### 5.4 Aislamiento de la base de datos

1. **Una base por worker:** el `globalSetup` de la suite de integración levanta PostgreSQL (Testcontainers en local; en CI se usa el servicio del job), ejecuta las migraciones una sola vez en `sgd_plantilla` y cada worker de Vitest crea `sgd_test_<worker>` con `CREATE DATABASE … TEMPLATE sgd_plantilla`. Esto evita conflictos entre workers sin reaplicar migraciones.
2. **Por defecto, transacción por prueba:** cada prueba corre dentro de una transacción que se revierte al final (`conRollback`); los casos de uso reciben esa transacción como unidad de trabajo (las transacciones internas pasan a ser *savepoints*).
3. **Excepción, limpieza explícita:** las pruebas que necesitan commits reales (concurrencia, *advisory locks*, job de plazos, job del sello, cadena de bitácora) se marcan con `describe.sequential` y limpian con `TRUNCATE … RESTART IDENTITY CASCADE` en `afterEach`, volviendo a cargar la semilla `base`.
4. **Archivos:** cada prueba que usa el almacén de PDF recibe un directorio temporal propio que se borra al terminar.
5. **E2E:** el Compose de pruebas parte de un volumen vacío, aplica migraciones y las semillas `base` + `e2e`. Cada prueba crea sus propios documentos por la API (fixtures de Playwright) con asuntos únicos, de modo que no dependen del orden.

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
| `PDF_DIR` | directorio temporal | volumen de PDF |
| `TZ` | `UTC` | determinismo de fechas: el proceso trabaja en UTC y la zona de la organización solo se aplica a través del parámetro `zona_horaria` |
| `JOB_SEMAFORO_ACTIVO` | `false` | el job se dispara a mano en las pruebas |
| `RELOJ_FIJO` | vacío; en E2E, una fecha ISO | fija el `Reloj` del servidor; **la API rechaza arrancar con esta variable si `NODE_ENV=production`** |

Los valores configurables **no** van en variables de entorno: son parámetros de la tabla `parametro` (BR-90), y el dominio los lee a través del puerto `Parametros`. La semilla `base` de pruebas carga `zona_horaria = America/Panama`, `moneda_base = USD`, `semaforo_porcentaje_aviso = 75`, `pdf_max_mb = 1` (para probar el límite con fixtures pequeños), `job_plazos_minutos = 15`, `login_max_intentos = 5` y `login_bloqueo_minutos = 15`. Una prueba que necesita otro valor lo cambia en su propia transacción (integración) o en `ParametrosEnMemoria` (unitaria), y CA-CFG-05 verifica los valores por defecto de una instalación real con la semilla de producción (`pdf_max_mb = 20`).

Los PDF de prueba viven en `test/fixtures/pdf/` (uno mínimo válido, uno que supera el límite y uno con extensión `.pdf` que no es PDF) con su SHA-256 documentado.

## 7. Pruebas no funcionales mínimas

### 7.1 Rendimiento

Se ejecutan en el job nocturno `perf` (y a demanda), no en cada PR, sobre el Compose con la semilla `volumen`: **100 mil documentos** repartidos en ambas categorías, 20 tipos, 3 años, con movimientos y bitácora proporcionales.

| Escenario | Medición | Objetivo propuesto (ver punto abierto P-01) |
| --- | --- | --- |
| Búsqueda por número | p95 de `GET /api/v1/documentos?numero=` | < 200 ms |
| Búsqueda combinada (tipo + estado + rango de fechas + texto en asunto/descripción) con paginación | p95 con 10 usuarios concurrentes | < 500 ms |
| Búsqueda por un campo de `datos_extra` | p95 | < 500 ms |
| Bandeja de un responsable con filtro de semáforo | p95 | < 300 ms |
| Tablero del SIG para un año completo, sin filtros y con filtros por área/tipo | p95 | < 2 s |
| Job de plazos sobre todos los documentos en trámite | duración total | < 30 s, muy por debajo del intervalo `job_plazos_minutos` |

Además, una prueba de integración ejecuta `EXPLAIN` sobre las consultas de búsqueda, bandeja y SIG con la semilla `volumen` y falla si aparece un `Seq Scan` sobre `documento` o `movimiento` en las consultas filtradas. La herramienta de carga es **k6**; el resultado (JSON + resumen) se publica como artefacto y una regresión mayor al 20 % respecto a la última ejecución abre un issue.

### 7.2 Seguridad

| Verificación | Cómo | Dónde |
| --- | --- | --- |
| Dependencias vulnerables | `pnpm audit --audit-level=high` y `actions/dependency-review-action` en los PR | Job `security` (requerido) |
| Secretos en el repositorio | `gitleaks` | Job `security` |
| Cabeceras HTTP | Prueba de integración con `app.request()`: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy` y `Strict-Transport-Security` (detrás de HTTPS) | Job `integration` |
| Cookies de sesión | La cookie de Better Auth es `HttpOnly`, `SameSite` y `Secure` fuera de desarrollo | Job `integration` |
| CSRF | Una petición que cambia estado sin el origen o token válido se rechaza | Job `integration` |
| Validación de entrada | Cuerpos con campos desconocidos, tipos incorrectos o tamaños excesivos devuelven `400`/`422` sin filtrar detalles internos (sin *stack traces*) | Job `integration` |
| Subida de archivos | Tipo, tamaño y firma del PDF; nombres de archivo con `../` no salen del volumen | Job `integration` |
| Inyección SQL | Búsquedas con caracteres especiales (`'`, `%`, `;--`) devuelven resultados correctos y no errores | Job `integration` |

## 8. Pipeline de CI (GitHub Actions)

### 8.1 Jobs

Workflow `.github/workflows/ci.yml`, se ejecuta en cada `pull_request` hacia `main` y en cada `push` a `main`. Usa `pnpm` con caché y Node LTS.

| Job | Depende de | Pasos principales |
| --- | --- | --- |
| `lint` | — | ESLint, Prettier (`--check`), `pnpm trazabilidad` (§4) |
| `typecheck` | — | `tsc -b` en todo el monorepo (TypeScript estricto) |
| `unit` | — | Vitest proyectos `unit` y `web` con cobertura; verifica los umbrales de §9 |
| `integration` | — | Servicio `postgres:16`; Vitest proyecto `integration` con cobertura; JUnit |
| `security` | — | `pnpm audit`, `dependency-review-action`, `gitleaks` |
| `build` | `lint`, `typecheck` | `vite build` de `apps/web`, build de `apps/api`, `docker build` de la imagen |
| `e2e` | `build` | `docker compose … up -d --wait` con la imagen construida; semillas; Playwright (Chromium); `compose down -v` |
| `perf` | — | Solo en `schedule` (nocturno) y `workflow_dispatch` (§7.1) |
| `e2e-navegadores` | — | Solo nocturno: Playwright en Firefox y WebKit |

### 8.2 Condiciones para hacer merge

Protección de la rama `main`:

- **Checks requeridos:** `lint`, `typecheck`, `unit`, `integration`, `security`, `build` y `e2e`. Todos en verde.
- La rama del PR debe estar **actualizada** con `main` antes del merge.
- Al menos **una aprobación humana**. La revisión de un agente revisor (`requesting-code-review`) es previa y no la sustituye.
- El PR cierra su issue (`Closes #n`) y sigue la plantilla del repositorio.
- Sin `push` directo ni `force push` a `main`; merge por *squash*, que **siempre hace un humano** ([12-metodologia-desarrollo.md](12-metodologia-desarrollo.md)): ningún agente integra en `main`.
- Prohibido integrar con pruebas marcadas `skip`/`only`: una regla de ESLint (`vitest/no-disabled-tests`, `vitest/no-focused-tests`, `playwright/no-skipped-test`, `playwright/no-focused-test`) lo detecta en `lint`.
- Una prueba inestable (*flaky*) no se reintenta en silencio: Playwright tiene `retries: 1` solo en CI y cualquier prueba que pase en el reintento se reporta como *flaky* y abre un issue.

### 8.3 Artefactos

| Artefacto | Job | Retención |
| --- | --- | --- |
| Reporte de cobertura (`lcov` + HTML) de `unit` e `integration`, y resumen en el PR | `unit`, `integration` | 14 días |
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
| ¿Dónde se prueba que la API niega un acceso? | Integración, con `app.request()` |
| ¿Dónde se prueba un formulario dinámico? | Componente (y un E2E del recorrido) |
| ¿Dónde se demuestra un `CA`? | E2E o integración, con el `CA-xx` en el nombre |
| ¿Quién garantiza que todo esto se cumple? | El pipeline: sin checks en verde no hay merge |

## 11. Puntos abiertos

Las propuestas que la versión 0.1 de este documento hacía para cubrir vacíos de las fuentes ya son reglas y se incorporaron arriba: la zona horaria de la organización es un parámetro (BR-90, BR-02, BR-45) y no una variable de entorno (§6); la secuencia de numeración usa `INSERT … ON CONFLICT` (§3.1, [04-modelo-de-datos.md](04-modelo-de-datos.md)); la segregación se evalúa por pasada y reenviar no es aprobar (BR-37, §3.5), y el sello diario de la bitácora es el anclaje externo que detecta truncados y recálculos (BR-75, §3.9).

Siguen abiertos estos puntos, que afectan a la estrategia de pruebas. Los puntos abiertos de las reglas, con los escenarios que dependen de ellos, están en [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md#puntos-abiertos).

| ID | Punto | Qué prueba afecta | Mientras tanto |
| --- | --- | --- | --- |
| P-01 | Los objetivos de rendimiento de §7.1 no tienen fuente: ni [01-problema-outcome.md](01-problema-outcome.md) ni [02-arquitectura.md](02-arquitectura.md) fijan tiempos de respuesta | Job `perf` (§7.1) | Se usan los objetivos propuestos; una regresión abre un issue, pero no bloquea el merge |
| P-02 | BR-46 no precisa cómo se cuentan los «días hábiles transcurridos» durante un día hábil en curso (09, I-09) | Tablas del semáforo (§3.7) | Los instantes de prueba evitan esa frontera |
| P-03 | BR-75 no define el canal de envío del sello, sus destinatarios, la hora del corte diario ni si el sistema compara un sello externo (09, I-15) | Puerto `EnvioSellos` y verificador con sello (§3.9) | El envío se prueba con un falso en memoria y la verificación acepta un sello como entrada opcional |
| P-04 | 03 y 04 no fijan el módulo de los permisos de tramitación distintos de `ANULAR` (09, I-07) | Matriz de autorización de la API (§3.8) | Se usa el módulo `TRAMITACION` |
| P-05 | BR-90 no define los rangos válidos de los parámetros (09, I-14) | Validación de parámetros (§3.12) | Zona horaria IANA válida, moneda base activa del catálogo, porcentaje entre 1 y 100 y los demás enteros positivos |
