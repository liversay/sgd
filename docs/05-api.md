---
title: "SGD — Contrato de la API REST"
version: "0.29"
date: 2026-12-14
---

# Contrato de la API REST

Este documento define el contrato HTTP de la API Hono del SGD (`/api/v1`). Es la capa de **presentación** de [02-arquitectura.md](02-arquitectura.md): valida la entrada con Zod, comprueba la sesión y el permiso, llama al caso de uso y traduce los errores. Las entidades y enumeraciones son las de [04-modelo-de-datos.md](04-modelo-de-datos.md) y las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md). La autorización se detalla en [06-seguridad-rbac.md](06-seguridad-rbac.md), el ciclo de estados en [07-flujos-tramitacion.md](07-flujos-tramitacion.md) y los indicadores en [08-indicadores-sig.md](08-indicadores-sig.md). Los escenarios que verifican este contrato están en [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md) y las pruebas de contrato en [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md).

Los esquemas Zod de cada request y response viven en `packages/shared` y los usan tanto la API como la SPA (cliente tipado `hc` de Hono, ver [ADR-001](decisiones/ADR-001-stack.md)).

## 1. Convenciones

### 1.1 Generales

| Tema | Convención |
| --- | --- |
| Prefijo y versión | Todas las rutas de negocio cuelgan de `/api/v1`. Un cambio incompatible crea `/api/v2`; mientras tanto solo se agregan campos opcionales o rutas nuevas. |
| Formato | `application/json; charset=utf-8` en request y response, salvo la extracción de datos de un PDF (`multipart/form-data`, §5.5), la descarga de un sello (§5.14) y las exportaciones (`text/csv`). La API **no sirve ni almacena PDF** (BR-06). |
| Nombres en el JSON | **camelCase** en el JSON y **snake_case** en la BD. El mapeo lo hace la capa de infraestructura (Drizzle). Ejemplos: `tipo_documento_id` → `tipoDocumentoId`, `datos_extra` → `datosExtra`, `oficina_vence_en` → `oficinaVenceEn`, `pdf_origen_sha256` → `pdfOrigenSha256`, `alcance_oficina` → `alcanceOficina`. **Excepciones:** las claves dentro de `datosExtra` son las `clave` de `campo_definicion` y se envían tal cual, en `snake_case` (BR-20); lo mismo ocurre con las claves de `parametro` (`plazo_oficina_dias`, `pdf_max_mb`…), con los nombres de columna de `camposRequeridos` (`tercero_id`) y con el `campo` de una regla de extracción. |
| Rutas | En español, en minúsculas y con guiones (`/tipos-documento`, `/reglas-extraccion`, `/linea-tiempo`). Los recursos van en plural. |
| Enumeraciones | Se envían con el mismo valor que en la BD: `ADMINISTRATIVO`, `EN_TRAMITE`, `POR_VENCER`, `APROBAR`, `PROPIA`, `lista_multiple`, etc. |
| Identificadores | `uuid` (UUID v7) salvo `parametro.clave` (`varchar(50)`) y `bitacora.id` (entero). |
| Fechas | Instantes en ISO 8601 UTC (`2026-12-07T14:30:00Z`); fechas sin hora como `AAAA-MM-DD`. Los días hábiles, el año del correlativo, los cortes por día y el sello diario se calculan con la hora de Panamá (`America/Panama`, fija en el MVP, BR-90). |
| Montos | Siempre en **balboas (B/.)** (BR-16), como **cadena decimal** con 2 decimales (`"15000.50"`) para no perder precisión (`numeric(18,2)`). No hay campo de moneda ni conversiones. La SPA los muestra como `B/. 15,000.50`. |
| Envoltura | Un recurso se responde como `{ "datos": {…} }` y puede incluir `"advertencias": […]` (p. ej. BR-07, BR-43). Una lista se responde como `{ "datos": […], "paginacion": {…} }` (§3). |
| Creación | `201 Created` con el recurso en `datos` y la cabecera `Location`. |
| Acciones | Las operaciones que no son CRUD (aprobar, devolver, reasignar, extraer, verificar…) son `POST` sobre un sub-recurso verbal: `/…/acciones/aprobar`, `/…/extraer`, `/…/verificaciones`. |
| Activar / desactivar | Catálogos, campos, reglas de extracción, feriados, permisos y vínculos con expedientes se desactivan con `PATCH { "activo": false }` y se reactivan con `{ "activo": true }`. La bitácora registra la acción como `<entidad>.desactivar` o `<entidad>.activar` (BR-63, BR-70). |
| Borrado | La API **no tiene rutas `DELETE`**. Nada se borra físicamente: documentos, movimientos, catálogos, campos, feriados, permisos, asignaciones de roles ni vínculos con expedientes (BR-21, BR-46, BR-50), y tampoco los eventos de la bitácora (BR-71). |
| Concurrencia | La versión de un recurso editable es su `actualizadoEn` al milisegundo. El detalle (`GET …/:id`) la devuelve como `ETag` débil (`W/"<milisegundos>"`) y los listados la traen en cada elemento como `actualizadoEn`, con el que el cliente arma el mismo valor. **Todo `PATCH` y `PUT` exige `If-Match`** con la versión que el cliente leyó: sin la cabecera responde `428 PRECONDICION_REQUERIDA`; si el recurso cambió desde entonces, o el valor no es un `ETag` de la API (incluido `*`), `412 EDICION_CONCURRENTE`, y no se aplica nada. La comprobación ocurre en la misma transacción que la escritura, con la fila bloqueada (`FOR UPDATE`): de dos ediciones simultáneas con la misma versión, solo una se guarda. Lo que no se puede ver responde `404` antes de comparar la versión. Las colecciones que cuelgan de un recurso usan su versión y la suben al cambiar: los roles de un usuario (`PUT /usuarios/:id/roles`, versión del usuario), los permisos de un rol (`PUT /roles/:id/permisos`, versión del rol), el orden de los campos (`PUT /tipos-documento/:id/campos/orden`, versión del tipo) y los vínculos de un expediente (`PATCH /expedientes/:id/documentos/:documentoId`, versión del expediente). |
| Trazabilidad | El servidor genera un `X-Request-Id` por petición (ignora el que envíe el cliente) y lo devuelve en la respuesta. El mismo valor aparece como `traceId` en los errores y en las líneas de log de la petición. **No se guarda en la tabla `bitacora`** ([04 §3.5](04-modelo-de-datos.md) no tiene columna). Hoy las respuestas correctas de Better Auth (`/api/auth/*`) no traen la cabecera. |
| Exportaciones | Toda exportación (bitácora, SIG, listados de documentos y de expedientes) se transmite como CSV UTF-8 con BOM y deja un evento `<recurso>.exportar` en la bitácora con los filtros usados (BR-74). |

### 1.2 Autenticación (Better Auth)

- Las rutas **`/api/auth/*`** las monta y gestiona **Better Auth** (no forman parte de `/api/v1`). Solo están abiertas `sign-in/email`, `sign-out` y `get-session`; **cualquier otra ruta de Better Auth responde `404 NO_ENCONTRADO`**, incluidas las de alta de cuentas (BR-64, CA-AUT-06):

  | Método | Ruta | Uso |
  | --- | --- | --- |
  | POST | `/api/auth/sign-in/email` | Inicio de sesión con correo y contraseña. Aplica el bloqueo por intentos fallidos (BR-64) |
  | POST | `/api/auth/sign-out` | Cierre de sesión |
  | POST | `/api/auth/change-password` | Cerrada (`404`): el cambio de contraseña pasa por `POST /api/v1/sesion/contrasena` (§5.1), que aplica la política, el contador de intentos y la bitácora |
  | GET | `/api/auth/get-session` | Sesión actual de Better Auth. La SPA no la usa para saber si hay sesión: usa `GET /api/v1/sesion` |

- El inicio y el cierre de sesión quedan en la bitácora (`sesion.iniciar`, `sesion.cerrar`; BR-70). Si `sesion.iniciar` no se puede registrar, la sesión se borra, no se entrega la cookie y la respuesta es `500 ERROR_INTERNO`. Si falla el registro del cierre, la sesión queda cerrada igual, la respuesta no cambia y el fallo va al log.
- La sesión viaja en una **cookie** emitida por Better Auth con `HttpOnly`, `SameSite=Lax` y, si `BETTER_AUTH_URL` es `https`, `Secure`. La API no acepta tokens en cabeceras `Authorization`, y las respuestas de `/api/auth/*` no incluyen el token de sesión en el cuerpo.
- El middleware de `/api/v1` resuelve la sesión, carga el `usuario` de negocio (oficina, roles activos, `activo`) y responde `401 NO_AUTENTICADO` si no hay sesión válida, si el `user` no tiene perfil `usuario` o si el usuario está inactivo.
- El perfil, los permisos efectivos y los parámetros que necesita la SPA se obtienen con `GET /api/v1/sesion` (§5.1).

### 1.3 Protección CSRF

- Toda petición con método distinto de `GET`, `HEAD` u `OPTIONS` a `/api/v1` y `/api/auth` debe traer una cabecera `Origin` (o, en su defecto, `Referer`) que coincida con la lista de orígenes de confianza (`TRUSTED_ORIGINS`), sea cual sea el tipo de contenido. Lo comprueba un **middleware propio** de la API (el `csrf()` de Hono solo revisa formularios), antes de la sesión y de Better Auth, así que una petición de otro origen no cuenta como intento de inicio de sesión. Better Auth conserva además su comprobación (`trustedOrigins`). Un cliente que no sea un navegador debe enviar `Origin`.
- La cookie `SameSite=Lax` impide que otro sitio envíe la cookie en peticiones `POST` cruzadas.
- Las rutas `GET` **no modifican datos de negocio**. La única excepción es que cada exportación CSV deja su propio evento en la bitácora (BR-74).
- Si la verificación falla, la respuesta es `403 CSRF_INVALIDO`.

### 1.4 Autorización (RBAC)

Cada ruta declara el permiso que exige como **módulo · acción · alcance** (BR-60), con los valores de los enums `modulo` y `accion_permiso`. El detalle está en [06-seguridad-rbac.md](06-seguridad-rbac.md).

- **Alcance `<tipo>`**: se compara con el tipo del documento (y por tanto con su categoría). Lo satisface un permiso activo con ese `tipo_documento_id`, con su `categoria` o con alcance *todos*.
- **Alcance `<categoría>`**: lo fija la ruta (`ADMINISTRATIVO` en `/documentos/administrativos`, `VALOR` en `/documentos/valor` y en la creación de terceros). Lo satisface un permiso con esa categoría o con alcance *todos*. En los listados, los resultados se **filtran** a los tipos que el usuario puede ver.
- **Alcance `todos`**: el permiso debe tener `categoria` y `tipo_documento_id` nulos.
- **Alcance de oficina** (BR-60, BR-65): cada permiso tiene además `alcanceOficina`, `TODAS` o `PROPIA`. Con `PROPIA`, el permiso solo cubre los **datos de la oficina del usuario** (`usuario.area_id`): los documentos que se originaron en ella (`area_origen_id`), los que están en ella (`area_actual_id`) y los que pasaron por ella según sus movimientos (`movimiento.area_id`). Se aplica en el detalle, las acciones, los listados, las bandejas, el seguimiento, los expedientes, las exportaciones y el SIG. Si el usuario tiene el mismo permiso con `TODAS` en otro rol, prevalece `TODAS` (los permisos se suman).
- Un permiso nunca tiene categoría y tipo a la vez (BR-60), y solo cuentan los permisos con `activo = true` de roles activos asignados con `usuario_rol.activo = true`.
- Lo que no está otorgado está denegado (BR-61) → `403 SIN_PERMISO`.
- Además del permiso, las acciones de trámite verifican el **rol responsable y la oficina** de la etapa o, si lo hay, que el usuario sea el **responsable asignado**; la asignación reemplaza la condición de pertenecer a la oficina (BR-36, BR-41).
- Ninguna ruta depende del nombre de un rol: solo de los permisos (BR-60).
- Un documento que el usuario **no puede ver**, porque no tiene `VER` sobre su tipo, porque su permiso es `PROPIA` y el documento no es de su oficina, o porque es confidencial y el usuario no está entre quienes pueden verlo (BR-62), se responde como `404 NO_ENCONTRADO`, para no revelar su existencia. Si lo puede ver pero le falta el permiso de la acción, la respuesta es `403 SIN_PERMISO`.

## 2. Formato de error

Todos los errores usan la misma estructura:

```json
{
  "error": {
    "codigo": "REGLA_NEGOCIO",
    "mensaje": "El usuario aprobó la etapa anterior de este documento y no puede aprobar la siguiente.",
    "regla": "BR-37",
    "detalles": [
      {
        "campo": "datosExtra.plazo_entrega",
        "codigo": "requerido",
        "mensaje": "El campo «Plazo de entrega» es obligatorio.",
        "regla": "BR-18"
      }
    ],
    "traceId": "01JEX3K9Q2M8ZC7T4V5N6B1A0D"
  }
}
```

| Propiedad | Obligatoria | Descripción |
| --- | :-: | --- |
| `codigo` | ✔ | Código estable, en mayúsculas, para que la SPA decida qué mostrar (tabla siguiente) |
| `mensaje` | ✔ | Texto en español, apto para mostrar al usuario |
| `regla` | — | Regla `BR-xx` violada, cuando la hay |
| `detalles` | — | Errores por campo. `campo` usa la ruta del JSON en camelCase (`monto`, `datosExtra.clave`, `etapas[2].areaId`); `codigo` es el código de Zod o del dominio (`requerido`, `formato`, `minimo`, `maximo`, `no_permitido`, `inactivo`, `duplicado`) |
| `traceId` | ✔ | Igual a `X-Request-Id` |

### 2.1 Códigos HTTP

| HTTP | `codigo` | Cuándo | Reglas típicas |
| --- | --- | --- | --- |
| 400 | `SOLICITUD_INVALIDA` | JSON mal formado, `multipart` sin la parte `archivo` o `tipoDocumentoId`, parámetros de consulta inválidos | — |
| 401 | `NO_AUTENTICADO` | Sin sesión, sesión vencida, usuario sin perfil o inactivo | — |
| 403 | `SIN_PERMISO` | Falta el permiso módulo · acción · alcance (incluido el de oficina), el usuario no es responsable de la etapa, no es el asignado, no tiene el documento a su cargo o no es el jefe de la oficina | BR-36, BR-41, BR-51, BR-52, BR-60, BR-61, BR-65 |
| 403 | `CSRF_INVALIDO` | `Origin` / `Referer` ausente o no confiable | — |
| 404 | `NO_ENCONTRADO` | El recurso no existe, no pertenece a la categoría de la ruta o el usuario no lo puede ver (por alcance, por oficina o por confidencialidad) | BR-10, BR-62, BR-65 |
| 409 | `TRANSICION_INVALIDA` | La acción no es válida para el estado actual del documento (p. ej. editar datos en `EN_TRAMITE`, reenviar un documento que no está `DEVUELTO`, anular un `FINALIZADO`) | BR-33 a BR-35, BR-40, BR-41, BR-51, BR-52 |
| 409 | `RECURSO_DUPLICADO` | Violación de unicidad: código de tipo, clave de campo, regla de extracción del mismo campo, identificación de tercero, feriado de la misma fecha, motivo repetido… | BR-17, BR-20, BR-25, BR-46 |
| 412 | `EDICION_CONCURRENTE` | `If-Match` no coincide con la versión actual del recurso o no es un `ETag` de la API | — |
| 413 | `ARCHIVO_DEMASIADO_GRANDE` | El PDF enviado a `/extraer` supera el tamaño máximo (parámetro `pdf_max_mb`) | BR-06, BR-90 |
| 415 | `TIPO_ARCHIVO_NO_SOPORTADO` | El archivo no es `application/pdf` (se verifica la firma `%PDF`, no solo la extensión) | BR-06 |
| 422 | `VALIDACION` | El cuerpo no cumple el esquema Zod (campos base o adicionales); siempre trae `detalles` | BR-13 a BR-20, BR-22 |
| 422 | `REGLA_NEGOCIO` | Los datos son válidos pero violan una regla de dominio; siempre trae `regla` (p. ej. un PDF sin texto seleccionable, una oficina activa sin jefe) | BR-06, BR-08, BR-12, BR-15, BR-25, BR-30, BR-33, BR-35, BR-37, BR-38, BR-41, BR-42, BR-60… |
| 428 | `PRECONDICION_REQUERIDA` | Un `PATCH` o `PUT` sin `If-Match` (§1, Concurrencia) | — |
| 429 | `DEMASIADAS_SOLICITUDES` | Límite de peticiones (inicio de sesión, cambio de contraseña, extracción de PDF, exportaciones y el general de `/api/v1`, [06 §8.4](06-seguridad-rbac.md)); trae `Retry-After` en segundos | — |
| 500 | `ERROR_INTERNO` | Error no controlado; el detalle técnico solo va al log | — |
| 503 | `SERVICIO_NO_DISPONIBLE` | Base de datos no disponible | — |

