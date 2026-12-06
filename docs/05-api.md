---
title: "SGD — Contrato de la API REST"
version: "0.1"
date: 2026-12-06
---

# Contrato de la API REST

Este documento define el contrato HTTP de la API Hono del SGD (`/api/v1`). Es la capa de **presentación** de [02-arquitectura.md](02-arquitectura.md): valida la entrada con Zod, comprueba la sesión y el permiso, llama al caso de uso y traduce los errores. Las entidades y enumeraciones son las de [04-modelo-de-datos.md](04-modelo-de-datos.md) y las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md).

Los esquemas Zod de cada request y response viven en `packages/shared` y los usan tanto la API como la SPA (cliente tipado `hc` de Hono, ver [ADR-001](decisiones/ADR-001-stack.md)).

## 1. Convenciones

### 1.1 Generales

| Tema | Convención |
| --- | --- |
| Prefijo y versión | Todas las rutas de negocio cuelgan de `/api/v1`. Un cambio incompatible crea `/api/v2`; mientras tanto solo se agregan campos opcionales o rutas nuevas. |
| Formato | `application/json; charset=utf-8` en request y response, salvo la carga de PDF (`multipart/form-data`), la descarga de PDF (`application/pdf`) y la exportación de la bitácora (`text/csv`). |
| Nombres en el JSON | **camelCase** en el JSON y **snake_case** en la BD. El mapeo lo hace la capa de infraestructura (Drizzle). Ejemplos: `tipo_documento_id` → `tipoDocumentoId`, `datos_extra` → `datosExtra`, `etapa_vence_en` → `etapaVenceEn`, `moneda_codigo` → `monedaCodigo`. **Excepción:** las claves dentro de `datosExtra` son las `clave` de `campo_definicion` y se envían tal cual, en `snake_case` (BR-20). |
| Rutas | En español, en minúsculas y con guiones (`/tipos-documento`, `/linea-tiempo`). Los recursos van en plural. |
| Enumeraciones | Se envían con el mismo valor que en la BD: `ADMINISTRATIVO`, `EN_TRAMITE`, `POR_VENCER`, `APROBAR`, `lista_multiple`, etc. |
| Identificadores | `uuid` (UUID v7) salvo `moneda.codigo` (`char(3)`), `feriado.fecha` (`date`) y `bitacora.id` (entero). |
| Fechas | Instantes en ISO 8601 UTC (`2026-12-06T14:30:00Z`); fechas sin hora como `AAAA-MM-DD`. |
| Montos | Como **cadena decimal** (`"15000.50"`) para no perder precisión (`numeric(18,2)`, BR-16). Los tipos de cambio también son cadenas (`numeric(18,6)`). |
| Envoltura | Un recurso se responde como `{ "datos": {…} }` y puede incluir `"advertencias": […]` (p. ej. BR-07). Una lista se responde como `{ "datos": […], "paginacion": {…} }` (§3). |
| Creación | `201 Created` con el recurso en `datos` y la cabecera `Location`. |
| Acciones | Las operaciones que no son CRUD (aprobar, devolver, verificar…) son `POST` sobre un sub-recurso verbal: `/…/acciones/aprobar`, `/…/verificaciones`. |
| Activar / desactivar | En los catálogos se hace con `PATCH { "activo": false }`. La bitácora registra la acción como `<entidad>.desactivar` o `<entidad>.activar` (BR-63, BR-70). |
| Borrado | No hay `DELETE` de documentos, movimientos, adjuntos ni eventos de bitácora (BR-50, BR-71). Las pocas rutas `DELETE` que existen se indican expresamente. |
| Concurrencia | `GET` de un recurso editable devuelve `ETag` (derivado de `actualizadoEn`). Los `PATCH` exigen `If-Match`; si el recurso cambió, la API responde `412` (§2). |
| Trazabilidad | Cada respuesta incluye `X-Request-Id`. El mismo valor aparece como `traceId` en los errores y se guarda en el contexto de auditoría. |

### 1.2 Autenticación (Better Auth)

- Las rutas **`/api/auth/*`** las monta y gestiona **Better Auth** (no forman parte de `/api/v1` ni de este contrato). Las que usa la SPA son:

  | Método | Ruta | Uso |
  | --- | --- | --- |
  | POST | `/api/auth/sign-in/email` | Inicio de sesión con correo y contraseña |
  | POST | `/api/auth/sign-out` | Cierre de sesión |
  | GET | `/api/auth/get-session` | Sesión actual (lo usa el middleware y la SPA al arrancar) |

- La sesión viaja en una **cookie** emitida por Better Auth con `HttpOnly`, `Secure` (en producción) y `SameSite=Lax`. La API no acepta tokens en cabeceras `Authorization`.
- El middleware de `/api/v1` resuelve la sesión, carga el `usuario` de negocio (área, roles, `activo`) y responde `401 NO_AUTENTICADO` si no hay sesión válida o el usuario está inactivo.
- El perfil y los permisos efectivos del usuario se obtienen con `GET /api/v1/sesion` (§5.1).

### 1.3 Protección CSRF

- Toda petición con método distinto de `GET`, `HEAD` u `OPTIONS` a `/api/v1` y `/api/auth` debe traer una cabecera `Origin` (o, en su defecto, `Referer`) que coincida con la lista de orígenes de confianza (`TRUSTED_ORIGINS`). Se usa el middleware `csrf()` de Hono en `/api/v1` y la opción `trustedOrigins` de Better Auth en `/api/auth`.
- La cookie `SameSite=Lax` impide que otro sitio envíe la cookie en peticiones `POST` cruzadas.
- Las rutas `GET` **no modifican datos de negocio**. La única excepción es que la exportación CSV deja su propio evento en la bitácora (BR-74).
- Si la verificación falla, la respuesta es `403 CSRF_INVALIDO`.

### 1.4 Autorización (RBAC)

Cada ruta declara el permiso que exige como **módulo · acción · alcance** (BR-60), con los valores de los enums `modulo` y `accion_permiso`:

- **Alcance `<tipo>`**: se compara con el tipo del documento (y por tanto con su categoría). Lo satisface un permiso con ese `tipo_documento_id`, con su `categoria` o con alcance *todos*.
- **Alcance `<categoría>`**: lo fija la ruta (`ADMINISTRATIVO` en `/documentos/administrativos`, `VALOR` en `/documentos/valor`). En los listados, los resultados se **filtran** a los tipos que el usuario puede ver.
- **Alcance `todos`**: el permiso debe tener `categoria` y `tipo_documento_id` nulos.
- Lo que no está otorgado está denegado (BR-61) → `403 SIN_PERMISO`.
- Además del permiso, las acciones de trámite verifican el **rol responsable y el área** de la etapa (BR-36).
- Un documento **confidencial** que el usuario no puede ver (BR-62) se responde como `404 NO_ENCONTRADO`, para no revelar su existencia.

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
| `detalles` | — | Errores por campo. `campo` usa la ruta del JSON en camelCase (`monto`, `datosExtra.clave`, `etapas[2].plazoDiasHabiles`); `codigo` es el código de Zod o del dominio (`requerido`, `formato`, `minimo`, `maximo`, `no_permitido`, `inactivo`, `duplicado`) |
| `traceId` | ✔ | Igual a `X-Request-Id` |