**Inicio de sesión (`POST /api/auth/sign-in/email`).** Sus errores usan el mismo formato:

- `401 NO_AUTENTICADO` con el mensaje único «Credenciales inválidas o cuenta bloqueada» para **cualquier** rechazo: correo inexistente, contraseña incorrecta, cuenta bloqueada, usuario sin perfil o inactivo, y también un cuerpo mal formado o que no cumple el formato (aquí no se responde `400` ni `422`), para no revelar qué cuentas existen (BR-64).
- `429 DEMASIADAS_SOLICITUDES` con la cabecera `Retry-After` (segundos) al superar 5 peticiones por minuto por IP ([06 §8.4](06-seguridad-rbac.md)).
- `403 CSRF_INVALIDO` si el origen no es de confianza (§1.3).

**Criterio 409 frente a 422:** `409` indica un conflicto con el **estado actual** del recurso (otro usuario pudo cambiarlo; refrescar puede resolverlo). `422` indica que la petición **por sí misma** incumple una regla.

## 3. Paginación, ordenamiento y filtros

Todas las rutas que devuelven listas están paginadas.

| Parámetro | Ejemplo | Descripción |
| --- | --- | --- |
| `pagina` | `pagina=2` | Página, desde 1. Por defecto `1` |
| `tamano` | `tamano=50` | Elementos por página. Por defecto `20`, máximo `100` |
| `orden` | `orden=-creadoEn,numero` | Campos separados por coma; el prefijo `-` indica descendente. Solo se aceptan los campos declarados por cada ruta; otro valor da `400` |
| `q` | `q=licitación limpieza` | Búsqueda de texto libre. En documentos busca el texto tal cual, en cualquier parte de `numero`, `asunto` y `descripcion` (y `remitente` en la consulta), sin distinguir tildes ni mayúsculas: «gestion» encuentra «Gestión». `remitente`, `destinatario`, `asunto` y `numero` de la consulta se comparan igual. Usa índices trigrama ([04 §3.2](04-modelo-de-datos.md)) |
| Filtros | `estado=EN_TRAMITE,DEVUELTO` | Igualdad; varios valores separados por coma equivalen a «o» |
| Rangos | `creadoDesde=2026-11-01&creadoHasta=2026-11-30` | Sufijos `Desde` / `Hasta` (inclusive) en fechas, `Min` / `Max` en números (`montoMin`) |
| `activo` | `activo=true` | En catálogos. Por defecto se devuelven solo los activos; `activo=false` o `activo=todos` muestra los inactivos |

Los listados de documentos, bandejas, expedientes, exportaciones y SIG se filtran **en SQL, antes de paginar**, por el alcance de tipo o categoría, por el **alcance de oficina** (BR-65) y por la confidencialidad (BR-62), de modo que `total` y las páginas solo cuentan lo que el usuario puede ver. Con permisos `PROPIA`, los filtros `areaActualId` y `areaOrigenId` solo aceptan la oficina del usuario; otra oficina devuelve una lista vacía.

```json
{
  "datos": [ … ],
  "paginacion": { "pagina": 2, "tamano": 50, "total": 734, "totalPaginas": 15 }
}
```

La bitácora admite además paginación por cursor (`despuesDeId`) porque su `id` es estrictamente creciente (§5.14).

## 4. Recursos de documento (representación)

### 4.1 Documento administrativo

```json
{
  "id": "0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001",
  "numero": "SGD-2026-000123",
  "categoria": "ADMINISTRATIVO",
  "tipo": { "id": "0193…a101", "codigo": "MEMO", "nombre": "Memorando" },
  "remitente": "Gerencia de Operaciones",
  "destinatario": "Departamento Legal",
  "asunto": "Revisión del contrato de mantenimiento 2027",
  "descripcion": "Se solicita revisión de cláusulas de penalidad.",
  "datosExtra": { "referencia_externa": "OP-2026-88", "fecha_recepcion": "2026-12-05" },
  "confidencial": false,
  "pdfOrigenNombre": "memo-88.pdf",
  "pdfOrigenSha256": "9f2c4b7a0d1e3f5a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3be1",
  "areaOrigen": { "id": "0193…ar01", "codigo": "REC", "nombre": "Recepción" },
  "areaActual": { "id": "0193…ar05", "codigo": "LEG", "nombre": "Legal" },
  "estado": "EN_TRAMITE",
  "flujo": { "id": "0193…f001", "version": 3 },
  "etapaActual": {
    "id": "0193…e002", "orden": 2, "nombre": "Revisión legal",
    "area": { "id": "0193…ar05", "codigo": "LEG", "nombre": "Legal" },
    "rol": { "id": "0193…r002", "codigo": "REVISOR", "nombre": "Revisor" }
  },
  "responsable": null,
  "oficinaIngresoEn": "2026-12-09T14:10:00Z",
  "oficinaVenceEn": "2027-01-23T04:59:59Z",
  "semaforo": "EN_TIEMPO",
  "accionesDisponibles": ["APROBAR", "RECHAZAR", "DEVOLVER"],
  "creadoEn": "2026-12-07T12:58:41Z",
  "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
  "actualizadoEn": "2026-12-09T14:10:00Z",
  "actualizadoPor": { "id": "0193…u021", "nombreCompleto": "Luis Gómez" }
}
```

- `pdfOrigenNombre` y `pdfOrigenSha256` son el nombre y el hash del PDF del que se extrajeron los datos, como evidencia de su origen; son `null` en un registro manual. **El archivo no se guarda** y no hay ruta para descargarlo (BR-06).
- `areaOrigen` es la oficina del registrador al registrar y no cambia. `areaActual` es la oficina donde está el documento: la de la etapa actual o, si se devolvió a la oficina de origen, esa oficina; es `null` en los estados terminales.
- `responsable` es el usuario asignado (BR-41) o, en un documento devuelto a la oficina de origen, el registrador (BR-35), con `{ id, nombreCompleto }`; `null` significa que el documento está en la bandeja de la oficina (`documento.responsable_usuario_id`).
- `oficinaIngresoEn` es la entrada a la oficina actual y `oficinaVenceEn` el fin del trigésimo día hábil (parámetro `plazo_oficina_dias`) en hora de Panamá (BR-45). El ejemplo supone feriados activos el 8 y el 25 de diciembre y el 1 de enero (BR-46). `semaforo` lo mantiene el job (BR-47). Los tres son `null` en los estados terminales.
- `accionesDisponibles` la calcula el servidor para el usuario que consulta (permiso con su alcance de oficina, rol y oficina de la etapa, asignación, jefatura, segregación y estado; [06-seguridad-rbac.md §4](06-seguridad-rbac.md)). Valores posibles: `EDITAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`.

### 4.2 Documento de valor

Igual que el anterior, sin `remitente`, `destinatario` ni `asunto` (BR-14), y con:

```json
{
  "categoria": "VALOR",
  "tipo": { "id": "0193…b201", "codigo": "OC", "nombre": "Orden de compra", "claseValor": "ORDEN_COMPRA" },
  "subtipo": { "id": "0193…s003", "codigo": "SERV", "nombre": "Servicios" },
  "monto": "48500.00",
  "tercero": { "id": "0193…t044", "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." },
  "fechaVencimiento": null
}
```

- `monto` está siempre en balboas (B/.), es mayor que 0 y tiene como máximo 2 decimales (BR-16). Es el valor que se compara con los umbrales de las etapas adicionales (BR-38).
- `fechaVencimiento` es el campo base opcional de BR-14 (`AAAA-MM-DD`), que se usa en cobros y contratos y alimenta el SIG.
- `tipo.claseValor` es la clase de valor del tipo (`ORDEN_COMPRA`, `COBRO`, `CONTRATO`, `OTRO`; BR-24).

## 5. Endpoints

Notación de la columna **Permiso**: `MÓDULO · ACCIÓN · alcance`. «Sesión» significa que basta con estar autenticado. El alcance de oficina (`TODAS` o `PROPIA`) no se repite en cada fila: se aplica según §1.4 a todas las rutas de los módulos `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO`, `EXPEDIENTES` y `SIG`.

### 5.1 Sesión y salud

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/sesion` | Sesión | BR-60, BR-61, BR-65, BR-90 | Entrega `id`, `nombreCompleto`, `cargo`, `area` (`id`, `codigo`, `nombre`, o `null`), `esJefeDe[]` (ids de las oficinas activas que jefatura), `debeCambiarContrasena`, `roles[]` (`id`, `codigo`, `nombre`), `permisos[]` efectivos y `configuracion` (`zonaHoraria`, `plazoOficinaDias`, `semaforoPorcentajeAviso`, `pdfMaxMb`), que se lee de `parametro` en cada petición. Con `debeCambiarContrasena` en `true` (contraseña temporal) toda otra ruta de `/api/v1` responde `403 CAMBIO_CONTRASENA_REQUERIDO`. Contrato completo: usuario actual con `id`, `nombreCompleto`, `cargo`, `area` (su oficina), `esJefeDe[]` (oficinas en las que es `jefe_usuario_id`), `roles[]` y `permisos[]` efectivos y activos (`modulo`, `accion`, `categoria`, `tipoDocumentoId`, `alcanceOficina`). Incluye `configuracion` con los parámetros que usa la SPA: `zonaHoraria`, `plazoOficinaDias`, `semaforoPorcentajeAviso`, `pdfMaxMb`. La SPA lo usa para armar los menús *Administrativos* y *De valor* (BR-10) |
| POST | `/sesion/contrasena` | Sesión | BR-64, BR-70 | `{ actual, nueva }` (cada una de hasta 128 caracteres). Cambia la contraseña del propio usuario y quita la marca de contraseña temporal; cierra sus demás sesiones. `422 VALIDACION` si la `actual` es incorrecta (cuenta como un intento fallido del inicio de sesión: al llegar al máximo bloquea la cuenta y cierra las sesiones, y bloqueada no verifica) o si la `nueva` incumple la política (docs/06 §2.4) o es igual a la actual. `204` sin cuerpo. Evento `usuario.cambiar_contrasena` |
| GET | `/salud` | Público (sin sesión) | — | Comprobación de salud para Compose, el balanceador y la SPA. `200` con `{ "datos": { "estado": "ok", "baseDatos": "ok" } }` si la base responde a `select 1`; la comprobación espera como máximo 2 s. `503` con el formato de error de §2 (`SERVICIO_NO_DISPONIBLE`, mensaje «La base de datos no responde.» y `traceId`) si no responde o se agota el tiempo, sin detalles internos: la causa solo va al log |

### 5.2 Documentos administrativos — `/documentos/administrativos`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/administrativos` | `SEGUIMIENTO · VER · ADMINISTRATIVO` (filtra por tipo, oficina y confidencialidad) | BR-10, BR-62, BR-65 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `estado`, `semaforo`, `areaActualId`, `areaOrigenId`, `responsableUsuarioId`, `remitente`, `destinatario`, `asunto`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `actualizadoEn`, `oficinaVenceEn` |
| GET | `/documentos/administrativos/exportar` | `SEGUIMIENTO · EXPORTAR · ADMINISTRATIVO` | BR-62, BR-65, BR-74 | CSV con los mismos filtros de la consulta y el mismo filtrado por alcance, oficina y confidencialidad. Registra `documento.exportar` |
| POST | `/documentos/administrativos/extraer` | `REGISTRO · CREAR · <tipo>` | BR-06, BR-07, BR-25, BR-90 | Paso 1 del registro desde PDF (§5.5). `multipart/form-data`. **No guarda nada** |
| POST | `/documentos/administrativos/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Comprobación previa (opcional) de posibles duplicados con los datos del formulario: mismo tipo, mismo remitente y mismo asunto en los últimos 7 días, o mismo `pdfOrigenSha256`. No guarda nada |
| POST | `/documentos/administrativos` | `REGISTRO · CREAR · <tipo>` | BR-01 a BR-08, BR-10 a BR-13, BR-18 a BR-23, BR-30 a BR-32, BR-45, BR-48, BR-70 | Registro (§6.1), siempre `application/json`. El documento nace `EN_TRAMITE` en la primera etapa que aplica |
| GET | `/documentos/administrativos/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62, BR-65 | Detalle (§4.1). Devuelve `ETag` |
| PATCH | `/documentos/administrativos/:id` | `REGISTRO · EDITAR · <tipo>` | BR-08, BR-12, BR-13, BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4), solo en `DEVUELTO` |

> **Detalles de la implementación:** el registro administrativo acepta y **ignora** `numero` (BR-02); `monto`, `terceroId`, `subtipoDocumentoId` o `fechaVencimiento` responden `422` (`no_permitido`). `GET` y `PATCH` responden `404` si el documento no existe o el usuario no lo puede ver (BR-62, BR-65), antes de comprobar el permiso de la acción; en `PATCH` el orden es `404`, `403` (sin `REGISTRO · EDITAR`), `409` (no está `DEVUELTO`), `403` (no lo tiene a cargo), `412`/`428` (versión, §1) y `422`. `ETag` se devuelve en `POST`, `GET` y `PATCH`. `accionesDisponibles` reúne `EDITAR` y las acciones de trámite que el usuario puede hacer hoy (§4.1). El plazo y el semáforo nacen con `EN_TIEMPO` y los recalcula el job de plazos. La exportación incluye los expedientes de cada documento. Sin `orden`, la consulta va de la más reciente a la más antigua (`-creadoEn`). En todo orden `numero` desempata y los valores vacíos (`oficinaVenceEn`, `fechaVencimiento`) van al final en los dos sentidos. Un campo de `orden` que la ruta no declara, vacío o repetido responde `400 SOLICITUD_INVALIDA`; los demás parámetros que no conoce se ignoran. La exportación acepta el mismo `orden`.

### 5.3 Documentos de valor — `/documentos/valor`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/valor` | `SEGUIMIENTO · VER · VALOR` (filtra por tipo, oficina y confidencialidad) | BR-10, BR-62, BR-65 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `claseValor`, `subtipoDocumentoId`, `terceroId`, `montoMin`, `montoMax`, `fechaVencimientoDesde`, `fechaVencimientoHasta`, `estado`, `semaforo`, `areaActualId`, `areaOrigenId`, `responsableUsuarioId`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `monto`, `oficinaVenceEn`, `fechaVencimiento` |
| GET | `/documentos/valor/exportar` | `SEGUIMIENTO · EXPORTAR · VALOR` | BR-62, BR-65, BR-74 | CSV con los mismos filtros. Registra `documento.exportar` |
| POST | `/documentos/valor/extraer` | `REGISTRO · CREAR · <tipo>` | BR-06, BR-07, BR-25, BR-90 | Paso 1 del registro desde PDF (§5.5). **No guarda nada** |
| POST | `/documentos/valor/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Igual que en administrativos, comparando tipo, tercero y monto en los últimos 7 días, o el mismo `pdfOrigenSha256` |
| POST | `/documentos/valor` | `REGISTRO · CREAR · <tipo>`; si crea el tercero en línea, además `ADMINISTRACION · CREAR · VALOR` | BR-01 a BR-08, BR-10 a BR-12, BR-14 a BR-23, BR-30 a BR-32, BR-38, BR-45, BR-48, BR-70 | Registro (§6.2) |
| GET | `/documentos/valor/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62, BR-65 | Detalle (§4.2). Devuelve `ETag` |
| PATCH | `/documentos/valor/:id` | `REGISTRO · EDITAR · <tipo>` | BR-08, BR-12, BR-14 a BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4), solo en `DEVUELTO` |

> **Detalles de la implementación (valor):** el registro de valor acepta `tipoDocumentoId`, `subtipoDocumentoId`, `monto`, `terceroId` o `tercero`, `fechaVencimiento`, `descripcion`, `datosExtra`, `confidencial`, `pdfOrigen` y `numero` (se ignora, BR-02). Cualquier otro campo, como `moneda`, `remitente`, `destinatario` o `asunto`, responde `422` (`no_permitido`), y un tipo administrativo también (BR-10). El subtipo que no es del tipo responde `422` («El subtipo no pertenece al tipo», BR-15) y el inactivo, «El subtipo no está activo» (BR-23). `monto` admite una cadena o un número, y se guarda con 2 decimales. `tercero` con una identificación que ya existe responde `409 RECURSO_DUPLICADO`; sin `ADMINISTRACION · CREAR · VALOR`, `403`. El aviso de duplicado compara tipo, tercero y monto exacto. La etapa inicial es la primera etapa no adicional del flujo, o una adicional cuyo umbral alcance el monto (BR-38). El `PATCH` de un documento de valor acepta `subtipoDocumentoId`, `monto`, `terceroId`, `fechaVencimiento`, `descripcion`, `datosExtra` y `confidencial`; crear un tercero en línea solo se admite al registrar. La respuesta incluye `subtipo`, `monto`, `tercero` y `fechaVencimiento`, sin `remitente`, `destinatario` ni `asunto`.

### 5.4 Edición de un documento (BR-52)

`PATCH /documentos/{administrativos|valor}/:id` con `If-Match` y solo los campos que cambian.

- Solo en el estado `DEVUELTO`; en otro estado → `409 TRANSICION_INVALIDA` con `regla: "BR-52"`.
- Siempre exige `REGISTRO · EDITAR` sobre el tipo, y solo la edita quien quedó **a su cargo** según BR-35 ([06-seguridad-rbac.md §4.3](06-seguridad-rbac.md)):
  - devuelto a una **etapa**: el usuario asignado, si lo hay; si no, un usuario con el rol y la oficina de esa etapa;
  - devuelto a la **oficina de origen**: el responsable (el registrador o a quien lo haya reasignado el jefe) o, si no hay responsable porque el registrador se desactivó, un usuario de la oficina de origen (BR-41).

  Otro usuario → `403 SIN_PERMISO` con `regla: "BR-52"`.
- `numero`, `categoria`, `tipoDocumentoId`, `estado`, `areaOrigenId`, `areaActualId`, `responsableUsuarioId`, `pdfOrigenNombre`, `pdfOrigenSha256` y las columnas de auditoría no se aceptan en el cuerpo (BR-03, BR-04, BR-06, BR-12) → `422 VALIDACION` con `codigo: "no_permitido"`. En valor, el `subtipoDocumentoId` sí se puede cambiar, por otro activo del mismo tipo (BR-15).
- `confidencial` se puede activar, o desactivar si el tipo no la exige; el cambio queda en la bitácora (BR-08).
- En valor se pueden editar `monto`, `terceroId` y `fechaVencimiento`. Si cambia el monto, el umbral se vuelve a evaluar al reenviar (BR-38).
- `datosExtra` se valida contra los campos **activos y vigentes al momento de la edición** (BR-22). Los valores de campos desactivados se conservan y no se pueden modificar (BR-21).
- La bitácora guarda `antes` y `despues` (BR-52, BR-70).

```http
PATCH /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001
If-Match: "W/\"1733840100000\""
Content-Type: application/json

{ "descripcion": "Se solicita revisión de cláusulas de penalidad. Tarifas actualizadas del anexo B: B/. 2,150.00 mensuales." }
```

Respuesta `200` con el documento actualizado y un nuevo `ETag`.

### 5.5 Extracción de datos desde un PDF (BR-06, BR-25)

El registro desde PDF se hace en **dos pasos**. El PDF solo sirve para **prellenar** el formulario: el SGD **no lo almacena** y no existen adjuntos, versiones ni descargas de archivos (BR-06).

1. **Extraer:** `POST /documentos/{cat}/extraer` (`multipart/form-data`) con las partes `tipoDocumentoId` (texto) y `archivo` (el PDF). El *Extractor PDF* lee el texto **en memoria**, aplica las reglas de extracción activas del tipo (§5.10) y descarta el archivo al terminar la petición. No inserta nada en la base de datos ni en la bitácora.
2. **Registrar:** el usuario revisa y corrige los valores y la SPA envía `POST /documentos/{cat}` con `application/json`, incluyendo el `pdfOrigen` que devolvió el paso 1 (§6.1, §6.2). Ningún valor extraído se guarda sin esa confirmación (BR-25).

> **Detalles de la implementación:** `advertencias` va al lado de `datos` (no dentro) y avisa del PDF que ya originó un registro (BR-07, sin límite de días). El límite de 20 extracciones por minuto ([06 §8.4](06-seguridad-rbac.md)) es por usuario y suma las dos rutas; cuenta toda petición, también las que fallan, y se comprueba antes de leer el archivo. Vive en la memoria de la API: con varias instancias, cada una lleva su cuenta. Un PDF con la firma `%PDF-` pero ilegible responde `415`, igual que uno que no la tiene. El tamaño se mide sobre los bytes del archivo, no sobre la petición completa.

Validaciones del paso 1: el tipo existe, está activo y es de la categoría de la ruta (BR-10, BR-23); tamaño máximo `pdf_max_mb` (`413`); firma `%PDF-` (`415`); si el PDF no tiene texto seleccionable (escaneado) → `422 REGLA_NEGOCIO` con `regla: "BR-06"`, y el documento se registra a mano.

Respuesta `200`:

| Propiedad | Contenido |
| --- | --- |
| `valores` | Valores propuestos para los campos base (en camelCase: `asunto`, `monto`, `terceroId`…) y para `datosExtra` (por clave). Un campo sin regla o cuyo valor no se encontró **no aparece** y se llena a mano (BR-25) |
| `camposNoEncontrados` | Campos con regla activa cuyo valor no se encontró en el texto |
| `observaciones` | Valores encontrados que no pasan la validación del campo (p. ej. un monto con 3 decimales o una opción que no existe), con el texto original; no se proponen |
| `pdfOrigen` | `{ nombre, sha256, firma }`: nombre del archivo, SHA-256 de los bytes recibidos y una firma del servidor que el registro verifica (ver API-10 en §8) |
| `advertencias` | Posible duplicado (BR-07): un documento ya registrado con el mismo `pdfOrigenSha256`, o con el mismo tipo, contraparte y dato clave en los últimos 7 días si se extrajeron |

### 5.6 Acciones de trámite

Todas son `POST /documentos/{cat}/:id/acciones/<accion>` con cuerpo JSON. Cada una se ejecuta en **una transacción** que actualiza el documento, inserta el `movimiento` (BR-39) con `area_id`, `motivo_id`, `etapa_destino_id` y `usuario_destino_id` cuando corresponde, y el evento de bitácora (BR-70, BR-72). Responden `200` con el documento actualizado (§4) y el `movimiento` creado:

```json
{ "datos": { "documento": { … }, "movimiento": { … } } }
```

No existe una acción de envío: el trámite empieza al registrar (BR-32), con el movimiento `REGISTRAR`.

| Acción (`accion_tramite`) | Ruta | Permiso | Estado origen → destino | Cuerpo | Reglas |
| --- | --- | --- | --- | --- | --- |
| `APROBAR` | `/acciones/aprobar` | `TRAMITACION · APROBAR · <tipo>` | `EN_TRAMITE` → `EN_TRAMITE` (siguiente etapa que aplique) o `FINALIZADO` | `{ "comentario": string }` | BR-33, BR-36, BR-38, BR-39, BR-45, BR-48 (§6.3) |
| `RECHAZAR` | `/acciones/rechazar` | `TRAMITACION · RECHAZAR · <tipo>` | `EN_TRAMITE` → `RECHAZADO` | `{ "motivoId": uuid, "comentario": string }` | BR-34, BR-36, BR-39, BR-40, BR-48 |
| `DEVOLVER` | `/acciones/devolver` | `TRAMITACION · DEVOLVER · <tipo>` | `EN_TRAMITE` → `DEVUELTO` | `{ "motivoId": uuid, "comentario": string, "etapaDestinoId": uuid \| null }` (`null` = a la oficina de origen) | BR-35, BR-36, BR-39, BR-45, BR-48, BR-49 (§6.4) |
| `REENVIAR` | `/acciones/reenviar` | `TRAMITACION · REENVIAR · <tipo>` y tener el documento a su cargo según BR-35 | `DEVUELTO` → `EN_TRAMITE` (etapa de destino, o primera etapa que aplique si el destino era la oficina de origen) | `{ "comentario": string }` | BR-35, BR-36, BR-37, BR-38, BR-39, BR-48, BR-49 |
| `REASIGNAR` | `/acciones/reasignar` | `TRAMITACION · REASIGNAR · <tipo>` y ser el jefe de la oficina actual del documento | `EN_TRAMITE` → `EN_TRAMITE`, o `DEVUELTO` → `DEVUELTO` | `{ "usuarioDestinoId": uuid, "comentario": string }` | BR-33, BR-36, BR-39, BR-41, BR-48, BR-49 (§6.5) |
| `ARCHIVAR` | `/acciones/archivar` | `TRAMITACION · ARCHIVAR · <tipo>` | `FINALIZADO` → `ARCHIVADO` | `{ "comentario": string }` | BR-39, BR-40 |
| `ANULAR` | `/acciones/anular` | `TRAMITACION · ANULAR · <tipo>` | `EN_TRAMITE` o `DEVUELTO` → `ANULADO` | `{ "motivoId": uuid, "comentario": string }` | BR-03, BR-39, BR-40, BR-48, BR-50, BR-51 |

Reglas comunes:

- Un estado origen distinto del indicado → `409 TRANSICION_INVALIDA`. `ARCHIVADO`, `RECHAZADO` y `ANULADO` son terminales (BR-40). Un documento `FINALIZADO` no se puede anular (BR-51).
- `motivoId` y `comentario` son obligatorios en `RECHAZAR`, `DEVOLVER` y `ANULAR`; el comentario no puede ser solo espacios (BR-34, BR-35, BR-51). El motivo debe existir, estar activo y ser del `tipo` que corresponde (`RECHAZO`, `DEVOLUCION`, `ANULACION`); si no → `422 VALIDACION` en `motivoId`. Se guardan solo en `movimiento.motivo_id` y `movimiento.comentario`; el documento no tiene columna de motivo de anulación.
- Si la etapa exige comentario (`requiereComentario`), `comentario` pasa a ser obligatorio en `APROBAR` (BR-30, BR-33).
- Toda acción sobre una etapa (`APROBAR`, `RECHAZAR`, `DEVOLVER`) exige ser el responsable asignado o, si no hay, tener el rol responsable y pertenecer a la oficina de esa etapa (BR-36) → si no, `403 SIN_PERMISO` con `regla: "BR-36"`.
- Al **registrar** y al **reenviar**, las etapas adicionales por monto se evalúan con `monto >= montoDesde` (BR-38); la que no aplica se salta. Si al reenviar la etapa de destino era la adicional y el monto corregido ya no alcanza el umbral, el documento entra en la siguiente etapa que aplique.
- Al reenviar, el documento **recorre de nuevo** todas las etapas siguientes a la de destino (BR-35) y empieza una nueva **pasada** para la segregación de funciones (BR-37). Reenviar no cuenta como aprobación.
- **Plazo por oficina** (BR-45, BR-49): al entrar el documento en una oficina se fijan `oficinaIngresoEn` y `oficinaVenceEn` (30 días hábiles completos posteriores al día de entrada, en hora de Panamá, sin fines de semana ni feriados activos). Una aprobación que lleva el documento a una etapa de **otra** oficina reinicia el plazo; si la siguiente etapa es de la misma oficina, el plazo sigue corriendo. Devolver y reenviar reinician el plazo en la oficina a la que entra el documento, también en la oficina de origen. Reasignar no lo reinicia. En los estados terminales, los campos del plazo quedan en `null`.
- Cada movimiento guarda `duracion_oficina_seg` (tiempo en la oficina hasta la acción) y `vencido` (si la acción ocurrió después de `oficinaVenceEn`), que usa el SIG.
- Las acciones generan los avisos de BR-48: `ASIGNADO` al nuevo responsable (el asignado o, si no hay, los usuarios de la oficina con el rol de la etapa), `DEVUELTO` a quien queda a cargo y `FINALIZADO`, `RECHAZADO` o `ANULADO` al registrador.

> **Detalles de la implementación:** están las siete acciones de la tabla (`APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR` y `ANULAR`). Responden `200` con `documento` y `movimiento`. Los errores de validación de la acción responden `422` con el mensaje de la regla (por ejemplo «El comentario debe tener al menos 20 caracteres», «El rechazo exige un motivo», «Debe elegir una etapa anterior o la oficina de origen»); no ser el responsable de la etapa responde `403`, y un estado de origen distinto, `409`. Dos consultas de apoyo para los formularios: `GET /documentos/{cat}/:id/destinos-devolucion` (las etapas anteriores que recorrió el documento; la oficina de origen va aparte, `null`; `TRAMITACION · DEVOLVER`) y `GET /documentos/{cat}/:id/reasignables` (los usuarios activos a quienes el jefe puede asignar el documento; solo el jefe de la oficina actual). Al registrar se avisa `ASIGNADO` a los usuarios de la primera etapa, y al desactivar a un usuario sus documentos a cargo vuelven a la oficina (BR-41). Los avisos se guardan en `notificacion` y se leen con los endpoints de §5.15; el semáforo lo recalcula el job de plazos.

### 5.7 Bandejas por categoría

Las bandejas muestran los documentos que esperan una acción del usuario (BR-35, BR-36, BR-41):