### 2.1 Códigos HTTP

| HTTP | `codigo` | Cuándo | Reglas típicas |
| --- | --- | --- | --- |
| 400 | `SOLICITUD_INVALIDA` | JSON mal formado, `multipart` sin la parte `datos`, parámetros de consulta inválidos | — |
| 401 | `NO_AUTENTICADO` | Sin sesión, sesión vencida o usuario inactivo | — |
| 403 | `SIN_PERMISO` | Falta el permiso módulo · acción · alcance, o el usuario no es responsable de la etapa | BR-36, BR-51, BR-60, BR-61 |
| 403 | `CSRF_INVALIDO` | `Origin` / `Referer` ausente o no confiable | — |
| 404 | `NO_ENCONTRADO` | El recurso no existe, no pertenece a la categoría de la ruta o es confidencial y no visible | BR-10, BR-62 |
| 409 | `TRANSICION_INVALIDA` | La acción no es válida para el estado actual del documento (p. ej. aprobar un `REGISTRADO`, editar un `EN_TRAMITE`) | BR-32 a BR-35, BR-40, BR-52 |
| 409 | `RECURSO_DUPLICADO` | Violación de unicidad: código de tipo, clave de campo, identificación de tercero, tipo de cambio de la misma fecha… | BR-17, BR-20 |
| 409 | `CAMPO_CON_DATOS` | Se intenta eliminar un campo adicional que ya tiene valores | BR-21 |
| 412 | `EDICION_CONCURRENTE` | `If-Match` no coincide con el `ETag` actual | — |
| 413 | `ARCHIVO_DEMASIADO_GRANDE` | El PDF supera el tamaño máximo configurado | BR-06 |
| 415 | `TIPO_ARCHIVO_NO_SOPORTADO` | El archivo no es `application/pdf` (se verifica la firma `%PDF`, no solo la extensión) | BR-06 |
| 422 | `VALIDACION` | El cuerpo no cumple el esquema Zod (campos base o adicionales); siempre trae `detalles` | BR-13 a BR-20, BR-22 |
| 422 | `REGLA_NEGOCIO` | Los datos son válidos pero violan una regla de dominio; siempre trae `regla` | BR-12, BR-15, BR-33, BR-35, BR-37, BR-38… |
| 429 | `DEMASIADAS_SOLICITUDES` | Límite de intentos (inicio de sesión, exportaciones) | — |
| 500 | `ERROR_INTERNO` | Error no controlado; el detalle técnico solo va al log | — |
| 503 | `SERVICIO_NO_DISPONIBLE` | BD o volumen de PDF no disponibles | — |

**Criterio 409 frente a 422:** `409` indica un conflicto con el **estado actual** del recurso (otro usuario pudo cambiarlo; refrescar puede resolverlo). `422` indica que la petición **por sí misma** incumple una regla.

## 3. Paginación, ordenamiento y filtros

Todas las rutas que devuelven listas están paginadas.

| Parámetro | Ejemplo | Descripción |
| --- | --- | --- |
| `pagina` | `pagina=2` | Página, desde 1. Por defecto `1` |
| `tamano` | `tamano=50` | Elementos por página. Por defecto `20`, máximo `100` |
| `orden` | `orden=-creadoEn,numero` | Campos separados por coma; el prefijo `-` indica descendente. Solo se aceptan los campos declarados por cada ruta; otro valor da `400` |
| `q` | `q=licitación limpieza` | Búsqueda de texto libre (índice `to_tsvector('spanish', …)` en documentos) |
| Filtros | `estado=EN_TRAMITE,DEVUELTO` | Igualdad; varios valores separados por coma equivalen a «o» |
| Rangos | `creadoDesde=2026-11-01&creadoHasta=2026-11-30` | Sufijos `Desde` / `Hasta` (inclusive) en fechas, `Min` / `Max` en números (`montoMin`) |
| `activo` | `activo=true` | En catálogos. Por defecto se devuelven solo los activos |

```json
{
  "datos": [ … ],
  "paginacion": { "pagina": 2, "tamano": 50, "total": 734, "totalPaginas": 15 }
}
```

La bitácora admite además paginación por cursor (`despuesDeId`) porque su `id` es estrictamente creciente (§5.13).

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
  "estado": "EN_TRAMITE",
  "flujo": { "id": "0193…f001", "version": 3 },
  "etapaActual": {
    "id": "0193…e002", "orden": 2, "nombre": "Revisión legal",
    "area": { "id": "0193…ar05", "codigo": "LEG", "nombre": "Legal" },
    "rol": { "id": "0193…r002", "codigo": "REVISOR", "nombre": "Revisor" }
  },
  "etapaIngresoEn": "2026-12-06T13:10:00Z",
  "etapaVenceEn": "2026-12-09T13:10:00Z",
  "semaforo": "EN_TIEMPO",
  "motivoAnulacion": null,
  "adjuntoVigente": { "version": 1, "nombreOriginal": "memo-88.pdf", "tamanoBytes": 482113, "sha256": "9f2c…e1" },
  "creadoEn": "2026-12-06T12:58:41Z",
  "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
  "actualizadoEn": "2026-12-06T13:10:00Z",
  "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
}
```

### 4.2 Documento de valor

Igual que el anterior, sin `remitente`, `destinatario` ni `asunto` (BR-14), y con:

```json
{
  "categoria": "VALOR",
  "subtipo": { "id": "0193…s003", "codigo": "SERV", "nombre": "Servicios" },
  "monto": "48500.00",
  "monedaCodigo": "USD",
  "montoMonedaBase": "48500.00",
  "tercero": { "id": "0193…t044", "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." }
}
```

`montoMonedaBase` es un valor calculado (no existe como columna) con el tipo de cambio a la fecha del documento (BR-81). Es el que se compara con los umbrales (BR-38).

## 5. Endpoints

Notación de la columna **Permiso**: `MÓDULO · ACCIÓN · alcance`. «Sesión» significa que basta con estar autenticado.

### 5.1 Sesión

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/sesion` | Sesión | BR-60, BR-61 | Usuario actual: `id`, `nombreCompleto`, `cargo`, `area`, `roles[]` y `permisos[]` efectivos (módulo, acción, categoría, tipoDocumentoId). La SPA lo usa para armar los menús *Administrativos* y *De valor* (BR-10) |

### 5.2 Documentos administrativos — `/documentos/administrativos`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/administrativos` | `SEGUIMIENTO · VER · ADMINISTRATIVO` (filtra por tipo) | BR-10, BR-62 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `estado`, `semaforo`, `areaId` (área de la etapa actual), `remitente`, `destinatario`, `asunto`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `actualizadoEn`, `etapaVenceEn` |
| POST | `/documentos/administrativos/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Comprobación previa (opcional) de posibles duplicados con los datos del formulario. No guarda nada |
| POST | `/documentos/administrativos` | `REGISTRO · CREAR · <tipo>` | BR-01 a BR-07, BR-10 a BR-13, BR-18 a BR-23, BR-32, BR-70 | Registro (§6.1). `multipart/form-data` si trae PDF, `application/json` si es manual |
| GET | `/documentos/administrativos/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Detalle (§4.1). Devuelve `ETag` |
| PATCH | `/documentos/administrativos/:id` | `REGISTRO · EDITAR · <tipo>` | BR-12, BR-13, BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4) |