- en `EN_TRAMITE`, o en `DEVUELTO` a una etapa, cuando el documento está **asignado** al usuario (`responsable_usuario_id`), o cuando no tiene asignado y el usuario tiene el rol de la etapa actual y pertenece a su oficina;
- en `DEVUELTO` a la oficina de origen, en la bandeja de devueltos del responsable (el registrador o a quien lo reasignó el jefe) o, si no hay responsable, de los usuarios de la oficina de origen con `REGISTRO · EDITAR` (BR-41).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/bandejas/administrativos` | `TRAMITACION · VER · ADMINISTRATIVO` (filtra por tipo y oficina) | BR-10, BR-36, BR-41, BR-47, BR-62, BR-65 | Bandeja administrativa. Filtros: `estado` (`EN_TRAMITE`, `DEVUELTO`), `semaforo`, `tipoDocumentoId`, `asignados` (`true` = solo los asignados al usuario), `q`. Con `vista=oficina`, el jefe ve todos los documentos que están en su oficina (`area_actual_id`), asignados o no (requiere ser jefe de la oficina y tener `TRAMITACION · REASIGNAR`). Orden por defecto: `oficinaVenceEn` |
| GET | `/bandejas/valor` | `TRAMITACION · VER · VALOR` (filtra por tipo y oficina) | BR-10, BR-36, BR-41, BR-47, BR-62, BR-65 | Bandeja de valor. Filtros adicionales: `subtipoDocumentoId`, `terceroId`, `montoMin`, `montoMax` |
| GET | `/bandejas/administrativos/devueltos` | `REGISTRO · VER · ADMINISTRATIVO` | BR-35, BR-41, BR-47, BR-52 | Documentos `DEVUELTO` a la oficina de origen a cargo del usuario, pendientes de corregir y reenviar |
| GET | `/bandejas/valor/devueltos` | `REGISTRO · VER · VALOR` | BR-35, BR-41, BR-47, BR-52 | Ídem para valor |
| GET | `/bandejas/resumen` | Sesión | BR-47, BR-65 | Conteos por categoría y semáforo para los indicadores del menú (solo de las categorías, tipos y oficinas que el usuario puede ver) |

Cada elemento de la bandeja trae: `id`, `numero`, `categoria`, `tipo`, `asunto` (adm.) o `tercero` y `monto` (valor), `estado`, `etapaActual`, `areaActual`, `responsable`, `oficinaIngresoEn`, `oficinaVenceEn`, `semaforo`.

> **Detalles de la implementación:** las cinco rutas de la tabla paginan en memoria sobre las primeras 500 filas permitidas. `vista=oficina` responde `403` a quien no es el jefe de su oficina aunque tenga `TRAMITACION · REASIGNAR`. Un documento confidencial solo aparece a quien podría abrir su detalle (BR-08, BR-62). El `semaforo` es el que guarda el documento; lo recalcula el job de plazos.

### 5.8 Seguimiento y línea de tiempo

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/{cat}/:id/seguimiento` | `SEGUIMIENTO · VER · <tipo>` | BR-30, BR-35, BR-38, BR-41, BR-45, BR-47, BR-62, BR-65, BR-83 | Estado, etapa, oficina actual (`areaActual`; *con el registrador* si está devuelto a la oficina de origen), rol, `responsable` (asignado) o usuarios responsables, `oficinaIngresoEn`, `oficinaVenceEn`, `semaforo`, tiempo en la oficina (días hábiles y porcentaje del plazo) y el **recorrido** de la versión del flujo: etapas en orden, cada una marcada como `completada`, `actual`, `pendiente` o `saltada` (etapa adicional por monto que no aplica), con el número de pasada actual |
| GET | `/documentos/{cat}/:id/movimientos` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-62, BR-65 | Movimientos del documento en orden cronológico (paginado), con `area`, `motivo`, `etapaDestino`, `usuarioDestino`, `duracionOficinaSeg` y `vencido` |
| GET | `/documentos/{cat}/:id/linea-tiempo` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-52, BR-62, BR-65, BR-70 | Línea de tiempo combinada: movimientos de trámite (incluidas las reasignaciones), ediciones (con campos cambiados) y vínculos y desvínculos con expedientes. Cada elemento: `ocurridoEn`, `clase` (`MOVIMIENTO`, `EDICION`, `EXPEDIENTE`), `accion`, `usuario`, `etapa`, `area`, `motivo`, `comentario`, `cambios` |

```json
{
  "datos": [
    { "ocurridoEn": "2026-12-07T12:58:41Z", "clase": "MOVIMIENTO", "accion": "REGISTRAR", "usuario": { "nombreCompleto": "Ana Pérez" }, "etapa": { "orden": 1, "nombre": "Revisión de área" }, "area": { "codigo": "REC", "nombre": "Recepción" }, "comentario": null },
    { "ocurridoEn": "2026-12-09T14:10:00Z", "clase": "MOVIMIENTO", "accion": "APROBAR", "usuario": { "nombreCompleto": "Luis Gómez" }, "etapa": { "orden": 1, "nombre": "Revisión de área" }, "area": { "codigo": "OPE", "nombre": "Operaciones" }, "comentario": null },
    { "ocurridoEn": "2026-12-10T15:15:00Z", "clase": "MOVIMIENTO", "accion": "DEVOLVER", "usuario": { "nombreCompleto": "María Ruiz" }, "etapa": { "orden": 2, "nombre": "Revisión legal" }, "area": { "codigo": "LEG", "nombre": "Legal" }, "motivo": { "codigo": "FALTA_DATO", "descripcion": "Falta un dato" }, "comentario": "Falta indicar las tarifas actualizadas del anexo B." },
    { "ocurridoEn": "2026-12-10T16:02:00Z", "clase": "EDICION", "accion": "documento.editar", "usuario": { "nombreCompleto": "Luis Gómez" }, "cambios": [ { "campo": "descripcion", "antes": "Se solicita revisión de cláusulas de penalidad.", "despues": "Se solicita revisión de cláusulas de penalidad. Tarifas actualizadas del anexo B: B/. 2,150.00 mensuales." } ] },
    { "ocurridoEn": "2026-12-10T16:05:00Z", "clase": "MOVIMIENTO", "accion": "REENVIAR", "usuario": { "nombreCompleto": "Luis Gómez" }, "etapa": { "orden": 1, "nombre": "Revisión de área" }, "area": { "codigo": "OPE", "nombre": "Operaciones" }, "comentario": "Se agregan las tarifas." }
  ],
  "paginacion": { "pagina": 1, "tamano": 50, "total": 5, "totalPaginas": 1 }
}
```

### 5.9 Expedientes

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/expedientes` | `EXPEDIENTES · VER · todos` | BR-65 | Lista. Filtros: `codigo`, `q` (título y descripción), `numeroDocumento`, `creadoDesde`, `creadoHasta`, `activo`. Con `PROPIA`, solo los expedientes de la oficina del usuario (ver API-11 en §8) |
| GET | `/expedientes/exportar` | `EXPEDIENTES · EXPORTAR · todos` | BR-62, BR-65, BR-74 | CSV de la lista con los mismos filtros. Registra `expediente.exportar` |
| POST | `/expedientes` | `EXPEDIENTES · CREAR · todos` | BR-70, BR-95 | Crea: `{ titulo, descripcion? }`. El `codigo` (`EXP-AAAA-NNNNNN`) lo asigna el sistema con la secuencia anual `secuencia_expediente`, que se reinicia cada año según la hora de Panamá |
| GET | `/expedientes/:id` | `EXPEDIENTES · VER · todos` | BR-62, BR-65 | Detalle con `documentos[]` vinculados activos (`documento` resumido + `relacion`); con `incluirDesvinculados=true` agrega los inactivos. Los documentos que el usuario no puede ver (por tipo, por oficina o por confidencialidad) se omiten y se informa `documentosOcultos: n` |
| PATCH | `/expedientes/:id` | `EXPEDIENTES · EDITAR · todos` | BR-50, BR-70 | Edita `titulo`, `descripcion` y `activo` (`codigo` no se modifica) |
| POST | `/expedientes/:id/documentos` | `EXPEDIENTES · EDITAR · todos` y poder ver el documento (`SEGUIMIENTO · VER · <tipo>`) | BR-62, BR-65, BR-70, BR-95 | Vincula: `{ documentoId, relacion }` con `relacion` ∈ `PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`. Si existe un vínculo inactivo con ese documento, se **reactiva** (BR-95). Evento `documento_expediente.vincular` |
| PATCH | `/expedientes/:id/documentos/:documentoId` | `EXPEDIENTES · EDITAR · todos` y poder ver el documento | BR-70, BR-95 | Cambia la `relacion` |
| PATCH | `/expedientes/:id/documentos/:documentoId` con `{ "activo": false }` | `EXPEDIENTES · EDITAR · todos` y poder ver el documento | BR-50, BR-70, BR-95 | **Desvincula** el documento del expediente sin borrar la relación (`documento_expediente.activo = false`). Evento `documento_expediente.desactivar` |
| GET | `/expedientes/:id/linea-tiempo` | `EXPEDIENTES · VER · todos` | BR-39, BR-62, BR-65 | Línea de tiempo combinada de todos los documentos visibles del expediente, con los vínculos y desvínculos |

### 5.10 Tipos, subtipos, campos adicionales y reglas de extracción

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/tipos-documento` | `TIPOS_CAMPOS · VER` con cualquier alcance (filtra por tipo) | BR-10, BR-11 | Lista. Filtros: `categoria`, `claseValor`, `activo` (`true` o `false`), `q` (código o nombre). Cada usuario recibe solo los tipos que su permiso alcanza |
| POST | `/tipos-documento` | `TIPOS_CAMPOS · CREAR · <categoría>` (la de `categoria` del cuerpo) | BR-10, BR-11, BR-24, BR-63, BR-70 | Crea: `{ categoria, codigo, nombre, descripcion?, confidencialPorDefecto, claseValor? }`. `claseValor` es obligatoria si la categoría es `VALOR` y no se acepta si es `ADMINISTRATIVO` (`422`, BR-24) |
| GET | `/tipos-documento/:id` | `TIPOS_CAMPOS · VER · <tipo>` | — | Detalle |
| PATCH | `/tipos-documento/:id` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-08, BR-10, BR-23, BR-24, BR-63 | Los campos que no se pueden cambiar (`categoria`, `codigo`) responden `422 VALIDACION` con `codigo: "no_permitido"`. Edita `nombre`, `descripcion`, `confidencialPorDefecto` (solo afecta a los registros nuevos), `claseValor` (solo `VALOR`), `activo`. `categoria` y `codigo` son inmutables (`422`) |
| GET | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-15 | Subtipos del tipo |
| POST | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-15, BR-63 | `{ codigo, nombre }`. Si el tipo no es `VALOR` → `422 REGLA_NEGOCIO` (`BR-15`) |
| PATCH | `/tipos-documento/:id/subtipos/:subtipoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-23, BR-63 | `nombre`, `activo` |
| GET | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-18 | Campos adicionales ordenados por `orden` (con `activo=todos` incluye los inactivos) |
| POST | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-18 a BR-20, BR-63 | Crea un campo (§6.6) |
| PATCH | `/tipos-documento/:id/campos/:campoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-20 a BR-22, BR-63 | Edita `etiqueta`, `obligatorio`, `orden`, `opciones`, `validacion`, `ayuda`, `activo`. `clave` no se acepta (BR-20). Un campo **nunca se elimina**: se desactiva con `{ "activo": false }`, tenga o no datos (BR-21) |
| PUT | `/tipos-documento/:id/campos/orden` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-63 | Reordena: `{ "orden": [campoId, …] }` con **todos** los campos del tipo, activos e inactivos, una sola vez cada uno; si falta alguno, sobra o se repite → `422 VALIDACION`. Asigna `orden` 1, 2, 3… y deja un evento `campo.reordenar` |
| GET | `/tipos-documento/:id/reglas-extraccion` | `TIPOS_CAMPOS · VER · <tipo>` | BR-25 | Reglas de extracción del tipo: `id`, `campo`, `metodo`, `etiqueta`, `patron`, `activo` (con `activo=todos` incluye las inactivas) |
| POST | `/tipos-documento/:id/reglas-extraccion` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-20, BR-25, BR-63, BR-70 | Crea una regla (§6.9). Ya existe una regla para ese `campo` en el tipo → `409 RECURSO_DUPLICADO` |
| GET | `/tipos-documento/:id/reglas-extraccion/:reglaId` | `TIPOS_CAMPOS · VER · <tipo>` | BR-25 | Detalle. Devuelve `ETag` |
| PATCH | `/tipos-documento/:id/reglas-extraccion/:reglaId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-25, BR-50, BR-63, BR-70 | Edita `metodo`, `etiqueta`, `patron` y `activo`. `campo` no se modifica. Las reglas no se borran: se desactivan |
| GET | `/tipos-documento/:id/esquema-formulario` | `REGISTRO · CREAR · <tipo>` o `REGISTRO · EDITAR · <tipo>` | BR-08, BR-13 a BR-16, BR-18, BR-19, BR-21, BR-22 | Esquema del **formulario dinámico** del tipo (§6.7) |

> **Detalles de la implementación:** `GET /tipos-documento` también lo puede leer quien tiene `REGISTRO · CREAR`: recibe los tipos **activos** que ese permiso alcanza, para elegir el tipo al registrar. `esquema-formulario` solo ofrece los tipos activos (`422 BR-23`). Con `documentoId` (§6.7): `404` si el usuario no puede ver el documento (BR-62, BR-65); `422 VALIDACION` con `codigo: "no_corresponde"` si es de otro tipo. El tipo puede estar inactivo, porque sus documentos terminan el trámite (BR-23).

### 5.11 Flujos, etapas y umbrales

Un flujo se configura como una **versión completa** (etapas y umbrales juntos). Modificarlo es publicar una versión nueva (BR-31); por eso no hay `PATCH` de etapas ni de umbrales. Las etapas **no tienen plazo propio**: todas las oficinas usan el parámetro `plazo_oficina_dias` (BR-30, BR-45).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/tipos-documento/:id/flujos` | `ADMINISTRACION · VER · <tipo>` | BR-30, BR-31 | Versiones del flujo del tipo (`version`, `vigente`, `creadoEn`, `creadoPor`) |
| GET | `/tipos-documento/:id/flujos/vigente` | `ADMINISTRACION · VER · <tipo>` | BR-30, BR-43 | Versión vigente con etapas y umbrales, y las `advertencias` actuales de BR-43 |
| POST | `/tipos-documento/:id/flujos` | `ADMINISTRACION · CONFIGURAR · <tipo>` | BR-30, BR-31, BR-38, BR-43, BR-63, BR-70 | Publica una versión nueva, la marca `vigente` y quita la marca a la anterior. Los documentos en trámite siguen con su versión. Responde `201` con `advertencias` (BR-43) |
| GET | `/flujos/:flujoId` | `ADMINISTRACION · VER · <tipo>` | BR-31 | Una versión concreta |
| GET | `/flujos/:flujoId/etapas` | `ADMINISTRACION · VER · <tipo>` | BR-30 | Etapas en orden |
| GET | `/flujos/:flujoId/umbrales` | `ADMINISTRACION · VER · <tipo>` | BR-38 | Umbrales de monto con su etapa adicional |

Cuerpo de `POST /tipos-documento/:id/flujos`:

```json
{
  "etapas": [
    { "orden": 1, "nombre": "Revisión de compras", "areaId": "0193…ar02", "rolId": "0193…r002",
      "requiereComentario": false, "camposRequeridos": ["monto", "tercero_id", "plazo_entrega"], "esAdicional": false },
    { "orden": 2, "nombre": "Aprobación de jefatura", "areaId": "0193…ar02", "rolId": "0193…r003",
      "requiereComentario": false, "camposRequeridos": [], "esAdicional": false },
    { "orden": 3, "nombre": "Autorización de Dirección Financiera", "areaId": "0193…ar09", "rolId": "0193…r003",
      "requiereComentario": true, "camposRequeridos": [], "esAdicional": true }
  ],
  "umbrales": [ { "montoDesde": "25000.00", "etapaOrden": 3 } ]
}
```

Validaciones (`422`): al menos una etapa que no sea adicional; `orden` consecutivo desde 1 (las etapas adicionales ocupan su propia posición); oficina, rol y `camposRequeridos` existentes (`camposRequeridos` admite los nombres de columna de los campos base de BR-20, como `tercero_id`, y las claves de los campos adicionales del tipo); `umbrales` solo en tipos `VALOR` y apuntando a una etapa con `esAdicional: true`, y toda etapa adicional con su umbral (BR-38). `montoDesde` está en B/. y la etapa aplica si `monto >= montoDesde` (BR-16, BR-38). No se acepta `plazoDiasHabiles` (`422`, `no_permitido`).

**Advertencias (BR-43)**, que no bloquean la publicación: una etapa cuya oficina no tiene usuarios activos con el rol de la etapa, o cuya oficina está desactivada. Por ejemplo: `{ "codigo": "ETAPA_SIN_USUARIOS", "regla": "BR-43", "etapaOrden": 3, "mensaje": "La oficina «Dirección Financiera» no tiene usuarios activos con el rol «Aprobador»." }`. El job de plazos avisa además al administrador (notificación `CONFIG_FLUJO`) mientras la situación persista en un flujo vigente.

> **Detalles de la implementación:** `POST` valida el cuerpo completo (`422` con el campo como `etapas.0.areaId` o `umbrales.0.montoDesde`), numera la versión con el tipo bloqueado (dos publicaciones simultáneas reciben versiones distintas) y deja el evento `flujo.configurar`, con la versión anterior en `antes`. `etapaOrden` aparece en cada umbral de la respuesta. Un tipo administrativo no admite etapas adicionales ni umbrales. `GET …/flujos/vigente` responde `404` si el tipo no tiene flujo. Registrar un documento de un tipo sin flujo vigente responde `409 TRANSICION_INVALIDA` con `regla: "BR-30"` y no consume correlativo. La advertencia de BR-43 de una etapa dice «La etapa N no tiene usuarios activos con el rol X en Y»; `PATCH /areas/:id` con `activo: false` devuelve `advertencias` por cada flujo vigente que usa la oficina. El job de plazos avisa `CONFIG_FLUJO` a los administradores cuando una etapa se queda sin usuarios.