### 5.3 Documentos de valor — `/documentos/valor`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/valor` | `SEGUIMIENTO · VER · VALOR` (filtra por tipo) | BR-10, BR-62 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `subtipoDocumentoId`, `terceroId`, `monedaCodigo`, `montoMin`, `montoMax`, `estado`, `semaforo`, `areaId`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `monto`, `etapaVenceEn` |
| POST | `/documentos/valor/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Igual que en administrativos, comparando tercero, monto y fecha |
| POST | `/documentos/valor` | `REGISTRO · CREAR · <tipo>`; si crea el tercero en línea, además `ADMINISTRACION · CREAR · todos` | BR-01 a BR-07, BR-10 a BR-12, BR-14 a BR-23, BR-32, BR-70 | Registro (§6.2) |
| GET | `/documentos/valor/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Detalle (§4.2). Devuelve `ETag` |
| PATCH | `/documentos/valor/:id` | `REGISTRO · EDITAR · <tipo>` | BR-12, BR-14 a BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4) |

### 5.4 Edición de un documento (BR-52)

`PATCH /documentos/{administrativos|valor}/:id` con `If-Match` y solo los campos que cambian.

- Solo en los estados `REGISTRADO` o `DEVUELTO`; en otro estado → `409 TRANSICION_INVALIDA` con `regla: "BR-52"`.
- Solo la edita quien tiene el documento a su cargo: en `REGISTRADO`, el usuario que lo registró; en `DEVUELTO`, un usuario con el rol y el área de la etapa de destino (BR-36). Otro usuario → `403 SIN_PERMISO` con `regla: "BR-52"`.
- `numero`, `categoria`, `estado` y las columnas de auditoría no se aceptan en el cuerpo (BR-03, BR-04, BR-12) → `422 VALIDACION` con `codigo: "no_permitido"`.
- `tipoDocumentoId` solo se puede cambiar en `REGISTRADO` y por otro tipo de la **misma categoría** (BR-12). En valor, el `subtipoDocumentoId` debe pertenecer al tipo y estar activo (BR-15).
- `datosExtra` se valida contra los campos **activos y vigentes al momento de la edición** (BR-22). Los valores de campos desactivados se conservan y no se pueden modificar (BR-21).
- La bitácora guarda `antes` y `despues` (BR-52, BR-70).

```http
PATCH /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001
If-Match: "W/\"1733490041000\""
Content-Type: application/json

{ "asunto": "Revisión del contrato de mantenimiento 2027 (versión corregida)" }
```

Respuesta `200` con el documento actualizado y un nuevo `ETag`.

### 5.5 Adjuntos y versiones

`{cat}` es `administrativos` o `valor`.

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/{cat}/:id/adjuntos` | `SEGUIMIENTO · VER · <tipo>` | BR-06, BR-62 | Lista de versiones: `version`, `nombreOriginal`, `tamanoBytes`, `sha256`, `mime`, `creadoEn`, `creadoPor` |
| POST | `/documentos/{cat}/:id/adjuntos` | `REGISTRO · EDITAR · <tipo>` | BR-06, BR-50, BR-70 | `multipart/form-data` con la parte `archivo`. Agrega la versión `n+1`; nunca reemplaza. Se acepta en `REGISTRADO` y `DEVUELTO` (quien tiene el documento a su cargo, BR-52) y en `EN_TRAMITE` (responsable de la etapa actual, para cumplir `requiereAdjunto`, BR-33) |
| GET | `/documentos/{cat}/:id/adjuntos/:version` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Metadatos de una versión |
| GET | `/documentos/{cat}/:id/adjuntos/:version/archivo` | `SEGUIMIENTO · VER · <tipo>` | BR-06, BR-62 | Descarga (`application/pdf`, `Content-Disposition: inline`). Incluye la cabecera `X-Content-SHA256` |

No existe `DELETE` de adjuntos (BR-50).

### 5.6 Acciones de trámite

Todas son `POST /documentos/{cat}/:id/acciones/<accion>` con cuerpo JSON. Cada una se ejecuta en **una transacción** que actualiza el documento, inserta el `movimiento` (BR-39) y el evento de bitácora (BR-70, BR-72). Responden `200` con el documento actualizado (§4) y el `movimiento` creado:

```json
{ "datos": { "documento": { … }, "movimiento": { … } } }
```

| Acción (`accion_tramite`) | Ruta | Permiso | Estado origen → destino | Cuerpo | Reglas |
| --- | --- | --- | --- | --- | --- |
| `ENVIAR` | `/acciones/enviar` | `TRAMITACION · EDITAR · <tipo>` y ser quien registró el documento | `REGISTRADO` → `EN_TRAMITE` (etapa 1) | `{ "comentario"?: string }` | BR-30, BR-31 (fija la versión vigente del flujo), BR-32, BR-38 (agrega la etapa del umbral en valor), BR-45, BR-47, BR-81 |
| `APROBAR` | `/acciones/aprobar` | `TRAMITACION · APROBAR · <tipo>` | `EN_TRAMITE` → `EN_TRAMITE` (etapa siguiente) o `FINALIZADO` | `{ "comentario"?: string }` | BR-33, BR-36, BR-37, BR-38, BR-39, BR-45, BR-47 (§6.3) |
| `RECHAZAR` | `/acciones/rechazar` | `TRAMITACION · RECHAZAR · <tipo>` | `EN_TRAMITE` → `RECHAZADO` | `{ "motivo": string }` | BR-34, BR-36, BR-39, BR-40 |
| `DEVOLVER` | `/acciones/devolver` | `TRAMITACION · DEVOLVER · <tipo>` | `EN_TRAMITE` → `DEVUELTO` (etapa anterior elegida) | `{ "etapaDestinoId": uuid, "observacion": string }` | BR-35, BR-36, BR-39, BR-47, BR-48 (§6.4) |
| `REENVIAR` | `/acciones/reenviar` | `TRAMITACION · EDITAR · <tipo>` | `DEVUELTO` → `EN_TRAMITE` (misma etapa de destino) | `{ "comentario"?: string }` | BR-33 (validaciones de la etapa), BR-35, BR-36, BR-39 |
| `ARCHIVAR` | `/acciones/archivar` | `TRAMITACION · EDITAR · <tipo>` | `FINALIZADO` → `ARCHIVADO` | `{ "comentario"?: string }` | BR-39, BR-40 |
| `ANULAR` | `/acciones/anular` | `TRAMITACION · ANULAR · <tipo>`; en valor, además, rol `APROBADOR` o `ADMIN` | Cualquier estado no terminal → `ANULADO` | `{ "motivo": string }` | BR-03, BR-39, BR-40, BR-50, BR-51 |

Reglas comunes:

- Un estado origen distinto del indicado → `409 TRANSICION_INVALIDA`. `ARCHIVADO`, `RECHAZADO` y `ANULADO` son terminales (BR-40).
- `motivo` y `observacion` son obligatorios y no pueden ser solo espacios (BR-34, BR-35, BR-51). Se guardan en `movimiento.comentario`; en `ANULAR` también en `documento.motivoAnulacion`.
- Si la etapa exige comentario (`requiereComentario`), `comentario` pasa a ser obligatorio en `APROBAR` y `REENVIAR` (BR-30, BR-33).
- Toda acción sobre una etapa exige el rol responsable y el área de esa etapa (BR-36) → si no, `403 SIN_PERMISO` con `regla: "BR-36"`.

### 5.7 Bandejas por categoría

Las bandejas muestran los documentos que esperan una acción del usuario: estado `EN_TRAMITE` o `DEVUELTO`, cuya etapa actual tiene un rol del usuario y su área (BR-36).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/bandejas/administrativos` | `TRAMITACION · VER · ADMINISTRATIVO` (filtra por tipo) | BR-10, BR-36, BR-46, BR-62 | Bandeja administrativa. Filtros: `estado` (`EN_TRAMITE`, `DEVUELTO`), `semaforo`, `tipoDocumentoId`, `q`. Orden por defecto: `etapaVenceEn` |
| GET | `/bandejas/valor` | `TRAMITACION · VER · VALOR` (filtra por tipo) | BR-10, BR-36, BR-46, BR-62 | Bandeja de valor. Filtros adicionales: `subtipoDocumentoId`, `terceroId`, `montoMin`, `montoMax` |
| GET | `/bandejas/administrativos/registrados` | `REGISTRO · VER · ADMINISTRATIVO` | BR-32 | Documentos en `REGISTRADO` creados por el usuario, pendientes de enviar |
| GET | `/bandejas/valor/registrados` | `REGISTRO · VER · VALOR` | BR-32 | Ídem para valor |
| GET | `/bandejas/resumen` | Sesión | BR-46 | Conteos por categoría y semáforo para los indicadores del menú (solo de las categorías que el usuario puede ver) |