### 5.12 Catálogos de administración

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/terceros` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | BR-17 | Búsqueda para el selector de proveedor/acreedor. Filtros: `identificacion`, `q` (razón social), `activo` |
| POST | `/terceros` | `ADMINISTRACION · CREAR · VALOR` | BR-17, BR-70 | `{ tipoIdentificacion, identificacion, razonSocial, correo?, telefono? }`. Identificación repetida → `409 RECURSO_DUPLICADO` |
| GET | `/terceros/:id` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | — | Detalle |
| PATCH | `/terceros/:id` | `ADMINISTRACION · EDITAR · todos` | BR-17, BR-50, BR-70 | Edita datos y `activo` |
| GET | `/feriados` | `ADMINISTRACION · VER · todos` | BR-46 | Mantenimiento de feriados. Filtros: `anio`, `activo` |
| GET | `/feriados/:id` | `ADMINISTRACION · VER · todos` | BR-46 | Detalle. Devuelve `ETag` |
| POST | `/feriados` | `ADMINISTRACION · CREAR · todos` | BR-46, BR-63, BR-70 | `{ fecha, descripcion }`. Fecha repetida → `409 RECURSO_DUPLICADO` |
| PATCH | `/feriados/:id` | `ADMINISTRACION · EDITAR · todos` | BR-46, BR-50, BR-63, BR-70 | Edita `fecha`, `descripcion` y `activo`. Un feriado no se borra: se desactiva, y deja de excluirse del cómputo de días hábiles |
| GET | `/motivos` | Sesión (con `activo=false` o `activo=todos`, `ADMINISTRACION · VER · todos`; si no, `403`) | BR-34, BR-35, BR-51 | Catálogo de motivos. Filtros: `tipo` (`RECHAZO`, `DEVOLUCION`, `ANULACION`), `activo` (`true` por defecto, `false` o `todos`), `q` (descripción) |
| POST | `/motivos` | `ADMINISTRACION · CREAR · todos` | BR-70 | `{ tipo, codigo, descripcion }`. Mismo `(tipo, codigo)` → `409` |
| PATCH | `/motivos/:id` | `ADMINISTRACION · EDITAR · todos` | BR-50, BR-70 | Edita `descripcion` y `activo`. `tipo` y `codigo` no se modifican, para no alterar la agrupación del SIG |
| GET | `/parametros` | `ADMINISTRACION · VER · todos` | BR-90 | Lista de parámetros: `clave`, `valor`, `descripcion`, `actualizadoEn`, `actualizadoPor` |
| GET | `/parametros/:clave` | `ADMINISTRACION · VER · todos` | BR-90 | Un parámetro. Devuelve `ETag` |
| PATCH | `/parametros/:clave` | `ADMINISTRACION · CONFIGURAR · todos` | BR-63, BR-70, BR-90 | `{ "valor": … }` con `If-Match`. Las claves son fijas (no hay `POST` ni `DELETE`). Rangos de BR-90 (`422` si no se cumplen): `zona_horaria` fija en `America/Panama` (no se puede cambiar en el MVP); `plazo_oficina_dias` entero de 1 a 365; `semaforo_porcentaje_aviso` de 1 a 99; `pdf_max_mb` de 1 a 50; `job_plazos_minutos` de 1 a 1440; `login_max_intentos` de 1 a 20; `login_bloqueo_minutos` de 1 a 1440; `sig_meta_a_tiempo` de 1 a 100. Evento `parametro.editar` con `entidad_id` = clave |
| GET | `/areas` | Sesión | BR-42 | Oficinas (árbol con `areaPadreId` y `jefeUsuarioId`) |
| POST | `/areas` | `ADMINISTRACION · CREAR · todos` | BR-42, BR-70 | `{ codigo, nombre, areaPadreId?, jefeUsuarioId }`. Una oficina activa debe tener jefe → sin `jefeUsuarioId` responde `422 REGLA_NEGOCIO` (`BR-42`). El jefe debe ser un usuario activo |
| GET | `/areas/:id` | `ADMINISTRACION · VER · todos` | — | Detalle con los usuarios de la oficina |
| PATCH | `/areas/:id` | `ADMINISTRACION · EDITAR · todos` | BR-41, BR-42, BR-43, BR-48, BR-50, BR-70 | `nombre`, `areaPadreId`, `jefeUsuarioId` (el jefe que reasigna y recibe los avisos de *vencido*) y `activo`. No se puede activar una oficina sin jefe ni quitarle el jefe a una oficina activa (`422`, BR-42). `areaPadreId` es solo organizativo: nada se escala a la oficina padre. Desactivar una oficina que usa un flujo vigente responde `200` con la advertencia de BR-43 |

> **Detalles de la implementación:** `POST` y `PATCH` de feriados lanzan el job de plazos sin esperarlo y devuelven `recalculoPendiente: true` junto a `datos`. Cambiar `plazo_oficina_dias` o `semaforo_porcentaje_aviso` lanza el mismo recálculo (API-12). Los `PATCH` de feriados, motivos y parámetros exigen `If-Match`, como todos (§1).

**Recálculo por feriados (BR-46):** al crear, editar o desactivar un feriado, la API guarda el cambio y su evento en la bitácora, y al confirmar la transacción lanza el job de plazos, que **recalcula** `oficinaVenceEn` y `semaforo` de todos los documentos en curso (`EN_TRAMITE` y `DEVUELTO`) y deja el recálculo en la bitácora (`feriado.recalcular_vencimientos`, con la cantidad de documentos afectados). La respuesta de `POST` y `PATCH` incluye `"recalculoPendiente": true`.

### 5.13 Seguridad: usuarios, roles y permisos

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/usuarios` | `SEGURIDAD · VER · todos` | — | Filtros: `areaId`, `rolId`, `activo`, `bloqueado`, `q`. Cada usuario trae `actualizadoEn` (§1, Concurrencia) |
| POST | `/usuarios` | `SEGURIDAD · CREAR · todos` | BR-63, BR-64, BR-70 | Crea el usuario en Better Auth y su perfil `usuario`: `{ correo, nombreCompleto, cargo, areaId, rolIds[] }`; responde `201` con `{ usuario, contrasenaTemporal }` (se muestra una sola vez, `Cache-Control: no-store`) y el usuario debe cambiarla al entrar. Dar `rolIds` exige además `SEGURIDAD · CONFIGURAR` (`403 SIN_PERMISO`). Correo repetido → `409`; oficina o rol inexistente o inactivo → `422`. No hay registro público |
| GET | `/usuarios/:id` | `SEGURIDAD · VER · todos` | BR-64 | Detalle con roles activos, `intentosFallidos` y `bloqueadoHasta` |
| PATCH | `/usuarios/:id` | `SEGURIDAD · EDITAR · todos` | BR-41, BR-42, BR-50, BR-63, BR-70 | `nombreCompleto`, `cargo`, `areaId`, `activo`. Nadie sin `SEGURIDAD · CONFIGURAR` se cambia su propia oficina (`403`). Desactivar revoca sus sesiones; sus documentos asignados vuelven a la bandeja de la oficina, y los que le estaban devueltos como registrador pasan a los usuarios de la oficina de origen con `REGISTRO · EDITAR` (`responsable` en `null`, BR-41). No se puede desactivar al jefe de una oficina activa sin nombrar antes otro jefe (`422`, BR-42) |
| POST | `/usuarios/:id/desbloquear` | `SEGURIDAD · EDITAR · todos` | BR-63, BR-64 | Pone `intentosFallidos` en 0 y `bloqueadoHasta` en `null`. Evento `usuario.desbloquear` |
| POST | `/usuarios/:id/restablecer-contrasena` | `SEGURIDAD · EDITAR · todos` | BR-63 | Genera una contraseña temporal que se muestra una sola vez (`{ contrasenaTemporal }`), revoca las sesiones y obliga a cambiarla. Quien no tiene `SEGURIDAD · CONFIGURAR` solo puede hacerlo con usuarios cuyos permisos cubre con alcance `TODAS` (`403 SIN_PERMISO`). Evento `usuario.restablecer_contrasena` (sin la contraseña) |
| PUT | `/usuarios/:id/roles` | `SEGURIDAD · CONFIGURAR · todos` | BR-50, BR-60, BR-63, BR-70 | Reemplaza los roles: `{ "rolIds": [ … ] }`. Un rol nuevo se inserta (o se reactiva si ya estaba inactivo) y uno quitado se **desactiva** (`usuario_rol.activo = false`); nunca se borra. Eventos `usuario_rol.asignar` y `usuario_rol.quitar` |
| GET | `/roles` | `SEGURIDAD · VER · todos` o `ADMINISTRACION · CONFIGURAR` | — | Roles (`codigo`, `nombre`, `activo`); quien configura flujos elige con ellos el rol de cada etapa |
| POST | `/roles` | `SEGURIDAD · CREAR · todos` | BR-63 | Rol personalizado `{ codigo, nombre }` |
| PATCH | `/roles/:id` | `SEGURIDAD · EDITAR · todos` | BR-50, BR-63 | `nombre`, `activo` |
| GET | `/roles/:id/permisos` | `SEGURIDAD · VER · todos` | BR-60, BR-65 | Permisos del rol con su `alcanceOficina`; con `activo=todos` incluye los revocados |
| PUT | `/roles/:id/permisos` | `SEGURIDAD · CONFIGURAR · todos` | BR-50, BR-60, BR-61, BR-63, BR-65, BR-70 | Reemplaza la matriz del rol: `{ "permisos": [ { modulo, accion, categoria?, tipoDocumentoId?, alcanceOficina } ] }` (`alcanceOficina` ∈ `TODAS`, `PROPIA`). Por cada diferencia, un permiso nuevo se inserta (o se reactiva si ya existía inactivo), uno quitado se **desactiva** (`activo = false`) y uno que solo cambia de `alcanceOficina` se actualiza; nunca se borra. La bitácora registra `permiso.otorgar`, `permiso.revocar` y `permiso.editar`. Enviar `categoria` y `tipoDocumentoId` a la vez, un `tipoDocumentoId` que no existe (`422 REGLA_NEGOCIO`, `BR-60`), o una combinación de módulo, acción y alcance no válida (por ejemplo `PROPIA` en un módulo de configuración, [06-seguridad-rbac.md §3.1](06-seguridad-rbac.md)) → `422 REGLA_NEGOCIO` (`BR-60`) |
| GET | `/permisos/catalogo` | `SEGURIDAD · VER · todos` | BR-60, BR-65 | Valores de `modulo`, `accion_permiso` y `alcance_oficina` y las combinaciones válidas con sus alcances admitidos, para la pantalla de permisos |

### 5.14 Bitácora (auditoría)

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/auditoria/bitacora` | `AUDITORIA · VER · todos` | BR-71, BR-74 | Consulta. Filtros: `usuarioId`, `entidad`, `entidadId`, `documentoId`, `numeroDocumento`, `accion`, `ocurridoDesde`, `ocurridoHasta`. Orden: `id` (por defecto descendente). Admite `despuesDeId` como cursor |
| GET | `/auditoria/bitacora/:id` | `AUDITORIA · VER · todos` | BR-72 | Evento completo con `antes`, `despues`, `ip`, `userAgent`, `hashAnterior` y `hash` |
| POST | `/auditoria/bitacora/verificaciones` | `AUDITORIA · VERIFICAR · todos` | BR-72, BR-73, BR-75 | Verificación de integridad, con un sello opcional (§6.8). El resultado queda en la bitácora |
| GET | `/auditoria/bitacora/exportar` | `AUDITORIA · EXPORTAR · todos` | BR-74 | CSV (`text/csv; charset=utf-8`, con BOM para Excel) con los mismos filtros de la consulta, transmitido en *streaming*. Columnas: `id, ocurridoEn, usuario, accion, entidad, entidadId, documentoNumero, antes, despues, ip, hash`. Registra el evento `bitacora.exportar` con los filtros usados |
| GET | `/auditoria/sellos` | `AUDITORIA · VER · todos` | BR-75 | Sellos diarios generados a las 23:59, hora de Panamá: `id`, `generadoEn`, `ultimoBitacoraId`, `ultimoHash`, `notificados`. Filtros: `generadoDesde`, `generadoHasta` |
| GET | `/auditoria/sellos/:id` | `AUDITORIA · VER · todos` | BR-75 | Un sello |
| GET | `/auditoria/procesos` | `AUDITORIA · VER · todos` | BR-46, BR-75 | Estado de los procesos automáticos desde que arrancó la API: el job de plazos (`plazos`) y el sello diario (`sello`). Cada uno trae `nombre`, `situacion` (`OK`; `SIN_EJECUTAR` si aún no terminó ninguna ejecución; `FALLANDO` si la última terminada falló; `ATRASADO` si la última correcta es más vieja que dos intervalos), `intervaloMinutos`, `ultimoInicio`, `ultimoExito`, `ultimoFallo`, `ultimoError` (solo el mensaje), `ultimaDuracionMs`, `ejecuciones` y `fallos`. Se guarda en memoria: un reinicio lo vacía. Cada ejecución que falla o que hace algo deja además una línea JSON en el log con `proceso` y `ejecucionId` |
| GET | `/auditoria/sellos/:id/descarga` | `AUDITORIA · VERIFICAR · todos` | BR-75 | Descarga el sello como archivo JSON (`application/json`, `Content-Disposition: attachment; filename="sello-AAAA-MM-DD.json"`) con `generadoEn`, `ultimoBitacoraId` y `ultimoHash`, para guardarlo fuera del sistema |

No existen `POST`, `PATCH` ni `DELETE` sobre eventos de la bitácora ni sobre los sellos (BR-71): los eventos los inserta la capa de aplicación y los sellos los genera el job diario, que avisa a los usuarios con `AUDITORIA · VERIFICAR` con una notificación `SELLO_BITACORA` dentro del sistema (BR-75).

### 5.15 Notificaciones

Cada usuario ve solo las suyas (BR-48).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/notificaciones` | Sesión | BR-43, BR-48, BR-75 | Filtros: `leida`, `tipo` (`ASIGNADO`, `POR_VENCER`, `VENCIDO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ANULADO`, `SELLO_BITACORA`, `CONFIG_FLUJO`). Las de un documento traen el documento resumido (`id`, `numero`, `categoria`); si el documento dejó de ser visible para el usuario, se omiten. `SELLO_BITACORA` trae el `selloId` y `CONFIG_FLUJO` el tipo y la etapa afectados |
| GET | `/notificaciones/no-leidas/conteo` | Sesión | — | `{ "datos": { "total": 4 } }` |
| POST | `/notificaciones/:id/leer` | Sesión | — | Marca como leída |
| POST | `/notificaciones/leer-todas` | Sesión | — | Marca todas como leídas |

### 5.16 Indicadores SIG

> **Detalles de la implementación:** los indicadores se calculan en memoria sobre hasta 20 000 documentos del filtro (`desde`/`hasta` por fecha de registro). Cada indicador se devuelve en `datos`; los porcentajes tienen un decimal como máximo y los montos son cadenas con 2 decimales, en balboas. `devoluciones-rechazos` usa documentos devueltos (o rechazados) sobre documentos registrados, no sobre acciones.

Todos son de solo lectura, se calculan a partir de documentos, movimientos y bitácora (BR-80) y aceptan los filtros comunes `desde`, `hasta` (fechas), `categoria`, `tipoDocumentoId`, `claseValor`, `areaId` y `agrupacion` (`dia`, `semana`, `mes`). Solo incluyen los tipos que el usuario puede ver por su alcance. **Alcance de oficina (BR-65):** con `SIG · VER` en `PROPIA` (el jefe de oficina), los indicadores se limitan a los datos de la oficina del usuario y `areaId`, si se envía, debe ser esa oficina; con `TODAS` (Gerencia) se ven todas las oficinas. Los documentos confidenciales se **cuentan** en los agregados, pero su detalle solo se muestra a quien puede verlos (BR-62). Los anulados no cuentan en tiempos ni en cumplimiento (BR-82). Un documento devuelto a su oficina de origen cuenta en esa oficina como *con el registrador* (BR-83). Las definiciones están en [08-indicadores-sig.md](08-indicadores-sig.md).

| Método | Ruta | Permiso | Reglas | Indicador |
| --- | --- | --- | --- | --- |
| GET | `/sig/indicadores/volumen` | `SIG · VER · <categoría/tipo>` | BR-65, BR-80 | Documentos registrados, finalizados, rechazados y archivados por período |
| GET | `/sig/indicadores/tiempos` | `SIG · VER · <categoría/tipo>` | BR-65, BR-80, BR-82 | Tiempo promedio y percentil 90 por trámite y por oficina (`movimiento.duracion_oficina_seg`, `movimiento.area_id`) |
| GET | `/sig/indicadores/cumplimiento` | `SIG · VER · <categoría/tipo>` | BR-45, BR-47, BR-65, BR-80, BR-82, BR-90 | Porcentaje de acciones dentro del plazo por oficina (`movimiento.vencido`), comparado con la meta `sig_meta_a_tiempo` |
| GET | `/sig/indicadores/cuellos-botella` | `SIG · VER · <categoría/tipo>` | BR-47, BR-65, BR-80, BR-83 | Oficinas y etapas con más documentos *por vencer* / *vencido* y mayor tiempo de espera |
| GET | `/sig/indicadores/carga-trabajo` | `SIG · VER · <categoría/tipo>` | BR-41, BR-65, BR-80, BR-83 | Documentos pendientes por oficina y por usuario asignado, con los devueltos a la oficina de origen como *con el registrador* |
| GET | `/sig/indicadores/devoluciones-rechazos` | `SIG · VER · <categoría/tipo>` | BR-34, BR-35, BR-65, BR-80 | Tasa de `DEVOLVER` y `RECHAZAR` sobre el total de acciones, agrupada por `motivo` |
| GET | `/sig/indicadores/montos-en-tramite` | `SIG · VER · VALOR` | BR-16, BR-24, BR-65, BR-80, BR-81 | Suma de montos en `EN_TRAMITE` y `DEVUELTO`, en B/., por clase de valor, tipo, subtipo y tercero |
| GET | `/sig/indicadores/vencimientos` | `SIG · VER · VALOR` | BR-14, BR-24, BR-65, BR-80 | Cobros y contratos por tramo de `fechaVencimiento` (vencidos, 0–30, 31–60, 61–90 días), con su monto en B/. |
| GET | `/sig/indicadores/anulados` | `SIG · VER · <categoría/tipo>` | BR-65, BR-82 | Contador propio de documentos anulados, por motivo |
| GET | `/sig/indicadores/exportar` | `SIG · EXPORTAR · <categoría/tipo>` | BR-65, BR-74, BR-80 | CSV de un indicador (`indicador=<nombre>` y los mismos filtros), con el mismo alcance de oficina. Registra `sig.exportar` |
| GET | `/sig/indicadores/resumen` | `SIG · VER · <categoría/tipo>` | BR-16, BR-65, BR-80, BR-81, BR-82 | Los indicadores principales del tablero en una respuesta: documentos registrados (administrativos y de valor), anulados, tasa de devoluciones, tasa de rechazos, tiempo promedio de trámite de los finalizados (días hábiles), cumplimiento de plazos y montos en trámite (B/.) |
| GET | `/sig/oficinas` | `SIG · VER · <categoría/tipo>` | BR-65 | Las oficinas que el usuario puede pedir como `areaId`: la suya con `PROPIA` y todas las activas con `TODAS` |

> **Series para los gráficos** (docs/08): además de lo anterior, `datos` trae en `volumen` `porTipo` (conteo por estado); en `tiempos` `medianaDiasHabiles`, `porEtapa`, `histograma` y `porOficina[].medianaDias`; en `cumplimiento` `porPeriodo` (por mes, con la meta); en `cuellos-botella` `antiguedad` (vencidos por tramos de días en la oficina); en `carga-trabajo` `pendientesYResueltos` y `accionesPorUsuario` (sin los confidenciales que el usuario no puede abrir); en `devoluciones-rechazos` `matriz` y `rechazosPorTipo`; y `montos-en-tramite` añade `porSubtipo[].grupo` (el tipo).

## 6. Ejemplos detallados

### 6.1 Registro de un documento administrativo

**Paso 1 (opcional) — extraer los datos de un PDF** (§5.5):

```http
POST /api/v1/documentos/administrativos/extraer
Content-Type: multipart/form-data; boundary=----sgd

------sgd
Content-Disposition: form-data; name="tipoDocumentoId"

0193a8e2-0000-7000-8000-00000000a101
------sgd
Content-Disposition: form-data; name="archivo"; filename="memo-88.pdf"
Content-Type: application/pdf

%PDF-1.7 …
------sgd--
```

**Respuesta `200`** (nada se guardó):

```json
{
  "datos": {
    "valores": {
      "remitente": "Gerencia de Operaciones",
      "destinatario": "Departamento Legal",
      "asunto": "Revisión del contrato de mantenimiento 2027",
      "descripcion": "Se solicita revisión de las cláusulas de penalidad antes de la firma.",
      "datosExtra": { "referencia_externa": "OP-2026-88" }
    },
    "camposNoEncontrados": ["datosExtra.fecha_recepcion"],
    "observaciones": [],
    "pdfOrigen": {
      "nombre": "memo-88.pdf",
      "sha256": "9f2c4b7a0d1e3f5a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3be1",
      "firma": "v1.5d0c…a9"
    }
  },
  "advertencias": []
}
```

**Paso 2 — registrar.** El usuario completa `fecha_recepcion`, revisa los demás valores y confirma. **Sin PDF** se envía el mismo JSON sin `pdfOrigen` (BR-05).

```http
POST /api/v1/documentos/administrativos
Content-Type: application/json
```

```json
{
  "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000a101",
  "remitente": "Gerencia de Operaciones",
  "destinatario": "Departamento Legal",
  "asunto": "Revisión del contrato de mantenimiento 2027",
  "descripcion": "Se solicita revisión de las cláusulas de penalidad antes de la firma.",
  "datosExtra": { "referencia_externa": "OP-2026-88", "fecha_recepcion": "2026-12-05" },
  "confidencial": false,
  "pdfOrigen": {
    "nombre": "memo-88.pdf",
    "sha256": "9f2c4b7a0d1e3f5a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3be1",
    "firma": "v1.5d0c…a9"
  }
}
```

Proceso (una transacción): valida con el esquema del tipo (campos base BR-13 + adicionales activos BR-18 a BR-22); comprueba que el tipo sea `ADMINISTRATIVO`, esté activo y tenga un flujo vigente (BR-10, BR-11, BR-23, BR-30); si trae `pdfOrigen`, verifica su firma (API-10) y guarda `pdf_origen_nombre` y `pdf_origen_sha256` (BR-06); asigna el número con `secuencia_documento` usando el año en hora de Panamá (BR-01, BR-02, BR-90); fija `areaOrigen` con la oficina del registrador; fija la versión vigente del flujo (BR-31) y deja el documento **`EN_TRAMITE` en la primera etapa que aplica** (BR-32, BR-38), con `areaActual`, `oficinaIngresoEn`, `oficinaVenceEn` y `semaforo = EN_TIEMPO` (BR-45, BR-47); inserta el movimiento `REGISTRAR` con esa etapa (BR-39) y el evento `documento.registrar` (BR-70). Después del commit avisa `ASIGNADO` a los responsables de la primera etapa (BR-48). Si el tipo no tiene flujo vigente → `422 REGLA_NEGOCIO` con `regla: "BR-30"`.

**Confidencialidad (BR-08):** si se omite `confidencial`, se toma `confidencialPorDefecto` del tipo. El registrador puede enviar `true` aunque el tipo no lo exija, pero si el tipo es confidencial por defecto y envía `false` → `422 REGLA_NEGOCIO` con `regla: "BR-08"`.

**Respuesta `201 Created`**

```http
Location: /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001
ETag: "W/\"1733576321000\""
```

```json
{
  "datos": {
    "id": "0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001",
    "numero": "SGD-2026-000123",
    "categoria": "ADMINISTRATIVO",
    "tipo": { "id": "0193a8e2-0000-7000-8000-00000000a101", "codigo": "MEMO", "nombre": "Memorando" },
    "remitente": "Gerencia de Operaciones",
    "destinatario": "Departamento Legal",
    "asunto": "Revisión del contrato de mantenimiento 2027",
    "descripcion": "Se solicita revisión de las cláusulas de penalidad antes de la firma.",
    "datosExtra": { "referencia_externa": "OP-2026-88", "fecha_recepcion": "2026-12-05" },
    "confidencial": false,
    "pdfOrigenNombre": "memo-88.pdf",
    "pdfOrigenSha256": "9f2c4b7a0d1e3f5a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3be1",
    "areaOrigen": { "id": "0193…ar01", "codigo": "REC", "nombre": "Recepción" },
    "areaActual": { "id": "0193…ar03", "codigo": "OPE", "nombre": "Operaciones" },
    "estado": "EN_TRAMITE",
    "flujo": { "id": "0193…f001", "version": 3 },
    "etapaActual": {
      "id": "0193a8e2-0000-7000-8000-0000000e0001", "orden": 1, "nombre": "Revisión de área",
      "area": { "id": "0193…ar03", "codigo": "OPE", "nombre": "Operaciones" },
      "rol": { "id": "0193…r002", "codigo": "REVISOR", "nombre": "Revisor" }
    },
    "responsable": null,
    "oficinaIngresoEn": "2026-12-07T12:58:41Z",
    "oficinaVenceEn": "2027-01-22T04:59:59Z",
    "semaforo": "EN_TIEMPO",
    "accionesDisponibles": ["ANULAR"],
    "creadoEn": "2026-12-07T12:58:41Z",
    "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
    "actualizadoEn": "2026-12-07T12:58:41Z",
    "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
  },
  "advertencias": []
}
```

`oficinaVenceEn` es el fin del 21 de enero de 2027 en hora de Panamá: 30 días hábiles completos posteriores al 7 de diciembre, sin fines de semana ni los feriados activos del 8 y el 25 de diciembre y el 1 de enero (BR-45, BR-46).

**Error de validación `422`**

```json
{
  "error": {
    "codigo": "VALIDACION",
    "mensaje": "Hay campos con errores.",
    "detalles": [
      { "campo": "asunto", "codigo": "requerido", "mensaje": "El asunto es obligatorio.", "regla": "BR-13" },
      { "campo": "datosExtra.fecha_recepcion", "codigo": "formato", "mensaje": "Debe ser una fecha AAAA-MM-DD.", "regla": "BR-19" }
    ],
    "traceId": "01JEX3K9Q2M8ZC7T4V5N6B1A0D"
  }
}
```

### 6.2 Registro de un documento de valor

Registro manual (sin `pdfOrigen`):

```http
POST /api/v1/documentos/valor
Content-Type: application/json
```

```json
{
  "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000b201",
  "subtipoDocumentoId": "0193a8e2-0000-7000-8000-00000000s003",
  "monto": "48500.00",
  "terceroId": "0193a8e2-0000-7000-8000-00000000t044",
  "fechaVencimiento": null,
  "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
  "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] }
}
```

En lugar de `terceroId` se puede enviar `"tercero": { "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." }` para crearlo en la misma transacción, si el usuario tiene `ADMINISTRACION · CREAR · VALOR` (o con alcance *todos*) (BR-17); si no → `403 SIN_PERMISO`. Enviar ambos → `422`.

Validaciones específicas: tipo `VALOR`, activo y con flujo vigente (BR-10, BR-23, BR-30); subtipo activo y del tipo elegido (BR-15); `monto` en B/., como cadena decimal, mayor que 0 y con máximo 2 decimales (BR-16); no se acepta ningún campo de moneda (`422`, `no_permitido`); tercero activo (BR-17); `fechaVencimiento` opcional, como fecha `AAAA-MM-DD` (BR-14); `remitente`, `destinatario` y `asunto` no se aceptan (BR-14). La etapa adicional por monto se evalúa en el registro con `monto >= montoDesde` (BR-38): con B/. 48,500.00 y un umbral de B/. 25,000.00, el documento pasará por la etapa 3 del flujo de §5.11.

**Respuesta `201 Created`** (con advertencia de posible duplicado, BR-07, que no bloquea y queda en la bitácora):

```json
{
  "datos": {
    "id": "0193a8e2-7d01-7b22-8c11-4e6a2d9b0002",
    "numero": "SGD-2026-000124",
    "categoria": "VALOR",
    "tipo": { "id": "0193a8e2-0000-7000-8000-00000000b201", "codigo": "OC", "nombre": "Orden de compra", "claseValor": "ORDEN_COMPRA" },
    "subtipo": { "id": "0193a8e2-0000-7000-8000-00000000s003", "codigo": "SERV", "nombre": "Servicios" },
    "monto": "48500.00",
    "tercero": { "id": "0193a8e2-0000-7000-8000-00000000t044", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." },
    "fechaVencimiento": null,
    "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
    "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] },
    "confidencial": false,
    "pdfOrigenNombre": null,
    "pdfOrigenSha256": null,
    "areaOrigen": { "id": "0193…ar01", "codigo": "REC", "nombre": "Recepción" },
    "areaActual": { "id": "0193…ar02", "codigo": "COM", "nombre": "Compras" },
    "estado": "EN_TRAMITE",
    "etapaActual": { "id": "0193…e001", "orden": 1, "nombre": "Revisión de compras" },
    "responsable": null,
    "oficinaIngresoEn": "2026-12-07T13:20:05Z",
    "oficinaVenceEn": "2027-01-22T04:59:59Z",
    "semaforo": "EN_TIEMPO",
    "creadoEn": "2026-12-07T13:20:05Z",
    "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
    "actualizadoEn": "2026-12-07T13:20:05Z",
    "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
  },
  "advertencias": [
    {
      "codigo": "POSIBLE_DUPLICADO",
      "regla": "BR-07",
      "mensaje": "Existe un documento del mismo tipo, proveedor y monto (B/. 48,500.00) registrado hace 2 días.",
      "documentos": [ { "id": "0193…0f9a", "numero": "SGD-2026-000117", "estado": "EN_TRAMITE" } ]
    }
  ]
}
```

### 6.3 Aprobar

```http
POST /api/v1/documentos/valor/0193a8e2-7d01-7b22-8c11-4e6a2d9b0002/acciones/aprobar
Content-Type: application/json

{ "comentario": "Cotizaciones verificadas; precio dentro del presupuesto." }
```

El caso de uso `AprobarEtapa` verifica: estado `EN_TRAMITE` (si no, `409`); que el usuario sea el asignado o, si no hay, que tenga el rol de la etapa y pertenezca a su oficina (BR-36); que haya un comentario de al menos 20 caracteres y se cumplan las validaciones de la etapa: `camposRequeridos` (BR-33). No hay segregación de funciones (BR-37): quien registró o aprobó antes puede aprobar. Luego pasa a la siguiente etapa que aplique (la etapa adicional se incluye si `monto` es **mayor o igual** al umbral y se salta si no, BR-38) o a `FINALIZADO`. Si la nueva etapa es de otra oficina, fija `areaActual`, `oficinaIngresoEn` y `oficinaVenceEn` con 30 días hábiles en hora de Panamá (BR-45); si es de la misma oficina, el plazo sigue. Deja `responsable` en `null`, inserta el movimiento (BR-39) con `areaId`, `duracionOficinaSeg` y `vencido`, y genera la notificación `ASIGNADO` a los responsables de la nueva etapa, o `FINALIZADO` al registrador (BR-48).

**Respuesta `200`** (la etapa 2 era de Compras, igual que la 1, y la etapa 3 es de Dirección Financiera):