Cada elemento de la bandeja trae: `id`, `numero`, `categoria`, `tipo`, `asunto` (adm.) o `tercero` y `monto` (valor), `estado`, `etapaActual`, `etapaIngresoEn`, `etapaVenceEn`, `semaforo`.

### 5.8 Seguimiento y línea de tiempo

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/{cat}/:id/seguimiento` | `SEGUIMIENTO · VER · <tipo>` | BR-30, BR-38, BR-45, BR-46, BR-62 | Estado, etapa, área, rol y usuarios responsables, `etapaIngresoEn`, `etapaVenceEn`, `semaforo`, tiempo en la etapa (días hábiles y porcentaje del plazo) y el **recorrido** de la versión del flujo (etapas en orden, cada una marcada como completada, actual o pendiente, incluida la etapa adicional por umbral si aplica) |
| GET | `/documentos/{cat}/:id/movimientos` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-62 | Movimientos del documento en orden cronológico (paginado) |
| GET | `/documentos/{cat}/:id/linea-tiempo` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-52, BR-62, BR-70 | Línea de tiempo combinada: movimientos de trámite, ediciones (con campos cambiados), versiones de adjuntos y vínculos a expedientes. Cada elemento: `ocurridoEn`, `clase` (`MOVIMIENTO`, `EDICION`, `ADJUNTO`, `EXPEDIENTE`), `accion`, `usuario`, `etapa`, `comentario`, `cambios` |

```json
{
  "datos": [
    { "ocurridoEn": "2026-12-06T12:58:41Z", "clase": "MOVIMIENTO", "accion": "REGISTRAR", "usuario": { "nombreCompleto": "Ana Pérez" }, "etapa": null, "comentario": null },
    { "ocurridoEn": "2026-12-06T13:02:10Z", "clase": "EDICION", "accion": "documento.editar", "usuario": { "nombreCompleto": "Ana Pérez" }, "cambios": [ { "campo": "asunto", "antes": "Revision contrato", "despues": "Revisión del contrato de mantenimiento 2027" } ] },
    { "ocurridoEn": "2026-12-06T13:05:00Z", "clase": "MOVIMIENTO", "accion": "ENVIAR", "usuario": { "nombreCompleto": "Ana Pérez" }, "etapa": { "orden": 1, "nombre": "Revisión de área" } }
  ],
  "paginacion": { "pagina": 1, "tamano": 50, "total": 3, "totalPaginas": 1 }
}
```

### 5.9 Expedientes

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/expedientes` | `EXPEDIENTES · VER · todos` | — | Lista. Filtros: `codigo`, `q` (título y descripción), `numeroDocumento`, `creadoDesde`, `creadoHasta` |
| POST | `/expedientes` | `EXPEDIENTES · CREAR · todos` | BR-70 | Crea: `{ codigo, titulo, descripcion? }` |
| GET | `/expedientes/:id` | `EXPEDIENTES · VER · todos` | BR-62 | Detalle con `documentos[]` (`documento` resumido + `relacion`). Los documentos que el usuario no puede ver (por tipo o por confidencialidad) se omiten y se informa `documentosOcultos: n` |
| PATCH | `/expedientes/:id` | `EXPEDIENTES · EDITAR · todos` | BR-70 | Edita `titulo` y `descripcion` (`codigo` no se modifica) |
| POST | `/expedientes/:id/documentos` | `EXPEDIENTES · EDITAR · todos` y `SEGUIMIENTO · VER · <tipo>` del documento | BR-62, BR-70 | Vincula: `{ documentoId, relacion }` con `relacion` ∈ `PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA` |
| PATCH | `/expedientes/:id/documentos/:documentoId` | `EXPEDIENTES · EDITAR · todos` | BR-70 | Cambia la `relacion` |
| GET | `/expedientes/:id/linea-tiempo` | `EXPEDIENTES · VER · todos` | BR-39, BR-62 | Línea de tiempo combinada de todos los documentos visibles del expediente |