```json
{
  "datos": {
    "documento": {
      "id": "0193a8e2-7d01-7b22-8c11-4e6a2d9b0002",
      "numero": "SGD-2026-000124",
      "estado": "EN_TRAMITE",
      "etapaActual": {
        "id": "0193…e003", "orden": 3, "nombre": "Autorización de Dirección Financiera", "esAdicional": true,
        "area": { "codigo": "DFI", "nombre": "Dirección Financiera" },
        "rol": { "codigo": "APROBADOR", "nombre": "Aprobador" }
      },
      "areaActual": { "codigo": "DFI", "nombre": "Dirección Financiera" },
      "responsable": null,
      "oficinaIngresoEn": "2026-12-09T15:02:11Z",
      "oficinaVenceEn": "2027-01-23T04:59:59Z",
      "semaforo": "EN_TIEMPO",
      "actualizadoEn": "2026-12-09T15:02:11Z"
    },
    "movimiento": {
      "id": "0193…m031",
      "accion": "APROBAR",
      "etapa": { "orden": 2, "nombre": "Aprobación de jefatura" },
      "area": { "codigo": "COM", "nombre": "Compras" },
      "motivo": null,
      "estadoAnterior": "EN_TRAMITE",
      "estadoNuevo": "EN_TRAMITE",
      "comentario": "Cotizaciones verificadas; precio dentro del presupuesto.",
      "usuario": { "id": "0193…u021", "nombreCompleto": "Luis Gómez" },
      "ocurridoEn": "2026-12-09T15:02:11Z",
      "duracionOficinaSeg": 178926,
      "vencido": false
    }
  }
}
```

`duracionOficinaSeg` mide el tiempo en Compras desde que el documento entró (registro, 7 de diciembre), porque las etapas 1 y 2 son de la misma oficina.

**Errores frecuentes**

```json
{ "error": { "codigo": "VALIDACION", "regla": "BR-33",
  "mensaje": "La aprobación exige un comentario de al menos 20 caracteres",
  "detalles": [{ "campo": "comentario", "codigo": "muy_corto", "mensaje": "El comentario debe tener al menos 20 caracteres." }],
  "traceId": "01JEX4…" } }
```

```json
{ "error": { "codigo": "REGLA_NEGOCIO", "regla": "BR-33",
  "mensaje": "La etapa «Revisión de compras» requiere el campo «Plazo de entrega».",
  "detalles": [
    { "campo": "datosExtra.plazo_entrega", "codigo": "requerido", "mensaje": "La etapa requiere este campo." }
  ],
  "traceId": "01JEX4…" } }
```

### 6.4 Devolver

```http
POST /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001/acciones/devolver
Content-Type: application/json

{
  "motivoId": "0193a8e2-0000-7000-8000-0000000d0004",
  "comentario": "Falta indicar las tarifas actualizadas del anexo B.",
  "etapaDestinoId": "0193a8e2-0000-7000-8000-0000000e0001"
}
```

Verifica: `motivoId` activo y de tipo `DEVOLUCION`, `comentario` no vacío y destino válido (BR-35): `etapaDestinoId` pertenece a la misma versión del flujo, tiene `orden` **menor** que la etapa actual y fue recorrida por el documento (no una etapa adicional saltada), o es `null` para devolver a la **oficina de origen**. Desde la etapa 1 solo se acepta `null`. También asignación, rol y oficina (BR-36).

- **Destino etapa:** el documento queda `DEVUELTO` en esa etapa, **sin usuario asignado** (`responsable` en `null`, bandeja de la oficina de la etapa), con el plazo reiniciado en esa oficina (BR-45, BR-49), y se notifica `DEVUELTO` a los usuarios de la oficina con el rol de la etapa (BR-48).
- **Destino oficina de origen:** el documento queda `DEVUELTO` con `etapaActual` en `null`, `areaActual` = `areaOrigen` y `responsable` = el registrador; el plazo de 30 días hábiles **también corre** en la oficina de origen (BR-45, BR-49). Aparece en la bandeja de devueltos (§5.7) y se le notifica `DEVUELTO` (BR-48). Si el registrador está inactivo, `responsable` queda en `null` y el documento pasa a los usuarios de la oficina de origen con `REGISTRO · EDITAR` (BR-41). Al reenviar, entra en la primera etapa que aplique.

**Respuesta `200`**

```json
{
  "datos": {
    "documento": {
      "id": "0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001",
      "numero": "SGD-2026-000123",
      "estado": "DEVUELTO",
      "etapaActual": { "id": "0193a8e2-0000-7000-8000-0000000e0001", "orden": 1, "nombre": "Revisión de área" },
      "areaActual": { "codigo": "OPE", "nombre": "Operaciones" },
      "responsable": null,
      "oficinaIngresoEn": "2026-12-10T15:15:00Z",
      "oficinaVenceEn": "2027-01-26T04:59:59Z",
      "semaforo": "EN_TIEMPO"
    },
    "movimiento": {
      "id": "0193…m040",
      "accion": "DEVOLVER",
      "etapa": { "orden": 2, "nombre": "Revisión legal" },
      "area": { "codigo": "LEG", "nombre": "Legal" },
      "etapaDestino": { "orden": 1, "nombre": "Revisión de área" },
      "motivo": { "id": "0193a8e2-0000-7000-8000-0000000d0004", "tipo": "DEVOLUCION", "codigo": "FALTA_DATO", "descripcion": "Falta un dato" },
      "estadoAnterior": "EN_TRAMITE",
      "estadoNuevo": "DEVUELTO",
      "comentario": "Falta indicar las tarifas actualizadas del anexo B.",
      "usuario": { "id": "0193…u033", "nombreCompleto": "María Ruiz" },
      "ocurridoEn": "2026-12-10T15:15:00Z",
      "duracionOficinaSeg": 90300,
      "vencido": false
    }
  }
}
```

**Etapa de destino no válida `422`**

```json
{ "error": { "codigo": "REGLA_NEGOCIO", "regla": "BR-35",
  "mensaje": "Solo se puede devolver a una etapa anterior a la actual o a la oficina de origen.",
  "detalles": [ { "campo": "etapaDestinoId", "codigo": "no_permitido", "mensaje": "La etapa 3 no es anterior a la etapa 2." } ],
  "traceId": "01JEX5…" } }
```

### 6.5 Reasignar

```http
POST /api/v1/documentos/valor/0193a8e2-7d01-7b22-8c11-4e6a2d9b0002/acciones/reasignar
Content-Type: application/json

{ "usuarioDestinoId": "0193…u045", "comentario": "Luis está de vacaciones hasta el lunes." }
```

El caso de uso `ReasignarDocumento` verifica (BR-41): estado `EN_TRAMITE` o `DEVUELTO` (si no, `409`); que el usuario sea el jefe (`area.jefe_usuario_id`) de la **oficina actual** del documento (`area_actual_id`) (si no, `403` con `regla: "BR-41"`); que `usuarioDestinoId` esté activo y tenga el rol de la etapa actual, sin importar su oficina, porque la asignación reemplaza la condición de oficina (BR-36); y que no quede impedido por la segregación de funciones en esta pasada (BR-37) (si no, `422 REGLA_NEGOCIO`). En un documento devuelto a la oficina de origen, que no tiene etapa, el destino debe ser un usuario de esa oficina con `REGISTRO · EDITAR` (ver API-09 en §8). Fija `documento.responsable_usuario_id`, inserta el movimiento `REASIGNAR` con `usuarioDestinoId` y **no** reinicia el plazo (BR-49). Notifica `ASIGNADO` al nuevo responsable (BR-48). Toda oficina activa tiene jefe (BR-42), así que nunca se escala a la oficina padre.

### 6.6 Crear un campo adicional

```http
POST /api/v1/tipos-documento/0193a8e2-0000-7000-8000-00000000b201/campos
Content-Type: application/json
```

```json
{
  "clave": "forma_pago",
  "etiqueta": "Forma de pago",
  "tipoDato": "lista_multiple",
  "obligatorio": true,
  "orden": 4,
  "opciones": [
    { "valor": "TRANSFERENCIA", "etiqueta": "Transferencia bancaria" },
    { "valor": "CHEQUE", "etiqueta": "Cheque" }
  ],
  "validacion": null,
  "ayuda": "Seleccione una o más formas de pago acordadas."
}
```

Validaciones: `clave` en `snake_case`, única en el tipo y distinta de los nombres de columna de los campos base: `remitente`, `destinatario`, `asunto`, `monto`, `tercero_id`, `subtipo_documento_id`, `descripcion` y `fecha_vencimiento` (BR-20); `tipoDato` dentro de BR-19; `opciones` obligatorias y no vacías solo para `lista` y `lista_multiple`; `validacion` coherente con el tipo de dato (`min`/`max` en `numero` y `decimal`, `longitudMax`/`regex` en `texto` y `texto_largo`). El cambio queda en la bitácora como `campo.crear` (BR-63). La regla para extraer el campo de un PDF se crea aparte (§6.9).

> **Nota:** la `clave` se guarda en `snake_case` (BR-20) y es también la clave dentro de `datosExtra`; por eso, a diferencia del resto del JSON, las claves de `datosExtra` **no** se convierten a camelCase.

**Respuesta `201 Created`**

```json
{
  "datos": {
    "id": "0193a8e2-0000-7000-8000-00000000c019",
    "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000b201",
    "clave": "forma_pago",
    "etiqueta": "Forma de pago",
    "tipoDato": "lista_multiple",
    "obligatorio": true,
    "orden": 4,
    "opciones": [
      { "valor": "TRANSFERENCIA", "etiqueta": "Transferencia bancaria" },
      { "valor": "CHEQUE", "etiqueta": "Cheque" }
    ],
    "validacion": null,
    "ayuda": "Seleccione una o más formas de pago acordadas.",
    "activo": true,
    "creadoEn": "2026-12-07T16:40:00Z",
    "creadoPor": { "id": "0193…u001", "nombreCompleto": "Admin SGD" }
  }
}
```

**Clave repetida `409`**

```json
{ "error": { "codigo": "RECURSO_DUPLICADO", "regla": "BR-20",
  "mensaje": "Ya existe un campo con la clave «forma_pago» en este tipo.",
  "detalles": [ { "campo": "clave", "codigo": "duplicado", "mensaje": "La clave debe ser única dentro del tipo." } ],
  "traceId": "01JEX6…" } }
```

### 6.7 Esquema del formulario dinámico

`GET /api/v1/tipos-documento/:id/esquema-formulario[?documentoId=<uuid>]`

Devuelve todo lo que la SPA necesita para construir el formulario y su esquema Zod (con la función compartida de `packages/shared`). Sin `documentoId` incluye solo campos activos (registro nuevo, BR-21, BR-23). Con `documentoId` (edición de un documento devuelto) incluye además los campos inactivos que tienen valor en ese documento, marcados `soloLectura: true` (BR-21). `tieneReglasExtraccion` indica si la SPA debe ofrecer la carga de un PDF (BR-25).

```json
{
  "datos": {
    "tipo": { "id": "0193…b201", "codigo": "OC", "nombre": "Orden de compra", "categoria": "VALOR", "claseValor": "ORDEN_COMPRA", "confidencialPorDefecto": false, "tieneReglasExtraccion": true },
    "camposBase": [
      { "clave": "subtipoDocumentoId", "etiqueta": "Subtipo", "tipoDato": "lista", "obligatorio": true, "regla": "BR-14" },
      { "clave": "monto", "etiqueta": "Monto (B/.)", "tipoDato": "decimal", "obligatorio": true, "validacion": { "min": 0.01, "decimales": 2 }, "regla": "BR-16" },
      { "clave": "terceroId", "etiqueta": "Proveedor / acreedor", "tipoDato": "lista", "obligatorio": true, "regla": "BR-17" },
      { "clave": "fechaVencimiento", "etiqueta": "Fecha de vencimiento", "tipoDato": "fecha", "obligatorio": false, "regla": "BR-14" },
      { "clave": "descripcion", "etiqueta": "Descripción", "tipoDato": "texto_largo", "obligatorio": true, "regla": "BR-14" }
    ],
    "subtipos": [ { "id": "0193…s003", "codigo": "SERV", "nombre": "Servicios" } ],
    "camposAdicionales": [
      { "id": "0193…c011", "clave": "plazo_entrega", "etiqueta": "Plazo de entrega (días)", "tipoDato": "numero", "obligatorio": true, "orden": 1, "validacion": { "min": 1, "max": 365 }, "ayuda": null, "soloLectura": false },
      { "id": "0193…c019", "clave": "forma_pago", "etiqueta": "Forma de pago", "tipoDato": "lista_multiple", "obligatorio": true, "orden": 4,
        "opciones": [ { "valor": "TRANSFERENCIA", "etiqueta": "Transferencia bancaria" }, { "valor": "CHEQUE", "etiqueta": "Cheque" } ], "soloLectura": false }
    ],
    "generadoEn": "2026-12-07T16:41:02Z"
  }
}
```

La respuesta lleva `ETag`; la SPA la cachea con TanStack Query y la invalida cuando cambia un campo. La API vuelve a validar siempre en el servidor con el mismo esquema (BR-22). Si `confidencialPorDefecto` es `true`, la SPA muestra la casilla *Confidencial* marcada y sin opción de desmarcarla al registrar (BR-08).

### 6.8 Verificar la integridad de la bitácora

```http
POST /api/v1/auditoria/bitacora/verificaciones
Content-Type: application/json

{
  "sello": { "ultimoBitacoraId": 151900, "ultimoHash": "a41c…9e" }
}
```

Recalcula `SHA-256(hashAnterior ‖ JSON canónico)` desde el primer evento y reporta el primer evento cuyo hash no coincide (BR-72, BR-73). `sello` es **opcional**: es un sello diario que el auditor descargó y guardó fuera del sistema (BR-75). Si se envía, se comprueba además que el evento `ultimoBitacoraId` exista en la cadena actual y tenga ese hash, lo que detecta una cadena truncada o recalculada por completo. Sin sello, el cuerpo puede ser `{}`. La verificación no modifica datos de negocio, pero inserta el evento `bitacora.verificar` con el resultado (BR-73).

**Respuesta `200` — cadena íntegra**

```json
{
  "datos": {
    "integra": true,
    "eventosVerificados": 152340,
    "ultimoEventoId": 152340,
    "primerEventoInvalido": null,
    "sello": { "ultimoBitacoraId": 151900, "coincide": true },
    "duracionMs": 4120,
    "verificadoEn": "2026-12-07T17:00:12Z"
  }
}
```

**Respuesta `200` — alteración detectada** (la verificación terminó bien; el hallazgo es parte del resultado, no un error HTTP):

```json
{
  "datos": {
    "integra": false,
    "eventosVerificados": 152340,
    "ultimoEventoId": 152340,
    "primerEventoInvalido": {
      "id": 98211,
      "ocurridoEn": "2026-10-14T19:22:03Z",
      "accion": "documento.editar",
      "entidad": "documento",
      "entidadId": "0193…44aa",
      "hashAlmacenado": "4be1…07",
      "hashCalculado": "c93f…d2"
    },
    "sello": { "ultimoBitacoraId": 151900, "coincide": false },
    "duracionMs": 4388,
    "verificadoEn": "2026-12-07T17:05:40Z"
  }
}
```

Sin sello en la petición, `sello` es `null` en la respuesta.

### 6.9 Crear una regla de extracción

```http
POST /api/v1/tipos-documento/0193a8e2-0000-7000-8000-00000000b201/reglas-extraccion
Content-Type: application/json
```

```json
{ "campo": "monto", "metodo": "PATRON", "etiqueta": null, "patron": "Total a pagar:\\s*B/\\.\\s*([\\d,]+\\.\\d{2})" }
```

Validaciones (`422`): `campo` es el nombre de columna de un campo base de la categoría del tipo (BR-13, BR-14, BR-20) o la clave de un campo adicional del tipo; con `metodo: "ETIQUETA"`, `etiqueta` es obligatoria (p. ej. `"Asunto:"`) y `patron` debe ser `null`; con `metodo: "PATRON"`, `patron` es una expresión regular válida con **exactamente un** grupo de captura, de hasta 500 caracteres. Ya existe una regla para el mismo `(tipo, campo)` → `409 RECURSO_DUPLICADO` (BR-25). El cambio queda en la bitácora como `regla_extraccion.crear` (BR-63). Al extraer, el valor capturado se normaliza según el tipo de dato del campo (en `monto`, sin separadores de miles: `"48500.00"`) y se valida antes de proponerse (§5.5).

**Respuesta `201 Created`**

```json
{
  "datos": {
    "id": "0193a8e2-0000-7000-8000-0000000x0007",
    "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000b201",
    "campo": "monto",
    "metodo": "PATRON",
    "etiqueta": null,
    "patron": "Total a pagar:\\s*B/\\.\\s*([\\d,]+\\.\\d{2})",
    "activo": true,
    "creadoEn": "2026-12-07T16:50:00Z",
    "creadoPor": { "id": "0193…u001", "nombreCompleto": "Admin SGD" }
  }
}
```

## 7. Resumen de rutas por módulo

| Módulo (`modulo`) | Prefijos de ruta |
| --- | --- |
| `REGISTRO` | `POST /documentos/{administrativos|valor}`, `POST /documentos/{…}/extraer`, `PATCH /documentos/{…}/:id`, `/documentos/{…}/verificar-duplicados`, `/tipos-documento/:id/esquema-formulario`, `/bandejas/{…}/devueltos` |
| `TRAMITACION` | `/documentos/{…}/:id/acciones/*` (aprobar, rechazar, devolver, reenviar, reasignar, archivar, anular), `/bandejas/administrativos`, `/bandejas/valor` |
| `SEGUIMIENTO` | `GET /documentos/{…}`, `GET /documentos/{…}/:id`, `/documentos/{…}/exportar`, `/seguimiento`, `/movimientos`, `/linea-tiempo` |
| `EXPEDIENTES` | `/expedientes/*` (la acción `VER_CONFIDENCIAL` no tiene ruta propia: amplía la visibilidad en todas las lecturas de documentos, BR-62) |
| `TIPOS_CAMPOS` | `/tipos-documento`, `/subtipos`, `/campos`, `/reglas-extraccion` |
| `ADMINISTRACION` | `/tipos-documento/:id/flujos`, `/flujos/*`, `/terceros`, `/feriados`, `/motivos`, `/parametros`, `/areas` |
| `SEGURIDAD` | `/usuarios`, `/roles`, `/permisos/catalogo` |
| `AUDITORIA` | `/auditoria/bitacora/*`, `/auditoria/sellos/*` |
| `SIG` | `/sig/indicadores/*` |
| (Sesión y salud) | `GET /salud` (pública), `/sesion`, `/notificaciones/*`, `/bandejas/resumen`, `GET /areas`, `GET /motivos` (activos) |

## 8. Decisiones confirmadas

Estos puntos estaban abiertos. El product owner confirmó el 2026-12-08 el supuesto de cada uno, y ya forman parte de [03-reglas-de-negocio.md](03-reglas-de-negocio.md) v0.4 (BR-06, BR-41, BR-45, BR-46 y BR-65).

| ID | Punto | Decisión |
| --- | --- | --- |
| API-09 | BR-41 permite reasignar un documento `DEVUELTO` a «un usuario que tenga el rol de la etapa», pero un documento devuelto a la **oficina de origen** no tiene etapa | Lo reasigna el jefe de la oficina de origen, a un usuario activo de esa oficina con `REGISTRO · EDITAR`, por analogía con la última frase de BR-41 |
| API-10 | BR-06 guarda el hash del PDF como evidencia, pero en el flujo de 2 pasos el registro recibe el hash del cliente, que podría alterarlo | `/extraer` devuelve `pdfOrigen.firma`, un HMAC de `nombre`, `sha256`, usuario y hora de emisión con un secreto del servidor (`PDF_FIRMA_SECRET`), válido 2 horas. El registro rechaza un `pdfOrigen` con firma inválida o vencida (`422`, `BR-06`) |
| API-11 | BR-65 limita los **expedientes** del jefe a su oficina, pero un expediente no tiene oficina | Con `EXPEDIENTES · VER` en `PROPIA`, se ven los expedientes que tienen al menos un documento activo de la oficina; dentro, los documentos de otras oficinas se cuentan en `documentosOcultos` |
| API-12 | BR-46 obliga a recalcular los vencimientos cuando cambia un feriado, pero ninguna regla dice qué pasa con los documentos en curso si cambia el parámetro `plazo_oficina_dias` | El cambio dispara el mismo recálculo de §5.12 para todos los documentos en curso, y queda en la bitácora (`parametro.editar` y el recálculo) |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acciones de permiso definitivas (`ENVIAR`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `VERIFICAR`); acción `REASIGNAR` y `responsable`; motivos del catálogo en rechazar, devolver y anular; devolución al registrador; catálogos de motivos y parámetros; sellos de bitácora; feriados con `id` y `activo`; desvínculo de expedientes; `fechaVencimiento` y `claseValor`; exportaciones de listados; se eliminan las rutas `DELETE` |
| 0.3 | 2026-12-08 | Alineado con 01, 02, 03 y 04 v0.3: el documento nace `EN_TRAMITE` y se elimina la acción `ENVIAR`; plazo único por oficina (`oficinaIngresoEn`, `oficinaVenceEn`, `areaActual`) sin plazo por etapa; se eliminan las rutas de adjuntos y versiones, monedas y tipos de cambio; montos solo en B/. sin campo de moneda; registro desde PDF en 2 pasos con `POST …/extraer` y `pdfOrigenNombre` / `pdfOrigenSha256`; CRUD de reglas de extracción y de feriados con recálculo de vencimientos; alcance de oficina (`TODAS` / `PROPIA`) en permisos, listados, bandejas, expedientes y SIG; edición solo en `DEVUELTO`; anulación sin `motivoAnulacion`; jefe obligatorio por oficina; advertencias de BR-43 al configurar flujos; descarga de sellos y verificación con un sello opcional; rangos de parámetros de BR-90; citas renumeradas (BR-45 a BR-49); se cierran API-01 a API-08 de v0.2 y quedan los nuevos API-09 a API-12 |
| 0.4 | 2026-12-09 | Agrega `GET /api/v1/salud` (§5.1 y §7), público, con `200` y `503` `SERVICIO_NO_DISPONIBLE` en el formato de error de §2 (issue #14) |
| 0.5 | 2026-12-09 | Autenticación (issue #15): §1.2 solo quedan abiertas `sign-in/email`, `sign-out` y `get-session` (el resto responde `404`; `change-password` se abrirá con #17) y el token no viaja en el cuerpo; §1.3 CSRF con un middleware propio en `/api/v1` y `/api/auth` en lugar de `csrf()` de Hono; §2.1 respuestas del inicio de sesión (`401` genérico para cualquier rechazo, `429` con `Retry-After`); §5.1 campos que `/sesion` entrega hoy |
| 0.6 | 2026-12-10 | Bitácora (issue #34): §1.1 aclara el alcance de `X-Request-Id`; §1.2 el inicio y el cierre de sesión quedan en la bitácora |
| 0.7 | 2026-12-12 | RBAC (issue #16): `GET /sesion` entrega `roles` y `permisos` efectivos; `GET /usuarios` mínimo (`rolIds`); el alcance por tipo se rechaza hasta #18; `rolIds` repetidos o con roles inexistentes o inactivos → `422 VALIDACION`; usuario o rol inexistente → `404`; código de rol repetido → `409 RECURSO_DUPLICADO`; un `PUT` idéntico al estado actual responde `200` sin eventos; la salvaguarda del último administrador responde `422 REGLA_NEGOCIO` (`BR-63`) |
| 0.8 | 2026-12-13 | Oficinas, usuarios y terceros (issue #17): `POST /sesion/contrasena` reemplaza a `change-password`; `/sesion` entrega `area`, `esJefeDe[]` y `debeCambiarContrasena` y, con contraseña temporal, el resto responde `403 CAMBIO_CONTRASENA_REQUERIDO`; el alta devuelve la contraseña temporal una sola vez; `403 SIN_PERMISO` al dar roles sin `CONFIGURAR`, al restablecer a quien tiene más permisos y al cambiarse la propia oficina; el tercero con identificación repetida responde `409 RECURSO_DUPLICADO` |
| 0.9 | 2026-12-13 | Tipos, subtipos y campos (issue #18): el alcance por tipo de `PUT /roles/:id/permisos` ya se admite (un tipo inexistente → `422 BR-60`); `GET /tipos-documento` solo entrega los tipos que el permiso alcanza; `categoria`, `codigo`, `clave` y `tipoDato` son inmutables (`422` con `no_permitido`); una clave de campo repetida responde `409 RECURSO_DUPLICADO` y una que coincide con un campo base, `422 REGLA_NEGOCIO` (`BR-20`); `PUT .../campos/orden` exige todos los campos del tipo |
| 0.10 | 2026-12-13 | Feriados, motivos y parámetros (issue #29): `/sesion` entrega `configuracion`; `GET /motivos` sin `activo` entrega solo los activos y los inactivos exigen `ADMINISTRACION · VER`; `tipo` y `codigo` de un motivo son inmutables (`422 no_permitido`); un valor de parámetro fuera de rango, decimal o de otro tipo → `422 VALIDACION`; el recálculo por feriados y `If-Match` quedan pendientes |
| 0.11 | 2026-12-13 | Reglas de extracción y `POST …/extraer` (issue #32): `campo` de una regla solo admite los campos base extraíbles de la categoría (`remitente`, `destinatario`, `asunto`, `descripcion` en administrativos; `monto`, `tercero_id`, `fecha_vencimiento`, `descripcion` en valor) o la clave de un campo adicional del tipo; en `valores`, `terceroId` se resuelve por la identificación del tercero activo; `camposNoEncontrados` nombra los campos base en camelCase y los adicionales como `datosExtra.<clave>`; `observaciones` lleva `{ campo, valorOriginal, mensaje }`; un tipo inactivo → `422 BR-23`; sin `advertencias` ni `429` hasta #19 |
| 0.12 | 2026-12-13 | Registro, detalle y edición de documentos administrativos (issue #19): `advertencias` de `/extraer` junto a `datos` y por el hash del PDF; `esquema-formulario`; `GET /tipos-documento` también para `REGISTRO · CREAR`; `ETag` sin `If-Match` todavía; sin consulta ni valor hasta #23 y #20 |
| 0.13 | 2026-12-13 | Registro, detalle y edición de documentos de valor (issue #20): subtipo, monto en B/., proveedor/acreedor (existente o creado en línea con `ADMINISTRACION · CREAR · VALOR`), fecha de vencimiento opcional, aviso de duplicado por tipo, tercero y monto, y etapa inicial por umbral de monto (BR-38) |
| 0.14 | 2026-12-13 | Configuración de flujos (issue #21): validaciones con ruta del campo, `etapaOrden` en los umbrales, registro sin flujo vigente responde `409`, advertencias de BR-43 también al desactivar una oficina, y `GET /roles` abierto a `ADMINISTRACION · CONFIGURAR` para elegir el rol de cada etapa |
| 0.15 | 2026-12-13 | Motor de tramitación y bandejas (issue #22): seis acciones de §5.6, `destinos-devolucion` y `reasignables` para los formularios, avisos `ASIGNADO`, `DEVUELTO`, `FINALIZADO` y `RECHAZADO`, liberación de los documentos de un usuario que se desactiva, y vista de oficina solo para el jefe |
| 0.16 | 2026-12-13 | Seguimiento, job de plazos y notificaciones (issue #23): `GET …/:id/seguimiento`, los cuatro endpoints de §5.15 y el recálculo por feriados y parámetros. `/movimientos` y `/linea-tiempo` siguen en #24 |
| 0.17 | 2026-12-13 | Consulta de documentos (issue #24): `GET /documentos/{cat}` con filtros y paginación en memoria sobre las primeras 1000 filas visibles, `…/exportar` (CSV con BOM, sin fórmulas ejecutables, evento `documento.exportar`), `…/:id/movimientos` y `…/:id/linea-tiempo` (movimientos y ediciones; los vínculos con expedientes llegan con #30) |
| 0.18 | 2026-12-13 | Verificación de integridad y sellos diarios (issue #25): `POST /auditoria/bitacora/verificaciones`, `GET /auditoria/sellos`, `…/:id` y `…/:id/descarga`; el sello se genera a las 23:59 de Panamá, avisa con `SELLO_BITACORA` (con `selloId`) y no deja evento propio. La consulta y la exportación siguen en #26 |
| 0.19 | 2026-12-13 | Consulta y exportación de la bitácora (issue #26): `GET /auditoria/bitacora` con filtros y cursor `despuesDeId` (respuesta con `siguiente`), `GET …/:id` y `GET …/exportar` en streaming, que registra `bitacora.exportar` con los filtros y llega hasta el evento anterior al suyo |
| 0.20 | 2026-12-13 | Anulación (issue #27): `POST …/acciones/anular` ya está implementada; quien tenga `TRAMITACION · ANULAR` con el alcance del documento la ejecuta en cualquier etapa, con motivo `ANULACION` y comentario; avisa al registrador (`ANULADO`). Un documento `FINALIZADO` responde `409` con «Un documento finalizado no se puede anular»; `accionesDisponibles` incluye `ANULAR` en `EN_TRAMITE` y `DEVUELTO` |
| 0.21 | 2026-12-13 | Indicadores SIG (issue #28): las diez rutas de §5.16 están implementadas, más `GET /sig/indicadores/resumen` (tablero) y `GET /sig/oficinas`; `sig.exportar` deja el evento con el indicador y los filtros |
| 0.22 | 2026-12-13 | Expedientes (issue #30): todas las rutas de `/expedientes` están implementadas; el detalle de un documento trae `expedientes` (con los demás documentos visibles de cada uno y `documentosOcultos`) y su línea de tiempo incluye los vínculos (`clase: EXPEDIENTE`). Para asociar hace falta poder ver el documento con `SEGUIMIENTO · VER`; el expediente inactivo no admite documentos (`409`); un `PATCH` de vínculo sin cambios responde `409` |
| 0.23 | 2026-12-14 | Series adicionales en `datos` de los indicadores del SIG para sus gráficos (sin cambios en rutas ni permisos) |
| 0.24 | 2026-12-14 | Concurrencia ([13](13-plan-de-mejora.md) fase 1): todo `PATCH` y `PUT` exige `If-Match` (`428 PRECONDICION_REQUERIDA` sin él, `412 EDICION_CONCURRENTE` si la versión cambió), comprobado con la fila bloqueada; los listados de recursos editables traen `actualizadoEn` y los detalles de tipos, reglas, feriados, parámetros y expedientes devuelven `ETag`; las colecciones (roles, permisos, orden de campos, vínculos) usan la versión del recurso que las contiene |
| 0.25 | 2026-12-14 | Documentación al día ([13](13-plan-de-mejora.md) fase 2): las notas «Hoy (#…)» pasan a «Detalles de la implementación», sin las referencias a issues ya cerrados; `/sesion` trae `configuracion`; `accionesDisponibles` incluye las acciones de trámite; quedan marcadas como **pendientes** las diferencias que siguen: filtros `claseValor` y `fechaVencimiento*` y `orden` de la consulta, límite de `/extraer` y `documentoId` de `esquema-formulario` |
| 0.26 | 2026-12-14 | `GET /auditoria/procesos` (estado del job de plazos y del sello) y log JSON de los procesos automáticos ([13](13-plan-de-mejora.md) fase 4) |
| 0.27 | 2026-12-14 | §2.2: `q` y los filtros de texto de documentos no distinguen tildes ni mayúsculas y usan índices trigrama ([13](13-plan-de-mejora.md) fase 5) |
| 0.28 | 2026-12-14 | Se implementan los pendientes del contrato: `claseValor`, `fechaVencimientoDesde`/`Hasta` y `orden` en la consulta (§5.2, §5.3), el límite de `/extraer` (§5.5) y `documentoId` en `esquema-formulario` (§6.7). Las notas «Pendiente» pasan a «Detalles de la implementación» |
| 0.29 | 2026-12-14 | §2: `429` también por el cambio de contraseña y por el límite general de `/api/v1` |