### 5.10 Tipos, subtipos y campos adicionales

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/tipos-documento` | `TIPOS_CAMPOS · VER · todos` | BR-10, BR-11 | Lista. Filtros: `categoria`, `activo`, `q` |
| POST | `/tipos-documento` | `TIPOS_CAMPOS · CREAR · <categoría>` | BR-10, BR-11, BR-63, BR-70 | Crea: `{ categoria, codigo, nombre, descripcion?, confidencialPorDefecto }` |
| GET | `/tipos-documento/:id` | `TIPOS_CAMPOS · VER · <tipo>` | — | Detalle |
| PATCH | `/tipos-documento/:id` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-10, BR-23, BR-63 | Edita `nombre`, `descripcion`, `confidencialPorDefecto`, `activo`. `categoria` es inmutable (`422`) |
| GET | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-15 | Subtipos del tipo |
| POST | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-15, BR-63 | `{ codigo, nombre }`. Si el tipo no es `VALOR` → `422 REGLA_NEGOCIO` (`BR-15`) |
| PATCH | `/tipos-documento/:id/subtipos/:subtipoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-23, BR-63 | `nombre`, `activo` |
| GET | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-18 | Campos adicionales ordenados por `orden` (con `activo=todos` incluye los inactivos) |
| POST | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-18 a BR-20, BR-63 | Crea un campo (§6.5) |
| PATCH | `/tipos-documento/:id/campos/:campoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-20 a BR-22, BR-63 | Edita `etiqueta`, `obligatorio`, `orden`, `opciones`, `validacion`, `ayuda`, `activo`. `clave` no se acepta (BR-20) |
| PUT | `/tipos-documento/:id/campos/orden` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-63 | Reordena: `{ "orden": [campoId, …] }` |
| DELETE | `/tipos-documento/:id/campos/:campoId` | `TIPOS_CAMPOS · CONFIGURAR · <tipo>` | BR-21, BR-63 | Solo si **ningún documento** tiene valor para esa clave; si no → `409 CAMPO_CON_DATOS` (sugerir `PATCH { activo: false }`) |
| GET | `/tipos-documento/:id/esquema-formulario` | `REGISTRO · CREAR · <tipo>` o `REGISTRO · EDITAR · <tipo>` | BR-13 a BR-15, BR-18, BR-19, BR-21, BR-22 | Esquema del **formulario dinámico** del tipo (§6.6) |

### 5.11 Flujos, etapas y umbrales

Un flujo se configura como una **versión completa** (etapas y umbrales juntos). Modificarlo es publicar una versión nueva (BR-31); por eso no hay `PATCH` de etapas ni de umbrales.

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/tipos-documento/:id/flujos` | `ADMINISTRACION · VER · <tipo>` | BR-30, BR-31 | Versiones del flujo del tipo (`version`, `vigente`, `creadoEn`, `creadoPor`) |
| GET | `/tipos-documento/:id/flujos/vigente` | `ADMINISTRACION · VER · <tipo>` | BR-30 | Versión vigente con etapas y umbrales |
| POST | `/tipos-documento/:id/flujos` | `ADMINISTRACION · CONFIGURAR · <tipo>` | BR-30, BR-31, BR-38, BR-63, BR-70 | Publica una versión nueva, la marca `vigente` y quita la marca a la anterior. Los documentos en trámite siguen con su versión |
| GET | `/flujos/:flujoId` | `ADMINISTRACION · VER · <tipo>` | BR-31 | Una versión concreta |
| GET | `/flujos/:flujoId/etapas` | `ADMINISTRACION · VER · <tipo>` | BR-30 | Etapas en orden |
| GET | `/flujos/:flujoId/umbrales` | `ADMINISTRACION · VER · <tipo>` | BR-38 | Umbrales de monto con su etapa adicional |

Cuerpo de `POST /tipos-documento/:id/flujos`:

```json
{
  "etapas": [
    { "orden": 1, "nombre": "Revisión de compras", "areaId": "0193…ar02", "rolId": "0193…r002", "plazoDiasHabiles": 2,
      "requiereAdjunto": true, "requiereComentario": false, "camposRequeridos": ["monto", "tercero_id", "plazo_entrega"], "esAdicional": false },
    { "orden": 2, "nombre": "Aprobación de jefatura", "areaId": "0193…ar02", "rolId": "0193…r003", "plazoDiasHabiles": 2,
      "requiereAdjunto": false, "requiereComentario": false, "camposRequeridos": [], "esAdicional": false },
    { "orden": 3, "nombre": "Autorización de Dirección Financiera", "areaId": "0193…ar09", "rolId": "0193…r003", "plazoDiasHabiles": 3,
      "requiereAdjunto": false, "requiereComentario": true, "camposRequeridos": [], "esAdicional": true }
  ],
  "umbrales": [ { "montoDesde": "25000.00", "etapaOrden": 3 } ]
}
```

Validaciones (`422`): al menos una etapa; `orden` consecutivo desde 1; área, rol y claves de `camposRequeridos` existentes y activos; `plazoDiasHabiles` > 0; `umbrales` solo en tipos `VALOR` y apuntando a una etapa con `esAdicional: true` (BR-38). `montoDesde` está en la moneda base (BR-81).

### 5.12 Catálogos de administración

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/terceros` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | BR-17 | Búsqueda para el selector de proveedor/acreedor. Filtros: `identificacion`, `q` (razón social), `activo` |
| POST | `/terceros` | `ADMINISTRACION · CREAR · todos` | BR-17, BR-70 | `{ tipoIdentificacion, identificacion, razonSocial, correo?, telefono? }`. Identificación repetida → `409 RECURSO_DUPLICADO` |
| GET | `/terceros/:id` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | — | Detalle |
| PATCH | `/terceros/:id` | `ADMINISTRACION · EDITAR · todos` | BR-17, BR-70 | Edita datos y `activo` |
| GET | `/monedas` | Sesión | BR-16 | Monedas (`codigo`, `nombre`, `esBase`, `activo`) |
| POST | `/monedas` | `ADMINISTRACION · CREAR · todos` | BR-16, BR-70 | `{ codigo, nombre }` con `codigo` ISO 4217 |
| PATCH | `/monedas/:codigo` | `ADMINISTRACION · EDITAR · todos` | BR-70, BR-81 | `nombre`, `activo`, `esBase` (al marcar una se desmarca la anterior; solo una base) |
| GET | `/monedas/:codigo/tipos-cambio` | `ADMINISTRACION · VER · todos` | BR-81 | Historial. Filtros: `fechaDesde`, `fechaHasta` |
| POST | `/monedas/:codigo/tipos-cambio` | `ADMINISTRACION · CREAR · todos` | BR-70, BR-81 | `{ fecha, valor }` (respecto a la moneda base). Misma `(moneda, fecha)` → `409` |
| PATCH | `/tipos-cambio/:id` | `ADMINISTRACION · EDITAR · todos` | BR-70, BR-81 | Corrige `valor` |
| GET | `/feriados` | `ADMINISTRACION · VER · todos` | BR-45 | Filtro `anio` |
| POST | `/feriados` | `ADMINISTRACION · CREAR · todos` | BR-45, BR-70 | `{ fecha, descripcion }` |
| PATCH | `/feriados/:fecha` | `ADMINISTRACION · EDITAR · todos` | BR-70 | Edita `descripcion` |
| GET | `/areas` | Sesión | — | Áreas (árbol con `areaPadreId`, `jefeUsuarioId`) |
| POST | `/areas` | `ADMINISTRACION · CREAR · todos` | BR-70 | `{ codigo, nombre, areaPadreId?, jefeUsuarioId? }` |
| GET | `/areas/:id` | `ADMINISTRACION · VER · todos` | — | Detalle con usuarios del área |
| PATCH | `/areas/:id` | `ADMINISTRACION · EDITAR · todos` | BR-47, BR-70 | `nombre`, `areaPadreId`, `jefeUsuarioId` (destinatario de los avisos de *vencido*), `activo` |

### 5.13 Seguridad: usuarios, roles y permisos

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/usuarios` | `SEGURIDAD · VER · todos` | — | Filtros: `areaId`, `rolId`, `activo`, `q` |
| POST | `/usuarios` | `SEGURIDAD · CREAR · todos` | BR-63, BR-70 | Crea el usuario en Better Auth (API de servidor) y su perfil `usuario`: `{ correo, nombreCompleto, cargo, areaId, rolIds[] }` |
| GET | `/usuarios/:id` | `SEGURIDAD · VER · todos` | — | Detalle con roles |
| PATCH | `/usuarios/:id` | `SEGURIDAD · EDITAR · todos` | BR-63, BR-70 | `nombreCompleto`, `cargo`, `areaId`, `activo` (desactivar revoca sus sesiones) |
| PUT | `/usuarios/:id/roles` | `SEGURIDAD · CONFIGURAR · todos` | BR-60, BR-63, BR-70 | Reemplaza los roles: `{ "rolIds": [ … ] }` |
| GET | `/roles` | `SEGURIDAD · VER · todos` | — | Roles (`codigo`, `nombre`, `activo`) |
| POST | `/roles` | `SEGURIDAD · CREAR · todos` | BR-63 | Rol personalizado `{ codigo, nombre }` |
| PATCH | `/roles/:id` | `SEGURIDAD · EDITAR · todos` | BR-63 | `nombre`, `activo` |
| GET | `/roles/:id/permisos` | `SEGURIDAD · VER · todos` | BR-60 | Permisos del rol |
| PUT | `/roles/:id/permisos` | `SEGURIDAD · CONFIGURAR · todos` | BR-60, BR-61, BR-63, BR-70 | Reemplaza la matriz del rol: `{ "permisos": [ { modulo, accion, categoria?, tipoDocumentoId? } ] }`. La bitácora registra `permiso.otorgar` y `permiso.revocar` por cada diferencia. Si vienen `categoria` y `tipoDocumentoId`, deben ser coherentes |
| GET | `/permisos/catalogo` | `SEGURIDAD · VER · todos` | BR-60 | Valores de `modulo` y `accion_permiso` para la pantalla de permisos |

### 5.14 Bitácora (auditoría)

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/auditoria/bitacora` | `AUDITORIA · VER · todos` | BR-71, BR-74 | Consulta. Filtros: `usuarioId`, `entidad`, `entidadId`, `documentoId`, `numeroDocumento`, `accion`, `ocurridoDesde`, `ocurridoHasta`. Orden: `id` (por defecto descendente). Admite `despuesDeId` como cursor |
| GET | `/auditoria/bitacora/:id` | `AUDITORIA · VER · todos` | BR-72 | Evento completo con `antes`, `despues`, `ip`, `userAgent`, `hashAnterior` y `hash` |
| POST | `/auditoria/bitacora/verificaciones` | `AUDITORIA · VER · todos` | BR-06, BR-72, BR-73 | Verificación de integridad (§6.7) |
| GET | `/auditoria/bitacora/exportar` | `AUDITORIA · EXPORTAR · todos` | BR-74 | CSV (`text/csv; charset=utf-8`, con BOM para Excel) con los mismos filtros de la consulta, transmitido en *streaming*. Columnas: `id, ocurridoEn, usuario, accion, entidad, entidadId, documentoNumero, antes, despues, ip, hash`. Registra el evento `bitacora.exportar` con los filtros usados |

No existen `POST`, `PATCH` ni `DELETE` sobre eventos de la bitácora (BR-71): los eventos los inserta la capa de aplicación.

### 5.15 Notificaciones

Cada usuario ve solo las suyas (BR-47).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/notificaciones` | Sesión | BR-47 | Filtros: `leida`, `tipo` (`ASIGNADO`, `POR_VENCER`, `VENCIDO`, `DEVUELTO`). Cada una trae el documento resumido (`id`, `numero`, `categoria`) |
| GET | `/notificaciones/no-leidas/conteo` | Sesión | — | `{ "datos": { "total": 4 } }` |
| POST | `/notificaciones/:id/leer` | Sesión | — | Marca como leída |
| POST | `/notificaciones/leer-todas` | Sesión | — | Marca todas como leídas |

### 5.16 Indicadores SIG

Todos son de solo lectura, se calculan a partir de documentos, movimientos y bitácora (BR-80) y aceptan los filtros comunes `desde`, `hasta` (fechas), `categoria`, `tipoDocumentoId`, `areaId` y `agrupacion` (`dia`, `semana`, `mes`). Solo incluyen los tipos que el usuario puede ver por su alcance.

| Método | Ruta | Permiso | Reglas | Indicador |
| --- | --- | --- | --- | --- |
| GET | `/sig/indicadores/volumen` | `SIG · VER · <categoría/tipo>` | BR-80 | Documentos registrados, finalizados, rechazados y archivados por período |
| GET | `/sig/indicadores/tiempos` | `SIG · VER · <categoría/tipo>` | BR-80, BR-82 | Tiempo promedio y percentil 90 por trámite, por etapa y por área (`movimiento.duracion_etapa_seg`) |
| GET | `/sig/indicadores/cumplimiento` | `SIG · VER · <categoría/tipo>` | BR-45, BR-46, BR-80, BR-82 | Porcentaje de acciones dentro de plazo (`movimiento.vencido`) |
| GET | `/sig/indicadores/cuellos-botella` | `SIG · VER · <categoría/tipo>` | BR-46, BR-80 | Etapas y áreas con más documentos *por vencer* / *vencido* y mayor tiempo de espera |
| GET | `/sig/indicadores/carga-trabajo` | `SIG · VER · <categoría/tipo>` | BR-80 | Documentos pendientes por área y por usuario |
| GET | `/sig/indicadores/devoluciones-rechazos` | `SIG · VER · <categoría/tipo>` | BR-80 | Tasa de `DEVOLVER` y `RECHAZAR` sobre el total de acciones |
| GET | `/sig/indicadores/montos-en-tramite` | `SIG · VER · VALOR` | BR-80, BR-81 | Suma de montos en `EN_TRAMITE` y `DEVUELTO`, en moneda base, por tipo, subtipo y tercero |
| GET | `/sig/indicadores/anulados` | `SIG · VER · <categoría/tipo>` | BR-82 | Contador propio de documentos anulados |
| GET | `/sig/indicadores/exportar` | `SIG · EXPORTAR · <categoría/tipo>` | BR-80 | CSV de un indicador (`indicador=<nombre>` y los mismos filtros) |

## 6. Ejemplos detallados

### 6.1 Registro de un documento administrativo

**Con PDF** (`multipart/form-data`): la parte `datos` es un JSON y la parte `archivo` es el PDF. **Sin PDF** se envía el mismo JSON con `Content-Type: application/json` (BR-05).

```http
POST /api/v1/documentos/administrativos
Content-Type: multipart/form-data; boundary=----sgd

------sgd
Content-Disposition: form-data; name="datos"
Content-Type: application/json

{
  "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000a101",
  "remitente": "Gerencia de Operaciones",
  "destinatario": "Departamento Legal",
  "asunto": "Revisión del contrato de mantenimiento 2027",
  "descripcion": "Se solicita revisión de las cláusulas de penalidad antes de la firma.",
  "datosExtra": { "referencia_externa": "OP-2026-88", "fecha_recepcion": "2026-12-05" },
  "confidencial": false
}
------sgd
Content-Disposition: form-data; name="archivo"; filename="memo-88.pdf"
Content-Type: application/pdf

%PDF-1.7 …
------sgd--
```

Proceso (una transacción): valida con el esquema del tipo (campos base BR-13 + adicionales activos BR-18 a BR-22), comprueba que el tipo sea `ADMINISTRATIVO` y esté activo (BR-10, BR-11, BR-23), asigna el número con `secuencia_documento` (BR-01, BR-02), guarda el PDF como versión 1 con su SHA-256 (BR-06), deja el estado en `REGISTRADO` (BR-32), inserta el movimiento `REGISTRAR` (BR-39) y el evento `documento.registrar` (BR-70). Si se omite `confidencial`, se toma `confidencialPorDefecto` del tipo.

**Respuesta `201 Created`**

```http
Location: /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001
ETag: "W/\"1733489921000\""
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
    "estado": "REGISTRADO",
    "flujo": null,
    "etapaActual": null,
    "semaforo": null,
    "adjuntoVigente": { "version": 1, "nombreOriginal": "memo-88.pdf", "tamanoBytes": 482113, "sha256": "9f2c4b…e1" },
    "creadoEn": "2026-12-06T12:58:41Z",
    "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
    "actualizadoEn": "2026-12-06T12:58:41Z",
    "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
  },
  "advertencias": []
}
```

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

```http
POST /api/v1/documentos/valor
Content-Type: application/json
```

```json
{
  "tipoDocumentoId": "0193a8e2-0000-7000-8000-00000000b201",
  "subtipoDocumentoId": "0193a8e2-0000-7000-8000-00000000s003",
  "monto": "48500.00",
  "monedaCodigo": "USD",
  "terceroId": "0193a8e2-0000-7000-8000-00000000t044",
  "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
  "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] }
}
```

En lugar de `terceroId` se puede enviar `"tercero": { "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." }` para crearlo en la misma transacción, si el usuario tiene `ADMINISTRACION · CREAR · todos` (BR-17). Enviar ambos → `422`.

Validaciones específicas: tipo `VALOR` y activo (BR-10, BR-23); subtipo activo y del tipo elegido (BR-15); `monto` > 0 con máximo 2 decimales y moneda activa (BR-16); tercero activo (BR-17); `remitente`, `destinatario` y `asunto` no se aceptan (BR-14).

**Respuesta `201 Created`** (con advertencia de posible duplicado, BR-07, que no bloquea y queda en la bitácora):

```json
{
  "datos": {
    "id": "0193a8e2-7d01-7b22-8c11-4e6a2d9b0002",
    "numero": "SGD-2026-000124",
    "categoria": "VALOR",
    "tipo": { "id": "0193a8e2-0000-7000-8000-00000000b201", "codigo": "OC", "nombre": "Orden de compra" },
    "subtipo": { "id": "0193a8e2-0000-7000-8000-00000000s003", "codigo": "SERV", "nombre": "Servicios" },
    "monto": "48500.00",
    "monedaCodigo": "USD",
    "montoMonedaBase": "48500.00",
    "tercero": { "id": "0193a8e2-0000-7000-8000-00000000t044", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." },
    "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
    "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] },
    "confidencial": false,
    "estado": "REGISTRADO",
    "adjuntoVigente": null,
    "creadoEn": "2026-12-06T13:20:05Z",
    "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
    "actualizadoEn": "2026-12-06T13:20:05Z",
    "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
  },
  "advertencias": [
    {
      "codigo": "POSIBLE_DUPLICADO",
      "regla": "BR-07",
      "mensaje": "Existe un documento del mismo tipo, tercero y monto registrado hace 2 días.",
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

El caso de uso `AprobarEtapa` verifica: estado `EN_TRAMITE` (si no, `409`); rol y área de la etapa (BR-36); que el usuario no haya aprobado la etapa anterior y, en valor, que no sea quien registró el documento (BR-37); validaciones de la etapa: `camposRequeridos`, `requiereAdjunto`, `requiereComentario` (BR-33). Luego pasa a la etapa siguiente (incluida la etapa adicional si el monto supera el umbral, BR-38) o a `FINALIZADO`, calcula `etapaVenceEn` con días hábiles (BR-45), inserta el movimiento (BR-39) con `duracionEtapaSeg` y `vencido`, y genera la notificación `ASIGNADO` (BR-47).

**Respuesta `200`**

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
      "etapaIngresoEn": "2026-12-07T15:02:11Z",
      "etapaVenceEn": "2026-12-10T15:02:11Z",
      "semaforo": "EN_TIEMPO",
      "actualizadoEn": "2026-12-07T15:02:11Z"
    },
    "movimiento": {
      "id": "0193…m031",
      "accion": "APROBAR",
      "etapa": { "orden": 2, "nombre": "Aprobación de jefatura" },
      "estadoAnterior": "EN_TRAMITE",
      "estadoNuevo": "EN_TRAMITE",
      "comentario": "Cotizaciones verificadas; precio dentro del presupuesto.",
      "usuario": { "id": "0193…u021", "nombreCompleto": "Luis Gómez" },
      "ocurridoEn": "2026-12-07T15:02:11Z",
      "duracionEtapaSeg": 93600,
      "vencido": false
    }
  }
}
```

**Errores frecuentes**

```json
{ "error": { "codigo": "REGLA_NEGOCIO", "regla": "BR-37",
  "mensaje": "Usted aprobó la etapa anterior de este documento; la aprobación debe hacerla otra persona.",
  "traceId": "01JEX4…" } }
```

```json
{ "error": { "codigo": "REGLA_NEGOCIO", "regla": "BR-33",
  "mensaje": "La etapa «Revisión de compras» requiere un PDF adjunto y el campo «Plazo de entrega».",
  "detalles": [
    { "campo": "adjunto", "codigo": "requerido", "mensaje": "La etapa requiere un adjunto." },
    { "campo": "datosExtra.plazo_entrega", "codigo": "requerido", "mensaje": "La etapa requiere este campo." }
  ],
  "traceId": "01JEX4…" } }
```

### 6.4 Devolver

```http
POST /api/v1/documentos/administrativos/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001/acciones/devolver
Content-Type: application/json

{
  "etapaDestinoId": "0193a8e2-0000-7000-8000-0000000e0001",
  "observacion": "Falta adjuntar el anexo B con las tarifas actualizadas."
}
```

Verifica: `observacion` no vacía y `etapaDestinoId` perteneciente a la misma versión del flujo con `orden` **menor** que la etapa actual (BR-35); rol y área (BR-36). El documento queda en la etapa de destino con estado `DEVUELTO`, el plazo de esa etapa se reinicia (BR-48) y se notifica `DEVUELTO` a sus responsables (BR-47).

**Respuesta `200`**

```json
{
  "datos": {
    "documento": {
      "id": "0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001",
      "numero": "SGD-2026-000123",
      "estado": "DEVUELTO",
      "etapaActual": { "id": "0193a8e2-0000-7000-8000-0000000e0001", "orden": 1, "nombre": "Revisión de área" },
      "etapaIngresoEn": "2026-12-08T10:15:00Z",
      "etapaVenceEn": "2026-12-10T10:15:00Z",
      "semaforo": "EN_TIEMPO"
    },
    "movimiento": {
      "id": "0193…m040",
      "accion": "DEVOLVER",
      "etapa": { "orden": 2, "nombre": "Revisión legal" },
      "etapaDestino": { "orden": 1, "nombre": "Revisión de área" },
      "estadoAnterior": "EN_TRAMITE",
      "estadoNuevo": "DEVUELTO",
      "comentario": "Falta adjuntar el anexo B con las tarifas actualizadas.",
      "usuario": { "id": "0193…u033", "nombreCompleto": "María Ruiz" },
      "ocurridoEn": "2026-12-08T10:15:00Z",
      "duracionEtapaSeg": 162900,
      "vencido": false
    }
  }
}
```

**Etapa de destino no válida `422`**

```json
{ "error": { "codigo": "REGLA_NEGOCIO", "regla": "BR-35",
  "mensaje": "Solo se puede devolver a una etapa anterior a la actual.",
  "detalles": [ { "campo": "etapaDestinoId", "codigo": "no_permitido", "mensaje": "La etapa 3 no es anterior a la etapa 2." } ],
  "traceId": "01JEX5…" } }
```

### 6.5 Crear un campo adicional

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

Validaciones: `clave` en `snake_case`, única en el tipo y distinta de los campos base (`tipo`, `subtipo`, `remitente`, `destinatario`, `asunto`, `monto`, `moneda`, `tercero`, `descripcion`…) (BR-20); `tipoDato` dentro de BR-19; `opciones` obligatorias y no vacías solo para `lista` y `lista_multiple`; `validacion` coherente con el tipo de dato (`min`/`max` en `numero` y `decimal`, `longitudMax`/`regex` en `texto` y `texto_largo`). El cambio queda en la bitácora como `campo.crear` (BR-63).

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
    "creadoEn": "2026-12-06T16:40:00Z",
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

### 6.6 Esquema del formulario dinámico

`GET /api/v1/tipos-documento/:id/esquema-formulario[?documentoId=<uuid>]`

Devuelve todo lo que la SPA necesita para construir el formulario y su esquema Zod (con la función compartida de `packages/shared`). Sin `documentoId` incluye solo campos activos (registro nuevo, BR-21, BR-23). Con `documentoId` (edición) incluye además los campos inactivos que tienen valor en ese documento, marcados `soloLectura: true` (BR-21).

```json
{
  "datos": {
    "tipo": { "id": "0193…b201", "codigo": "OC", "nombre": "Orden de compra", "categoria": "VALOR", "confidencialPorDefecto": false },
    "camposBase": [
      { "clave": "subtipoDocumentoId", "etiqueta": "Subtipo", "tipoDato": "lista", "obligatorio": true, "regla": "BR-14" },
      { "clave": "monto", "etiqueta": "Monto", "tipoDato": "decimal", "obligatorio": true, "validacion": { "min": 0.01 }, "regla": "BR-16" },
      { "clave": "monedaCodigo", "etiqueta": "Moneda", "tipoDato": "lista", "obligatorio": true, "regla": "BR-16" },
      { "clave": "terceroId", "etiqueta": "Proveedor / acreedor", "tipoDato": "lista", "obligatorio": true, "regla": "BR-17" },
      { "clave": "descripcion", "etiqueta": "Descripción", "tipoDato": "texto_largo", "obligatorio": true, "regla": "BR-14" }
    ],
    "subtipos": [ { "id": "0193…s003", "codigo": "SERV", "nombre": "Servicios" } ],
    "camposAdicionales": [
      { "id": "0193…c011", "clave": "plazo_entrega", "etiqueta": "Plazo de entrega (días)", "tipoDato": "numero", "obligatorio": true, "orden": 1, "validacion": { "min": 1, "max": 365 }, "ayuda": null, "soloLectura": false },
      { "id": "0193…c019", "clave": "forma_pago", "etiqueta": "Forma de pago", "tipoDato": "lista_multiple", "obligatorio": true, "orden": 4,
        "opciones": [ { "valor": "TRANSFERENCIA", "etiqueta": "Transferencia bancaria" }, { "valor": "CHEQUE", "etiqueta": "Cheque" } ], "soloLectura": false }
    ],
    "generadoEn": "2026-12-06T16:41:02Z"
  }
}
```

La respuesta lleva `ETag`; la SPA la cachea con TanStack Query y la invalida cuando cambia un campo. La API vuelve a validar siempre en el servidor con el mismo esquema (BR-22).

### 6.7 Verificar la integridad de la bitácora

```http
POST /api/v1/auditoria/bitacora/verificaciones
Content-Type: application/json

{ "incluirAdjuntos": true }
```

Recalcula `SHA-256(hashAnterior ‖ JSON canónico)` desde el primer evento (BR-72, BR-73) y, si `incluirAdjuntos` es `true`, recalcula el SHA-256 de cada PDF del volumen y lo compara con `adjunto.sha256` (BR-06, BR-73). La operación es de solo lectura.

**Respuesta `200` — cadena íntegra**

```json
{
  "datos": {
    "integra": true,
    "eventosVerificados": 152340,
    "ultimoEventoId": 152340,
    "primerEventoInvalido": null,
    "adjuntos": { "verificados": 8421, "inconsistentes": [] },
    "duracionMs": 4120,
    "verificadoEn": "2026-12-06T17:00:12Z"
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
    "adjuntos": {
      "verificados": 8421,
      "inconsistentes": [
        { "adjuntoId": "0193…ad71", "documentoNumero": "SGD-2026-000090", "version": 2,
          "sha256Almacenado": "77aa…10", "sha256Calculado": "e051…9c", "archivoFaltante": false }
      ]
    },
    "duracionMs": 4388,
    "verificadoEn": "2026-12-06T17:05:40Z"
  }
}
```

## 7. Resumen de rutas por módulo

| Módulo (`modulo`) | Prefijos de ruta |
| --- | --- |
| `REGISTRO` | `POST /documentos/{administrativos|valor}`, `PATCH /documentos/{…}/:id`, `POST /documentos/{…}/:id/adjuntos`, `/documentos/{…}/verificar-duplicados`, `/tipos-documento/:id/esquema-formulario`, `/bandejas/{…}/registrados` |
| `TRAMITACION` | `/documentos/{…}/:id/acciones/*`, `/bandejas/administrativos`, `/bandejas/valor` |
| `SEGUIMIENTO` | `GET /documentos/{…}`, `GET /documentos/{…}/:id`, `/seguimiento`, `/movimientos`, `/linea-tiempo`, descarga de adjuntos |
| `EXPEDIENTES` | `/expedientes/*` |
| `TIPOS_CAMPOS` | `/tipos-documento`, `/subtipos`, `/campos` |
| `ADMINISTRACION` | `/tipos-documento/:id/flujos`, `/flujos/*`, `/terceros`, `/monedas`, `/tipos-cambio`, `/feriados`, `/areas` |
| `SEGURIDAD` | `/usuarios`, `/roles`, `/permisos/catalogo` |
| `AUDITORIA` | `/auditoria/bitacora/*` |
| `SIG` | `/sig/indicadores/*` |
| (Sesión) | `/sesion`, `/notificaciones/*`, `/bandejas/resumen`, `GET /monedas`, `GET /areas` |
