---
title: "SGD — Contrato de la API REST"
version: "0.2"
date: 2026-12-06
---

# Contrato de la API REST

Este documento define el contrato HTTP de la API Hono del SGD (`/api/v1`). Es la capa de **presentación** de [02-arquitectura.md](02-arquitectura.md): valida la entrada con Zod, comprueba la sesión y el permiso, llama al caso de uso y traduce los errores. Las entidades y enumeraciones son las de [04-modelo-de-datos.md](04-modelo-de-datos.md) y las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md). La autorización se detalla en [06-seguridad-rbac.md](06-seguridad-rbac.md), el ciclo de estados en [07-flujos-tramitacion.md](07-flujos-tramitacion.md) y los indicadores en [08-indicadores-sig.md](08-indicadores-sig.md). Los escenarios que verifican este contrato están en [09-criterios-de-aceptacion.md](09-criterios-de-aceptacion.md) y las pruebas de contrato en [10-estrategia-de-pruebas.md](10-estrategia-de-pruebas.md).

Los esquemas Zod de cada request y response viven en `packages/shared` y los usan tanto la API como la SPA (cliente tipado `hc` de Hono, ver [ADR-001](decisiones/ADR-001-stack.md)).

## 1. Convenciones

### 1.1 Generales

| Tema | Convención |
| --- | --- |
| Prefijo y versión | Todas las rutas de negocio cuelgan de `/api/v1`. Un cambio incompatible crea `/api/v2`; mientras tanto solo se agregan campos opcionales o rutas nuevas. |
| Formato | `application/json; charset=utf-8` en request y response, salvo la carga de PDF (`multipart/form-data`), la descarga de PDF (`application/pdf`) y las exportaciones (`text/csv`). |
| Nombres en el JSON | **camelCase** en el JSON y **snake_case** en la BD. El mapeo lo hace la capa de infraestructura (Drizzle). Ejemplos: `tipo_documento_id` → `tipoDocumentoId`, `datos_extra` → `datosExtra`, `etapa_vence_en` → `etapaVenceEn`, `moneda_codigo` → `monedaCodigo`. **Excepciones:** las claves dentro de `datosExtra` son las `clave` de `campo_definicion` y se envían tal cual, en `snake_case` (BR-20); lo mismo ocurre con las claves de `parametro` (`zona_horaria`, `pdf_max_mb`…) y con los nombres de columna de `camposRequeridos` (`tercero_id`). |
| Rutas | En español, en minúsculas y con guiones (`/tipos-documento`, `/linea-tiempo`). Los recursos van en plural. |
| Enumeraciones | Se envían con el mismo valor que en la BD: `ADMINISTRATIVO`, `EN_TRAMITE`, `POR_VENCER`, `APROBAR`, `lista_multiple`, etc. |
| Identificadores | `uuid` (UUID v7) salvo `moneda.codigo` (`char(3)`), `parametro.clave` (`varchar(50)`) y `bitacora.id` (entero). |
| Fechas | Instantes en ISO 8601 UTC (`2026-12-06T14:30:00Z`); fechas sin hora como `AAAA-MM-DD`. Los días hábiles, el año del correlativo y los cortes por día se calculan en la zona horaria de la organización (parámetro `zona_horaria`, BR-90). |
| Montos | Como **cadena decimal** (`"15000.50"`) para no perder precisión (`numeric(18,2)`, BR-16). Los tipos de cambio también son cadenas (`numeric(18,6)`). |
| Envoltura | Un recurso se responde como `{ "datos": {…} }` y puede incluir `"advertencias": […]` (p. ej. BR-07). Una lista se responde como `{ "datos": […], "paginacion": {…} }` (§3). |
| Creación | `201 Created` con el recurso en `datos` y la cabecera `Location`. |
| Acciones | Las operaciones que no son CRUD (aprobar, devolver, reasignar, verificar…) son `POST` sobre un sub-recurso verbal: `/…/acciones/aprobar`, `/…/verificaciones`. |
| Activar / desactivar | Catálogos, campos, permisos y vínculos con expedientes se desactivan con `PATCH { "activo": false }` y se reactivan con `{ "activo": true }`. La bitácora registra la acción como `<entidad>.desactivar` o `<entidad>.activar` (BR-63, BR-70). |
| Borrado | La API **no tiene rutas `DELETE`**. Nada se borra físicamente: documentos, movimientos, adjuntos, catálogos, campos, permisos ni vínculos con expedientes (BR-21, BR-50), y tampoco los eventos de la bitácora (BR-71). |
| Concurrencia | `GET` de un recurso editable devuelve `ETag` (derivado de `actualizadoEn`). Los `PATCH` y `PUT` exigen `If-Match`; si el recurso cambió, la API responde `412` (§2). |
| Trazabilidad | Cada respuesta incluye `X-Request-Id`. El mismo valor aparece como `traceId` en los errores y se guarda en el contexto de auditoría. |
| Exportaciones | Toda exportación (bitácora, SIG, listados de documentos y de expedientes) se transmite como CSV UTF-8 con BOM y deja un evento `<recurso>.exportar` en la bitácora con los filtros usados (BR-74). |

### 1.2 Autenticación (Better Auth)

- Las rutas **`/api/auth/*`** las monta y gestiona **Better Auth** (no forman parte de `/api/v1` ni de este contrato). Las que usa la SPA son:

  | Método | Ruta | Uso |
  | --- | --- | --- |
  | POST | `/api/auth/sign-in/email` | Inicio de sesión con correo y contraseña. Aplica el bloqueo por intentos fallidos (BR-64) |
  | POST | `/api/auth/sign-out` | Cierre de sesión |
  | POST | `/api/auth/change-password` | Cambio de contraseña del propio usuario |
  | GET | `/api/auth/get-session` | Sesión actual (lo usa el middleware y la SPA al arrancar) |

- La sesión viaja en una **cookie** emitida por Better Auth con `HttpOnly`, `Secure` (en producción) y `SameSite=Lax`. La API no acepta tokens en cabeceras `Authorization`.
- El middleware de `/api/v1` resuelve la sesión, carga el `usuario` de negocio (área, roles, `activo`) y responde `401 NO_AUTENTICADO` si no hay sesión válida, si el `user` no tiene perfil `usuario` o si el usuario está inactivo.
- El perfil, los permisos efectivos y los parámetros que necesita la SPA se obtienen con `GET /api/v1/sesion` (§5.1).

### 1.3 Protección CSRF

- Toda petición con método distinto de `GET`, `HEAD` u `OPTIONS` a `/api/v1` y `/api/auth` debe traer una cabecera `Origin` (o, en su defecto, `Referer`) que coincida con la lista de orígenes de confianza (`TRUSTED_ORIGINS`). Se usa el middleware `csrf()` de Hono en `/api/v1` y la opción `trustedOrigins` de Better Auth en `/api/auth`.
- La cookie `SameSite=Lax` impide que otro sitio envíe la cookie en peticiones `POST` cruzadas.
- Las rutas `GET` **no modifican datos de negocio**. La única excepción es que cada exportación CSV deja su propio evento en la bitácora (BR-74).
- Si la verificación falla, la respuesta es `403 CSRF_INVALIDO`.

### 1.4 Autorización (RBAC)

Cada ruta declara el permiso que exige como **módulo · acción · alcance** (BR-60), con los valores de los enums `modulo` y `accion_permiso`. El detalle está en [06-seguridad-rbac.md](06-seguridad-rbac.md).

- **Alcance `<tipo>`**: se compara con el tipo del documento (y por tanto con su categoría). Lo satisface un permiso activo con ese `tipo_documento_id`, con su `categoria` o con alcance *todos*.
- **Alcance `<categoría>`**: lo fija la ruta (`ADMINISTRATIVO` en `/documentos/administrativos`, `VALOR` en `/documentos/valor` y en la creación de terceros). Lo satisface un permiso con esa categoría o con alcance *todos*. En los listados, los resultados se **filtran** a los tipos que el usuario puede ver.
- **Alcance `todos`**: el permiso debe tener `categoria` y `tipo_documento_id` nulos.
- Un permiso nunca tiene categoría y tipo a la vez (BR-60), y solo cuentan los permisos con `activo = true`.
- Lo que no está otorgado está denegado (BR-61) → `403 SIN_PERMISO`.
- Además del permiso, las acciones de trámite verifican el **rol responsable y el área** de la etapa y, si la hay, la **asignación** a un usuario concreto (BR-36, BR-41).
- Ninguna ruta depende del nombre de un rol: solo de los permisos (BR-60).
- Un documento que el usuario **no puede ver**, porque no tiene `VER` sobre su tipo o porque es confidencial y no participa en su flujo (BR-62), se responde como `404 NO_ENCONTRADO`, para no revelar su existencia. Si lo puede ver pero le falta el permiso de la acción, la respuesta es `403 SIN_PERMISO`.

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
| 401 | `NO_AUTENTICADO` | Sin sesión, sesión vencida, usuario sin perfil o inactivo | — |
| 403 | `SIN_PERMISO` | Falta el permiso módulo · acción · alcance, el usuario no es responsable de la etapa, no es el asignado, no tiene el documento a su cargo o no es la jefatura del área | BR-36, BR-41, BR-51, BR-52, BR-60, BR-61 |
| 403 | `CSRF_INVALIDO` | `Origin` / `Referer` ausente o no confiable | — |
| 404 | `NO_ENCONTRADO` | El recurso no existe, no pertenece a la categoría de la ruta o el usuario no lo puede ver (por alcance o por confidencialidad) | BR-10, BR-62 |
| 409 | `TRANSICION_INVALIDA` | La acción no es válida para el estado actual del documento (p. ej. aprobar un `REGISTRADO`, editar datos en `EN_TRAMITE`, anular un `FINALIZADO`) | BR-32 a BR-35, BR-40, BR-41, BR-51, BR-52 |
| 409 | `RECURSO_DUPLICADO` | Violación de unicidad: código de tipo, clave de campo, identificación de tercero, tipo de cambio o feriado de la misma fecha, permiso repetido… | BR-17, BR-20 |
| 412 | `EDICION_CONCURRENTE` | `If-Match` no coincide con el `ETag` actual | — |
| 413 | `ARCHIVO_DEMASIADO_GRANDE` | El PDF supera el tamaño máximo (parámetro `pdf_max_mb`) | BR-06, BR-90 |
| 415 | `TIPO_ARCHIVO_NO_SOPORTADO` | El archivo no es `application/pdf` (se verifica la firma `%PDF`, no solo la extensión) | BR-06 |
| 422 | `VALIDACION` | El cuerpo no cumple el esquema Zod (campos base o adicionales); siempre trae `detalles` | BR-13 a BR-20, BR-22 |
| 422 | `REGLA_NEGOCIO` | Los datos son válidos pero violan una regla de dominio; siempre trae `regla` | BR-08, BR-12, BR-15, BR-33, BR-35, BR-37, BR-38, BR-41, BR-60, BR-81… |
| 429 | `DEMASIADAS_SOLICITUDES` | Límite de peticiones (inicio de sesión, exportaciones) | — |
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
| `activo` | `activo=true` | En catálogos. Por defecto se devuelven solo los activos; `activo=false` o `activo=todos` muestra los inactivos |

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
  "areaOrigen": { "id": "0193…ar01", "codigo": "REC", "nombre": "Recepción" },
  "estado": "EN_TRAMITE",
  "flujo": { "id": "0193…f001", "version": 3 },
  "etapaActual": {
    "id": "0193…e002", "orden": 2, "nombre": "Revisión legal",
    "area": { "id": "0193…ar05", "codigo": "LEG", "nombre": "Legal" },
    "rol": { "id": "0193…r002", "codigo": "REVISOR", "nombre": "Revisor" }
  },
  "responsable": null,
  "etapaIngresoEn": "2026-12-06T13:10:00Z",
  "etapaVenceEn": "2026-12-09T13:10:00Z",
  "semaforo": "EN_TIEMPO",
  "motivoAnulacion": null,
  "adjuntoVigente": { "version": 1, "nombreOriginal": "memo-88.pdf", "tamanoBytes": 482113, "sha256": "9f2c…e1" },
  "accionesDisponibles": ["APROBAR", "RECHAZAR", "DEVOLVER"],
  "creadoEn": "2026-12-06T12:58:41Z",
  "creadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" },
  "actualizadoEn": "2026-12-06T13:10:00Z",
  "actualizadoPor": { "id": "0193…u010", "nombreCompleto": "Ana Pérez" }
}
```

- `responsable` es el usuario asignado a la etapa actual (BR-41) o el que quedó a cargo en `DEVUELTO` (BR-35), con `{ id, nombreCompleto }`; `null` significa que el documento está en la bandeja del área (`documento.responsable_usuario_id`).
- `areaOrigen` es el área del registrador al registrar y no cambia.
- `accionesDisponibles` la calcula el servidor para el usuario que consulta (permiso, rol y área, asignación, segregación y estado; [06-seguridad-rbac.md §4](06-seguridad-rbac.md)). Valores posibles: `EDITAR`, `AGREGAR_ADJUNTO`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`.

### 4.2 Documento de valor

Igual que el anterior, sin `remitente`, `destinatario` ni `asunto` (BR-14), y con:

```json
{
  "categoria": "VALOR",
  "tipo": { "id": "0193…b201", "codigo": "OC", "nombre": "Orden de compra", "claseValor": "ORDEN_COMPRA" },
  "subtipo": { "id": "0193…s003", "codigo": "SERV", "nombre": "Servicios" },
  "monto": "48500.00",
  "monedaCodigo": "USD",
  "montoMonedaBase": "48500.00",
  "tercero": { "id": "0193…t044", "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." },
  "fechaVencimiento": null
}
```

- `fechaVencimiento` es el campo base opcional de BR-14 (`AAAA-MM-DD`), que se usa en cobros y contratos y alimenta el SIG.
- `tipo.claseValor` es la clase de valor del tipo (`ORDEN_COMPRA`, `COBRO`, `CONTRATO`, `OTRO`; BR-24).
- `montoMonedaBase` es un valor calculado (no existe como columna) con el tipo de cambio vigente a la **fecha de registro**: el último `tipo_cambio` de esa moneda con `fecha` igual o anterior (BR-81). Es el que se compara con los umbrales (BR-38). Si la moneda es la base, es igual a `monto`; si no hay ningún tipo de cambio para la moneda, es `null` y el documento no se puede enviar a trámite (BR-81).

## 5. Endpoints

Notación de la columna **Permiso**: `MÓDULO · ACCIÓN · alcance`. «Sesión» significa que basta con estar autenticado.

### 5.1 Sesión

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/sesion` | Sesión | BR-60, BR-61, BR-90 | Usuario actual: `id`, `nombreCompleto`, `cargo`, `area`, `esJefeDe[]` (áreas en las que es `jefe_usuario_id`), `roles[]` y `permisos[]` efectivos y activos (módulo, acción, categoría, tipoDocumentoId). Incluye `configuracion` con los parámetros que usa la SPA: `zonaHoraria`, `monedaBase`, `pdfMaxMb`. La SPA lo usa para armar los menús *Administrativos* y *De valor* (BR-10) |

### 5.2 Documentos administrativos — `/documentos/administrativos`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/administrativos` | `SEGUIMIENTO · VER · ADMINISTRATIVO` (filtra por tipo y confidencialidad) | BR-10, BR-62 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `estado`, `semaforo`, `areaId` (área de la etapa actual), `areaOrigenId`, `responsableUsuarioId`, `remitente`, `destinatario`, `asunto`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `actualizadoEn`, `etapaVenceEn` |
| GET | `/documentos/administrativos/exportar` | `SEGUIMIENTO · EXPORTAR · ADMINISTRATIVO` | BR-62, BR-74 | CSV con los mismos filtros de la consulta y el mismo filtrado por alcance y confidencialidad. Registra `documento.exportar` |
| POST | `/documentos/administrativos/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Comprobación previa (opcional) de posibles duplicados con los datos del formulario: mismo tipo, mismo remitente y mismo asunto en los últimos 7 días. No guarda nada |
| POST | `/documentos/administrativos` | `REGISTRO · CREAR · <tipo>` | BR-01 a BR-08, BR-10 a BR-13, BR-18 a BR-23, BR-32, BR-70 | Registro (§6.1). `multipart/form-data` si trae PDF, `application/json` si es manual |
| GET | `/documentos/administrativos/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Detalle (§4.1). Devuelve `ETag` |
| PATCH | `/documentos/administrativos/:id` | `REGISTRO · EDITAR · <tipo>` | BR-08, BR-12, BR-13, BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4) |

### 5.3 Documentos de valor — `/documentos/valor`

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/valor` | `SEGUIMIENTO · VER · VALOR` (filtra por tipo y confidencialidad) | BR-10, BR-62 | Consulta. Filtros: `numero`, `tipoDocumentoId`, `claseValor`, `subtipoDocumentoId`, `terceroId`, `monedaCodigo`, `montoMin`, `montoMax`, `fechaVencimientoDesde`, `fechaVencimientoHasta`, `estado`, `semaforo`, `areaId`, `areaOrigenId`, `responsableUsuarioId`, `creadoDesde`, `creadoHasta`, `confidencial`, `q`. Orden: `numero`, `creadoEn`, `monto`, `etapaVenceEn`, `fechaVencimiento` |
| GET | `/documentos/valor/exportar` | `SEGUIMIENTO · EXPORTAR · VALOR` | BR-62, BR-74 | CSV con los mismos filtros. Registra `documento.exportar` |
| POST | `/documentos/valor/verificar-duplicados` | `REGISTRO · CREAR · <tipo>` | BR-07 | Igual que en administrativos, comparando tipo, tercero, monto y moneda en los últimos 7 días |
| POST | `/documentos/valor` | `REGISTRO · CREAR · <tipo>`; si crea el tercero en línea, además `ADMINISTRACION · CREAR · VALOR` | BR-01 a BR-08, BR-10 a BR-12, BR-14 a BR-23, BR-32, BR-70 | Registro (§6.2) |
| GET | `/documentos/valor/:id` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Detalle (§4.2). Devuelve `ETag` |
| PATCH | `/documentos/valor/:id` | `REGISTRO · EDITAR · <tipo>` | BR-08, BR-12, BR-14 a BR-18, BR-21, BR-22, BR-52, BR-70 | Edición parcial (§5.4) |

### 5.4 Edición de un documento (BR-52)

`PATCH /documentos/{administrativos|valor}/:id` con `If-Match` y solo los campos que cambian.

- Solo en los estados `REGISTRADO` o `DEVUELTO`; en otro estado → `409 TRANSICION_INVALIDA` con `regla: "BR-52"`. En `EN_TRAMITE` solo se pueden agregar adjuntos (§5.5).
- Solo la edita quien tiene el documento **a su cargo** ([06-seguridad-rbac.md §4.3](06-seguridad-rbac.md)):
  - en `REGISTRADO`, el usuario que lo registró o un usuario del área de origen (`areaOrigen`) con `REGISTRO · EDITAR` sobre el tipo;
  - en `DEVUELTO`, quien quedó a cargo según BR-35: el registrador, si se le devolvió a él, o el responsable de la etapa de destino (el asignado, si lo hay; si no, un usuario con el rol y el área de esa etapa).
  
  Otro usuario → `403 SIN_PERMISO` con `regla: "BR-52"`.
- `numero`, `categoria`, `estado`, `areaOrigenId`, `responsableUsuarioId` y las columnas de auditoría no se aceptan en el cuerpo (BR-03, BR-04, BR-12) → `422 VALIDACION` con `codigo: "no_permitido"`.
- `tipoDocumentoId` solo se puede cambiar en `REGISTRADO` y por otro tipo de la **misma categoría** (BR-12). En valor, el `subtipoDocumentoId` debe pertenecer al tipo y estar activo (BR-15).
- `confidencial` se puede activar o desactivar; el cambio queda en la bitácora (BR-08).
- En valor se pueden editar `monto`, `monedaCodigo` y `fechaVencimiento`. Si cambian durante una devolución, el umbral se vuelve a evaluar al reenviar (BR-38).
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
| POST | `/documentos/{cat}/:id/adjuntos` | `REGISTRO · EDITAR · <tipo>` | BR-06, BR-50, BR-52, BR-70 | `multipart/form-data` con la parte `archivo`. Agrega la versión `n+1`; nunca reemplaza. Se acepta en `REGISTRADO` y `DEVUELTO` (quien tiene el documento a su cargo) y en `EN_TRAMITE` (el responsable de la etapa actual: el asignado o, si no hay, un usuario con el rol y el área de la etapa). En otro estado → `409 TRANSICION_INVALIDA` (`BR-52`) |
| GET | `/documentos/{cat}/:id/adjuntos/:version` | `SEGUIMIENTO · VER · <tipo>` | BR-62 | Metadatos de una versión |
| GET | `/documentos/{cat}/:id/adjuntos/:version/archivo` | `SEGUIMIENTO · VER · <tipo>` | BR-06, BR-62 | Descarga (`application/pdf`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`). Incluye la cabecera `X-Content-SHA256` |

No existe `DELETE` de adjuntos (BR-50).

### 5.6 Acciones de trámite

Todas son `POST /documentos/{cat}/:id/acciones/<accion>` con cuerpo JSON. Cada una se ejecuta en **una transacción** que actualiza el documento, inserta el `movimiento` (BR-39) con `area_id`, `motivo_id` y `usuario_destino_id` cuando corresponde, y el evento de bitácora (BR-70, BR-72). Responden `200` con el documento actualizado (§4) y el `movimiento` creado:

```json
{ "datos": { "documento": { … }, "movimiento": { … } } }
```

| Acción (`accion_tramite`) | Ruta | Permiso | Estado origen → destino | Cuerpo | Reglas |
| --- | --- | --- | --- | --- | --- |
| `ENVIAR` | `/acciones/enviar` | `TRAMITACION · ENVIAR · <tipo>` y tener el documento a su cargo | `REGISTRADO` → `EN_TRAMITE` (primera etapa que aplique) | `{ "comentario"?: string }` | BR-23, BR-30, BR-31 (fija la versión vigente del flujo), BR-32, BR-38, BR-45, BR-47, BR-81 |
| `APROBAR` | `/acciones/aprobar` | `TRAMITACION · APROBAR · <tipo>` | `EN_TRAMITE` → `EN_TRAMITE` (siguiente etapa que aplique) o `FINALIZADO` | `{ "comentario"?: string }` | BR-33, BR-36, BR-37, BR-38, BR-39, BR-45, BR-47 (§6.3) |
| `RECHAZAR` | `/acciones/rechazar` | `TRAMITACION · RECHAZAR · <tipo>` | `EN_TRAMITE` → `RECHAZADO` | `{ "motivoId": uuid, "comentario": string }` | BR-34, BR-36, BR-39, BR-40, BR-47 |
| `DEVOLVER` | `/acciones/devolver` | `TRAMITACION · DEVOLVER · <tipo>` | `EN_TRAMITE` → `DEVUELTO` | `{ "motivoId": uuid, "comentario": string, "etapaDestinoId": uuid \| null }` (`null` = al registrador) | BR-35, BR-36, BR-39, BR-47, BR-48 (§6.4) |
| `REENVIAR` | `/acciones/reenviar` | `TRAMITACION · REENVIAR · <tipo>` y tener el documento a su cargo según BR-35 | `DEVUELTO` → `EN_TRAMITE` (etapa de destino, o primera etapa que aplique si el destino era el registrador) | `{ "comentario"?: string }` | BR-35, BR-36, BR-38, BR-39, BR-47, BR-48, BR-81 |
| `REASIGNAR` | `/acciones/reasignar` | `TRAMITACION · REASIGNAR · <tipo>` y ser la jefatura del área de la etapa | `EN_TRAMITE` → `EN_TRAMITE`, o `DEVUELTO` → `DEVUELTO` (devuelto a una etapa) | `{ "usuarioDestinoId": uuid, "comentario"?: string }` | BR-36, BR-37, BR-39, BR-41, BR-47 (§6.5) |
| `ARCHIVAR` | `/acciones/archivar` | `TRAMITACION · ARCHIVAR · <tipo>` | `FINALIZADO` → `ARCHIVADO` | `{ "comentario"?: string }` | BR-39, BR-40 |
| `ANULAR` | `/acciones/anular` | `TRAMITACION · ANULAR · <tipo>` | `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO` → `ANULADO` | `{ "motivoId": uuid, "comentario": string }` | BR-03, BR-39, BR-40, BR-47, BR-50, BR-51 |

Reglas comunes:

- Un estado origen distinto del indicado → `409 TRANSICION_INVALIDA`. `ARCHIVADO`, `RECHAZADO` y `ANULADO` son terminales (BR-40). Un documento `FINALIZADO` no se puede anular (BR-51).
- `motivoId` y `comentario` son obligatorios en `RECHAZAR`, `DEVOLVER` y `ANULAR`; el comentario no puede ser solo espacios (BR-34, BR-35, BR-51). El motivo debe existir, estar activo y ser del `tipo` que corresponde (`RECHAZO`, `DEVOLUCION`, `ANULACION`); si no → `422 VALIDACION` en `motivoId`. Se guardan en `movimiento.motivo_id` y `movimiento.comentario`; en `ANULAR`, el comentario también en `documento.motivoAnulacion`.
- Si la etapa exige comentario (`requiereComentario`), `comentario` pasa a ser obligatorio en `APROBAR` (BR-30, BR-33).
- Toda acción sobre una etapa (`APROBAR`, `RECHAZAR`, `DEVOLVER`) exige el rol responsable y el área de esa etapa y, si el documento tiene un responsable asignado, ser ese usuario (BR-36) → si no, `403 SIN_PERMISO` con `regla: "BR-36"`.
- Al **enviar** y al **reenviar**, las etapas adicionales por monto se evalúan con `montoMonedaBase >= umbral` (BR-38); la que no aplica se salta. Si el documento es de valor, su moneda no es la base y no hay ningún tipo de cambio para ella → `422 REGLA_NEGOCIO` con `regla: "BR-81"`.
- Al reenviar, el documento **recorre de nuevo** todas las etapas siguientes a la de destino (BR-35) y empieza una nueva pasada para la segregación de funciones (BR-37).
- Una devolución, un reenvío y el paso a otra etapa reinician el plazo (BR-45, BR-48); una reasignación no (BR-41).
- Las acciones generan los avisos de BR-47: `ASIGNADO` al nuevo responsable, `DEVUELTO` a quien queda a cargo y `FINALIZADO`, `RECHAZADO` o `ANULADO` al registrador.

### 5.7 Bandejas por categoría

Las bandejas muestran los documentos que esperan una acción del usuario (BR-36, BR-41):

- en `EN_TRAMITE`, o en `DEVUELTO` a una etapa, cuando el documento está **asignado** al usuario (`responsable_usuario_id`), o cuando no tiene asignado y la etapa actual tiene un rol y el área del usuario;
- en `DEVUELTO` al registrador, solo en la bandeja de registrados de ese registrador.

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/bandejas/administrativos` | `TRAMITACION · VER · ADMINISTRATIVO` (filtra por tipo) | BR-10, BR-36, BR-41, BR-46, BR-62 | Bandeja administrativa. Filtros: `estado` (`EN_TRAMITE`, `DEVUELTO`), `semaforo`, `tipoDocumentoId`, `asignados` (`true` = solo los asignados al usuario), `q`. Con `vista=area`, la jefatura ve todos los documentos en etapas de sus áreas, asignados o no (requiere además `TRAMITACION · REASIGNAR`). Orden por defecto: `etapaVenceEn` |
| GET | `/bandejas/valor` | `TRAMITACION · VER · VALOR` (filtra por tipo) | BR-10, BR-36, BR-41, BR-46, BR-62 | Bandeja de valor. Filtros adicionales: `subtipoDocumentoId`, `terceroId`, `montoMin`, `montoMax` |
| GET | `/bandejas/administrativos/registrados` | `REGISTRO · VER · ADMINISTRATIVO` | BR-32, BR-35, BR-52 | Documentos a cargo del usuario como registrador: en `REGISTRADO` (registrados por él o por su área de origen, si tiene `REGISTRO · EDITAR`) pendientes de enviar, y en `DEVUELTO` al registrador |
| GET | `/bandejas/valor/registrados` | `REGISTRO · VER · VALOR` | BR-32, BR-35, BR-52 | Ídem para valor |
| GET | `/bandejas/resumen` | Sesión | BR-46 | Conteos por categoría y semáforo para los indicadores del menú (solo de las categorías que el usuario puede ver) |

Cada elemento de la bandeja trae: `id`, `numero`, `categoria`, `tipo`, `asunto` (adm.) o `tercero` y `monto` (valor), `estado`, `etapaActual`, `responsable`, `etapaIngresoEn`, `etapaVenceEn`, `semaforo`.

### 5.8 Seguimiento y línea de tiempo

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/documentos/{cat}/:id/seguimiento` | `SEGUIMIENTO · VER · <tipo>` | BR-30, BR-35, BR-38, BR-41, BR-45, BR-46, BR-62 | Estado, etapa, área, rol, `responsable` (asignado) o usuarios responsables, `etapaIngresoEn`, `etapaVenceEn`, `semaforo`, tiempo en la etapa (días hábiles y porcentaje del plazo) y el **recorrido** de la versión del flujo: etapas en orden, cada una marcada como `completada`, `actual`, `pendiente` o `saltada` (etapa adicional por monto que no aplica), con el número de pasada actual |
| GET | `/documentos/{cat}/:id/movimientos` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-62 | Movimientos del documento en orden cronológico (paginado), con `area`, `motivo` y `usuarioDestino` |
| GET | `/documentos/{cat}/:id/linea-tiempo` | `SEGUIMIENTO · VER · <tipo>` | BR-39, BR-52, BR-62, BR-70 | Línea de tiempo combinada: movimientos de trámite (incluidas las reasignaciones), ediciones (con campos cambiados), versiones de adjuntos y vínculos y desvínculos con expedientes. Cada elemento: `ocurridoEn`, `clase` (`MOVIMIENTO`, `EDICION`, `ADJUNTO`, `EXPEDIENTE`), `accion`, `usuario`, `etapa`, `motivo`, `comentario`, `cambios` |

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
| GET | `/expedientes` | `EXPEDIENTES · VER · todos` | — | Lista. Filtros: `codigo`, `q` (título y descripción), `numeroDocumento`, `creadoDesde`, `creadoHasta`, `activo` |
| GET | `/expedientes/exportar` | `EXPEDIENTES · EXPORTAR · todos` | BR-62, BR-74 | CSV de la lista con los mismos filtros. Registra `expediente.exportar` |
| POST | `/expedientes` | `EXPEDIENTES · CREAR · todos` | BR-70 | Crea: `{ titulo, descripcion? }`. El `codigo` (`EXP-AAAA-NNNNNN`) lo asigna el sistema |
| GET | `/expedientes/:id` | `EXPEDIENTES · VER · todos` | BR-62 | Detalle con `documentos[]` vinculados activos (`documento` resumido + `relacion`); con `incluirDesvinculados=true` agrega los inactivos. Los documentos que el usuario no puede ver (por tipo o por confidencialidad) se omiten y se informa `documentosOcultos: n` |
| PATCH | `/expedientes/:id` | `EXPEDIENTES · EDITAR · todos` | BR-50, BR-70 | Edita `titulo`, `descripcion` y `activo` (`codigo` no se modifica) |
| POST | `/expedientes/:id/documentos` | `EXPEDIENTES · EDITAR · todos` y `SEGUIMIENTO · VER · <tipo>` del documento | BR-62, BR-70 | Vincula: `{ documentoId, relacion }` con `relacion` ∈ `PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`. Si existe un vínculo inactivo con ese documento, se reactiva. Evento `documento_expediente.vincular` |
| PATCH | `/expedientes/:id/documentos/:documentoId` | `EXPEDIENTES · EDITAR · todos` y `SEGUIMIENTO · VER · <tipo>` del documento | BR-70 | Cambia la `relacion` |
| PATCH | `/expedientes/:id/documentos/:documentoId` con `{ "activo": false }` | `EXPEDIENTES · EDITAR · todos` y `SEGUIMIENTO · VER · <tipo>` del documento | BR-50, BR-70 | **Desvincula** el documento del expediente sin borrar la relación (`documento_expediente.activo = false`). Evento `documento_expediente.desactivar` |
| GET | `/expedientes/:id/linea-tiempo` | `EXPEDIENTES · VER · todos` | BR-39, BR-62 | Línea de tiempo combinada de todos los documentos visibles del expediente, con los vínculos y desvínculos |

### 5.10 Tipos, subtipos y campos adicionales

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/tipos-documento` | `TIPOS_CAMPOS · VER` con cualquier alcance (filtra por tipo) | BR-10, BR-11 | Lista. Filtros: `categoria`, `claseValor`, `activo`, `q` |
| POST | `/tipos-documento` | `TIPOS_CAMPOS · CREAR · <categoría>` | BR-10, BR-11, BR-24, BR-63, BR-70 | Crea: `{ categoria, codigo, nombre, descripcion?, confidencialPorDefecto, claseValor? }`. `claseValor` es obligatoria si la categoría es `VALOR` y no se acepta si es `ADMINISTRATIVO` (`422`, BR-24) |
| GET | `/tipos-documento/:id` | `TIPOS_CAMPOS · VER · <tipo>` | — | Detalle |
| PATCH | `/tipos-documento/:id` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-08, BR-10, BR-23, BR-24, BR-63 | Edita `nombre`, `descripcion`, `confidencialPorDefecto` (solo afecta a los registros nuevos), `claseValor` (solo `VALOR`), `activo`. `categoria` y `codigo` son inmutables (`422`) |
| GET | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-15 | Subtipos del tipo |
| POST | `/tipos-documento/:id/subtipos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-15, BR-63 | `{ codigo, nombre }`. Si el tipo no es `VALOR` → `422 REGLA_NEGOCIO` (`BR-15`) |
| PATCH | `/tipos-documento/:id/subtipos/:subtipoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-23, BR-63 | `nombre`, `activo` |
| GET | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · VER · <tipo>` | BR-18 | Campos adicionales ordenados por `orden` (con `activo=todos` incluye los inactivos) |
| POST | `/tipos-documento/:id/campos` | `TIPOS_CAMPOS · CREAR · <tipo>` | BR-18 a BR-20, BR-63 | Crea un campo (§6.6) |
| PATCH | `/tipos-documento/:id/campos/:campoId` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-20 a BR-22, BR-63 | Edita `etiqueta`, `obligatorio`, `orden`, `opciones`, `validacion`, `ayuda`, `activo`. `clave` no se acepta (BR-20). Un campo **nunca se elimina**: se desactiva con `{ "activo": false }`, tenga o no datos (BR-21) |
| PUT | `/tipos-documento/:id/campos/orden` | `TIPOS_CAMPOS · EDITAR · <tipo>` | BR-18, BR-63 | Reordena: `{ "orden": [campoId, …] }` |
| GET | `/tipos-documento/:id/esquema-formulario` | `REGISTRO · CREAR · <tipo>` o `REGISTRO · EDITAR · <tipo>` | BR-08, BR-13 a BR-15, BR-18, BR-19, BR-21, BR-22 | Esquema del **formulario dinámico** del tipo (§6.7) |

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

Validaciones (`422`): al menos una etapa que no sea adicional; `orden` consecutivo desde 1 (las etapas adicionales ocupan su propia posición); área, rol y `camposRequeridos` existentes y activos (`camposRequeridos` admite los nombres de columna de los campos base de BR-20, como `tercero_id`, y las claves de los campos adicionales del tipo); `plazoDiasHabiles` > 0; `umbrales` solo en tipos `VALOR` y apuntando a una etapa con `esAdicional: true`, y toda etapa adicional con su umbral (BR-38). `montoDesde` está en la moneda base y la etapa aplica si `montoMonedaBase >= montoDesde` (BR-38, BR-81).

### 5.12 Catálogos de administración

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/terceros` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | BR-17 | Búsqueda para el selector de proveedor/acreedor. Filtros: `identificacion`, `q` (razón social), `activo` |
| POST | `/terceros` | `ADMINISTRACION · CREAR · VALOR` | BR-17, BR-70 | `{ tipoIdentificacion, identificacion, razonSocial, correo?, telefono? }`. Identificación repetida → `409 RECURSO_DUPLICADO` |
| GET | `/terceros/:id` | `ADMINISTRACION · VER · todos` o `REGISTRO · CREAR · VALOR` | — | Detalle |
| PATCH | `/terceros/:id` | `ADMINISTRACION · EDITAR · todos` | BR-17, BR-50, BR-70 | Edita datos y `activo` |
| GET | `/monedas` | Sesión | BR-16 | Monedas (`codigo`, `nombre`, `esBase`, `activo`) |
| POST | `/monedas` | `ADMINISTRACION · CREAR · todos` | BR-16, BR-70 | `{ codigo, nombre }` con `codigo` ISO 4217 |
| PATCH | `/monedas/:codigo` | `ADMINISTRACION · EDITAR · todos` | BR-50, BR-70 | `nombre`, `activo`. `esBase` es de solo lectura: la moneda base se cambia con el parámetro `moneda_base` (BR-90). La moneda base no se puede desactivar (`422`) |
| GET | `/monedas/:codigo/tipos-cambio` | `ADMINISTRACION · VER · todos` | BR-81 | Historial. Filtros: `fechaDesde`, `fechaHasta` |
| POST | `/monedas/:codigo/tipos-cambio` | `ADMINISTRACION · CREAR · todos` | BR-70, BR-81 | `{ fecha, valor }`: unidades de moneda base por 1 unidad de la moneda. Misma `(moneda, fecha)` → `409` |
| PATCH | `/tipos-cambio/:id` | `ADMINISTRACION · EDITAR · todos` | BR-70, BR-81 | Corrige `valor` |
| GET | `/feriados` | `ADMINISTRACION · VER · todos` | BR-45 | Filtros: `anio`, `activo` |
| POST | `/feriados` | `ADMINISTRACION · CREAR · todos` | BR-45, BR-70 | `{ fecha, descripcion }`. Fecha repetida → `409` |
| PATCH | `/feriados/:id` | `ADMINISTRACION · EDITAR · todos` | BR-45, BR-50, BR-70 | Edita `descripcion` y `activo`. Un feriado inactivo deja de excluirse del cómputo de días hábiles; los vencimientos ya calculados no cambian |
| GET | `/motivos` | Sesión (con `activo=false` o `activo=todos`, `ADMINISTRACION · VER · todos`) | BR-34, BR-35, BR-51 | Catálogo de motivos. Filtros: `tipo` (`RECHAZO`, `DEVOLUCION`, `ANULACION`), `activo`, `q` |
| POST | `/motivos` | `ADMINISTRACION · CREAR · todos` | BR-70 | `{ tipo, codigo, descripcion }`. Mismo `(tipo, codigo)` → `409` |
| PATCH | `/motivos/:id` | `ADMINISTRACION · EDITAR · todos` | BR-50, BR-70 | Edita `descripcion` y `activo`. `tipo` y `codigo` no se modifican, para no alterar la agrupación del SIG |
| GET | `/parametros` | `ADMINISTRACION · VER · todos` | BR-90 | Lista de parámetros: `clave`, `valor`, `descripcion`, `actualizadoEn`, `actualizadoPor` |
| GET | `/parametros/:clave` | `ADMINISTRACION · VER · todos` | BR-90 | Un parámetro. Devuelve `ETag` |
| PATCH | `/parametros/:clave` | `ADMINISTRACION · CONFIGURAR · todos` | BR-63, BR-70, BR-90 | `{ "valor": … }` con `If-Match`. Las claves son fijas (no hay `POST` ni `DELETE`). Validación por clave: `zona_horaria` (zona IANA), `moneda_base` (moneda activa), `semaforo_porcentaje_aviso` (entero 1–99), `pdf_max_mb`, `job_plazos_minutos`, `login_max_intentos` y `login_bloqueo_minutos` (enteros > 0). Evento `parametro.editar` con `entidad_id` = clave |
| GET | `/areas` | Sesión | — | Áreas (árbol con `areaPadreId`, `jefeUsuarioId`) |
| POST | `/areas` | `ADMINISTRACION · CREAR · todos` | BR-70 | `{ codigo, nombre, areaPadreId?, jefeUsuarioId? }` |
| GET | `/areas/:id` | `ADMINISTRACION · VER · todos` | — | Detalle con usuarios del área |
| PATCH | `/areas/:id` | `ADMINISTRACION · EDITAR · todos` | BR-41, BR-47, BR-50, BR-70 | `nombre`, `areaPadreId`, `jefeUsuarioId` (jefatura que reasigna y recibe los avisos de *vencido*), `activo` |

### 5.13 Seguridad: usuarios, roles y permisos

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/usuarios` | `SEGURIDAD · VER · todos` | — | Filtros: `areaId`, `rolId`, `activo`, `bloqueado`, `q` |
| POST | `/usuarios` | `SEGURIDAD · CREAR · todos` | BR-63, BR-64, BR-70 | Crea el usuario en Better Auth (API de servidor) y su perfil `usuario`: `{ correo, nombreCompleto, cargo, areaId, rolIds[] }`. No hay registro público |
| GET | `/usuarios/:id` | `SEGURIDAD · VER · todos` | BR-64 | Detalle con roles, `intentosFallidos` y `bloqueadoHasta` |
| PATCH | `/usuarios/:id` | `SEGURIDAD · EDITAR · todos` | BR-41, BR-50, BR-63, BR-70 | `nombreCompleto`, `cargo`, `areaId`, `activo`. Desactivar revoca sus sesiones y devuelve sus documentos asignados a la bandeja del área (BR-41) |
| POST | `/usuarios/:id/desbloquear` | `SEGURIDAD · EDITAR · todos` | BR-63, BR-64 | Pone `intentosFallidos` en 0 y `bloqueadoHasta` en `null`. Evento `usuario.desbloquear` |
| POST | `/usuarios/:id/restablecer-contrasena` | `SEGURIDAD · EDITAR · todos` | BR-63 | Genera una contraseña temporal que se muestra una sola vez y revoca las sesiones. Evento `usuario.restablecer_contrasena` (sin la contraseña) |
| PUT | `/usuarios/:id/roles` | `SEGURIDAD · CONFIGURAR · todos` | BR-60, BR-63, BR-70 | Reemplaza los roles: `{ "rolIds": [ … ] }` |
| GET | `/roles` | `SEGURIDAD · VER · todos` | — | Roles (`codigo`, `nombre`, `activo`) |
| POST | `/roles` | `SEGURIDAD · CREAR · todos` | BR-63 | Rol personalizado `{ codigo, nombre }` |
| PATCH | `/roles/:id` | `SEGURIDAD · EDITAR · todos` | BR-50, BR-63 | `nombre`, `activo` |
| GET | `/roles/:id/permisos` | `SEGURIDAD · VER · todos` | BR-60 | Permisos del rol; con `activo=todos` incluye los revocados |
| PUT | `/roles/:id/permisos` | `SEGURIDAD · CONFIGURAR · todos` | BR-50, BR-60, BR-61, BR-63, BR-70 | Reemplaza la matriz del rol: `{ "permisos": [ { modulo, accion, categoria?, tipoDocumentoId? } ] }`. Por cada diferencia, un permiso nuevo se inserta (o se reactiva si ya existía inactivo) y uno quitado se **desactiva** (`activo = false`); nunca se borra. La bitácora registra `permiso.otorgar` y `permiso.revocar`. Enviar `categoria` y `tipoDocumentoId` a la vez, o una combinación de módulo, acción y alcance no válida ([06-seguridad-rbac.md §3.1](06-seguridad-rbac.md)) → `422 REGLA_NEGOCIO` (`BR-60`) |
| GET | `/permisos/catalogo` | `SEGURIDAD · VER · todos` | BR-60 | Valores de `modulo` y `accion_permiso` y las combinaciones válidas con sus alcances admitidos, para la pantalla de permisos |

### 5.14 Bitácora (auditoría)

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/auditoria/bitacora` | `AUDITORIA · VER · todos` | BR-71, BR-74 | Consulta. Filtros: `usuarioId`, `entidad`, `entidadId`, `documentoId`, `numeroDocumento`, `accion`, `ocurridoDesde`, `ocurridoHasta`. Orden: `id` (por defecto descendente). Admite `despuesDeId` como cursor |
| GET | `/auditoria/bitacora/:id` | `AUDITORIA · VER · todos` | BR-72 | Evento completo con `antes`, `despues`, `ip`, `userAgent`, `hashAnterior` y `hash` |
| POST | `/auditoria/bitacora/verificaciones` | `AUDITORIA · VERIFICAR · todos` | BR-06, BR-72, BR-73, BR-75 | Verificación de integridad (§6.8). El resultado queda en la bitácora |
| GET | `/auditoria/bitacora/exportar` | `AUDITORIA · EXPORTAR · todos` | BR-74 | CSV (`text/csv; charset=utf-8`, con BOM para Excel) con los mismos filtros de la consulta, transmitido en *streaming*. Columnas: `id, ocurridoEn, usuario, accion, entidad, entidadId, documentoNumero, antes, despues, ip, hash`. Registra el evento `bitacora.exportar` con los filtros usados |
| GET | `/auditoria/sellos` | `AUDITORIA · VER · todos` | BR-75 | Sellos diarios generados: `id`, `generadoEn`, `ultimoBitacoraId`, `ultimoHash`, `enviadoA`. Filtros: `generadoDesde`, `generadoHasta` |
| GET | `/auditoria/sellos/:id` | `AUDITORIA · VER · todos` | BR-75 | Un sello |

No existen `POST`, `PATCH` ni `DELETE` sobre eventos de la bitácora ni sobre los sellos (BR-71): los eventos los inserta la capa de aplicación y los sellos los genera el job diario.

### 5.15 Notificaciones

Cada usuario ve solo las suyas (BR-47).

| Método | Ruta | Permiso | Reglas | Descripción |
| --- | --- | --- | --- | --- |
| GET | `/notificaciones` | Sesión | BR-47 | Filtros: `leida`, `tipo` (`ASIGNADO`, `POR_VENCER`, `VENCIDO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ANULADO`). Cada una trae el documento resumido (`id`, `numero`, `categoria`); si el documento dejó de ser visible para el usuario, se omite |
| GET | `/notificaciones/no-leidas/conteo` | Sesión | — | `{ "datos": { "total": 4 } }` |
| POST | `/notificaciones/:id/leer` | Sesión | — | Marca como leída |
| POST | `/notificaciones/leer-todas` | Sesión | — | Marca todas como leídas |

### 5.16 Indicadores SIG

Todos son de solo lectura, se calculan a partir de documentos, movimientos y bitácora (BR-80) y aceptan los filtros comunes `desde`, `hasta` (fechas), `categoria`, `tipoDocumentoId`, `claseValor`, `areaId` y `agrupacion` (`dia`, `semana`, `mes`). Solo incluyen los tipos que el usuario puede ver por su alcance. Los documentos confidenciales se **cuentan** en los agregados, pero su detalle solo se muestra a quien puede verlos (BR-62). Las definiciones están en [08-indicadores-sig.md](08-indicadores-sig.md).

| Método | Ruta | Permiso | Reglas | Indicador |
| --- | --- | --- | --- | --- |
| GET | `/sig/indicadores/volumen` | `SIG · VER · <categoría/tipo>` | BR-80 | Documentos registrados, finalizados, rechazados y archivados por período |
| GET | `/sig/indicadores/tiempos` | `SIG · VER · <categoría/tipo>` | BR-80, BR-82 | Tiempo promedio y percentil 90 por trámite, por etapa y por área (`movimiento.duracion_etapa_seg`, `movimiento.area_id`) |
| GET | `/sig/indicadores/cumplimiento` | `SIG · VER · <categoría/tipo>` | BR-45, BR-46, BR-80, BR-82 | Porcentaje de acciones dentro de plazo (`movimiento.vencido`) |
| GET | `/sig/indicadores/cuellos-botella` | `SIG · VER · <categoría/tipo>` | BR-46, BR-80 | Etapas y áreas con más documentos *por vencer* / *vencido* y mayor tiempo de espera |
| GET | `/sig/indicadores/carga-trabajo` | `SIG · VER · <categoría/tipo>` | BR-41, BR-80 | Documentos pendientes por área y por usuario asignado |
| GET | `/sig/indicadores/devoluciones-rechazos` | `SIG · VER · <categoría/tipo>` | BR-34, BR-35, BR-80 | Tasa de `DEVOLVER` y `RECHAZAR` sobre el total de acciones, agrupada por `motivo` |
| GET | `/sig/indicadores/montos-en-tramite` | `SIG · VER · VALOR` | BR-24, BR-80, BR-81 | Suma de montos en `EN_TRAMITE` y `DEVUELTO`, en moneda base, por clase de valor, tipo, subtipo y tercero |
| GET | `/sig/indicadores/vencimientos` | `SIG · VER · VALOR` | BR-14, BR-24, BR-80 | Cobros y contratos por tramo de `fechaVencimiento` (vencidos, 0–30, 31–60, 61–90 días) |
| GET | `/sig/indicadores/anulados` | `SIG · VER · <categoría/tipo>` | BR-82 | Contador propio de documentos anulados, por motivo |
| GET | `/sig/indicadores/exportar` | `SIG · EXPORTAR · <categoría/tipo>` | BR-74, BR-80 | CSV de un indicador (`indicador=<nombre>` y los mismos filtros). Registra `sig.exportar` |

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

Proceso (una transacción): valida con el esquema del tipo (campos base BR-13 + adicionales activos BR-18 a BR-22), comprueba que el tipo sea `ADMINISTRATIVO` y esté activo (BR-10, BR-11, BR-23), asigna el número con `secuencia_documento` usando el año en la zona horaria de la organización (BR-01, BR-02, BR-90), guarda el PDF como versión 1 con su SHA-256 (BR-06), fija `areaOrigen` con el área del registrador, deja el estado en `REGISTRADO` (BR-32), inserta el movimiento `REGISTRAR` (BR-39) y el evento `documento.registrar` (BR-70).

**Confidencialidad (BR-08):** si se omite `confidencial`, se toma `confidencialPorDefecto` del tipo. El registrador puede enviar `true` aunque el tipo no lo exija, pero si el tipo es confidencial por defecto y envía `false` → `422 REGLA_NEGOCIO` con `regla: "BR-08"`.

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
    "areaOrigen": { "id": "0193…ar01", "codigo": "REC", "nombre": "Recepción" },
    "estado": "REGISTRADO",
    "flujo": null,
    "etapaActual": null,
    "responsable": null,
    "semaforo": null,
    "adjuntoVigente": { "version": 1, "nombreOriginal": "memo-88.pdf", "tamanoBytes": 482113, "sha256": "9f2c4b…e1" },
    "accionesDisponibles": ["EDITAR", "AGREGAR_ADJUNTO", "ENVIAR", "ANULAR"],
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
  "fechaVencimiento": null,
  "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
  "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] }
}
```

En lugar de `terceroId` se puede enviar `"tercero": { "tipoIdentificacion": "RUC", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." }` para crearlo en la misma transacción, si el usuario tiene `ADMINISTRACION · CREAR · VALOR` (o con alcance *todos*) (BR-17); si no → `403 SIN_PERMISO`. Enviar ambos → `422`.

Validaciones específicas: tipo `VALOR` y activo (BR-10, BR-23); subtipo activo y del tipo elegido (BR-15); `monto` > 0 con máximo 2 decimales y moneda activa (BR-16); tercero activo (BR-17); `fechaVencimiento` opcional, como fecha `AAAA-MM-DD` (BR-14); `remitente`, `destinatario` y `asunto` no se aceptan (BR-14). El registro **no** exige tipo de cambio: si falta, `montoMonedaBase` es `null` y el envío a trámite se rechazará hasta que exista (BR-81).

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
    "monedaCodigo": "USD",
    "montoMonedaBase": "48500.00",
    "tercero": { "id": "0193a8e2-0000-7000-8000-00000000t044", "identificacion": "155-123-456", "razonSocial": "Limpiezas del Istmo, S.A." },
    "fechaVencimiento": null,
    "descripcion": "Servicio de limpieza de oficinas, enero a diciembre de 2027.",
    "datosExtra": { "plazo_entrega": 15, "centro_costo": "ADM-01", "forma_pago": ["TRANSFERENCIA"] },
    "confidencial": false,
    "estado": "REGISTRADO",
    "responsable": null,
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
      "mensaje": "Existe un documento del mismo tipo, tercero, monto y moneda registrado hace 2 días.",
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

El caso de uso `AprobarEtapa` verifica: estado `EN_TRAMITE` (si no, `409`); rol y área de la etapa y, si hay responsable asignado, que sea el usuario (BR-36); que el usuario no haya aprobado la etapa anterior **en la misma pasada** y, en valor, que no sea quien registró el documento (BR-37); validaciones de la etapa: `camposRequeridos`, `requiereAdjunto`, `requiereComentario` (BR-33). Luego pasa a la siguiente etapa que aplique (la etapa adicional se incluye si `montoMonedaBase` es **mayor o igual** al umbral y se salta si no, BR-38) o a `FINALIZADO`, calcula `etapaVenceEn` con días hábiles en la zona horaria de la organización (BR-45), deja `responsable` en `null`, inserta el movimiento (BR-39) con `areaId`, `duracionEtapaSeg` y `vencido`, y genera la notificación `ASIGNADO` a los responsables de la nueva etapa, o `FINALIZADO` al registrador (BR-47).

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
      "responsable": null,
      "etapaIngresoEn": "2026-12-07T15:02:11Z",
      "etapaVenceEn": "2026-12-10T15:02:11Z",
      "semaforo": "EN_TIEMPO",
      "actualizadoEn": "2026-12-07T15:02:11Z"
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
  "motivoId": "0193a8e2-0000-7000-8000-0000000d0004",
  "comentario": "Falta adjuntar el anexo B con las tarifas actualizadas.",
  "etapaDestinoId": "0193a8e2-0000-7000-8000-0000000e0001"
}
```

Verifica: `motivoId` activo y de tipo `DEVOLUCION`, `comentario` no vacío y destino válido (BR-35): `etapaDestinoId` pertenece a la misma versión del flujo, tiene `orden` **menor** que la etapa actual y fue recorrida por el documento (no una etapa adicional saltada), o es `null` para devolver al **registrador**. Desde la etapa 1 solo se acepta `null`. También rol, área y asignación (BR-36).

- **Destino etapa:** el documento queda `DEVUELTO` en esa etapa, `responsable` en `null` (bandeja del área de la etapa), el plazo de la etapa se reinicia (BR-48) y se notifica `DEVUELTO` a sus responsables (BR-47).
- **Destino registrador:** el documento queda `DEVUELTO` con `etapaActual` en `null` y `responsable` = el registrador, aparece en su bandeja de registrados (§5.7) y se le notifica `DEVUELTO`. Al reenviar, entra en la primera etapa que aplique.

**Respuesta `200`**

```json
{
  "datos": {
    "documento": {
      "id": "0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001",
      "numero": "SGD-2026-000123",
      "estado": "DEVUELTO",
      "etapaActual": { "id": "0193a8e2-0000-7000-8000-0000000e0001", "orden": 1, "nombre": "Revisión de área" },
      "responsable": null,
      "etapaIngresoEn": "2026-12-08T10:15:00Z",
      "etapaVenceEn": "2026-12-10T10:15:00Z",
      "semaforo": "EN_TIEMPO"
    },
    "movimiento": {
      "id": "0193…m040",
      "accion": "DEVOLVER",
      "etapa": { "orden": 2, "nombre": "Revisión legal" },
      "area": { "codigo": "LEG", "nombre": "Legal" },
      "etapaDestino": { "orden": 1, "nombre": "Revisión de área" },
      "motivo": { "id": "0193a8e2-0000-7000-8000-0000000d0004", "tipo": "DEVOLUCION", "codigo": "FALTA_ANEXO", "descripcion": "Falta un anexo" },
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
  "mensaje": "Solo se puede devolver a una etapa anterior a la actual o al registrador.",
  "detalles": [ { "campo": "etapaDestinoId", "codigo": "no_permitido", "mensaje": "La etapa 3 no es anterior a la etapa 2." } ],
  "traceId": "01JEX5…" } }
```

### 6.5 Reasignar

```http
POST /api/v1/documentos/valor/0193a8e2-7d01-7b22-8c11-4e6a2d9b0002/acciones/reasignar
Content-Type: application/json

{ "usuarioDestinoId": "0193…u045", "comentario": "Luis está de vacaciones hasta el lunes." }
```

El caso de uso `ReasignarDocumento` verifica (BR-41): estado `EN_TRAMITE`, o `DEVUELTO` a una etapa (si no, `409`); que el usuario sea la jefatura (`area.jefe_usuario_id`) del área de la etapa actual (si no, `403` con `regla: "BR-41"`); que `usuarioDestinoId` esté activo, tenga el rol de la etapa y pertenezca a su área (BR-36), y que no quede impedido por la segregación de funciones en esta pasada (BR-37) (si no, `422 REGLA_NEGOCIO`). Fija `documento.responsable_usuario_id`, inserta el movimiento `REASIGNAR` con `usuarioDestinoId` y **no** reinicia el plazo. Notifica `ASIGNADO` al nuevo responsable (BR-47).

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

Validaciones: `clave` en `snake_case`, única en el tipo y distinta de los nombres de columna de los campos base: `remitente`, `destinatario`, `asunto`, `monto`, `moneda_codigo`, `tercero_id`, `subtipo_documento_id`, `descripcion` y `fecha_vencimiento` (BR-20); `tipoDato` dentro de BR-19; `opciones` obligatorias y no vacías solo para `lista` y `lista_multiple`; `validacion` coherente con el tipo de dato (`min`/`max` en `numero` y `decimal`, `longitudMax`/`regex` en `texto` y `texto_largo`). El cambio queda en la bitácora como `campo.crear` (BR-63).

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

### 6.7 Esquema del formulario dinámico

`GET /api/v1/tipos-documento/:id/esquema-formulario[?documentoId=<uuid>]`

Devuelve todo lo que la SPA necesita para construir el formulario y su esquema Zod (con la función compartida de `packages/shared`). Sin `documentoId` incluye solo campos activos (registro nuevo, BR-21, BR-23). Con `documentoId` (edición) incluye además los campos inactivos que tienen valor en ese documento, marcados `soloLectura: true` (BR-21).

```json
{
  "datos": {
    "tipo": { "id": "0193…b201", "codigo": "OC", "nombre": "Orden de compra", "categoria": "VALOR", "claseValor": "ORDEN_COMPRA", "confidencialPorDefecto": false },
    "camposBase": [
      { "clave": "subtipoDocumentoId", "etiqueta": "Subtipo", "tipoDato": "lista", "obligatorio": true, "regla": "BR-14" },
      { "clave": "monto", "etiqueta": "Monto", "tipoDato": "decimal", "obligatorio": true, "validacion": { "min": 0.01 }, "regla": "BR-16" },
      { "clave": "monedaCodigo", "etiqueta": "Moneda", "tipoDato": "lista", "obligatorio": true, "regla": "BR-16" },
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
    "generadoEn": "2026-12-06T16:41:02Z"
  }
}
```

La respuesta lleva `ETag`; la SPA la cachea con TanStack Query y la invalida cuando cambia un campo. La API vuelve a validar siempre en el servidor con el mismo esquema (BR-22). Si `confidencialPorDefecto` es `true`, la SPA muestra la casilla *Confidencial* marcada y sin opción de desmarcarla al registrar (BR-08).

### 6.8 Verificar la integridad de la bitácora

```http
POST /api/v1/auditoria/bitacora/verificaciones
Content-Type: application/json

{
  "incluirAdjuntos": true,
  "sellos": [ { "ultimoBitacoraId": 151900, "ultimoHash": "a41c…9e" } ]
}
```

Recalcula `SHA-256(hashAnterior ‖ JSON canónico)` desde el primer evento (BR-72, BR-73) y, si `incluirAdjuntos` es `true`, recalcula el SHA-256 de cada PDF del volumen y lo compara con `adjunto.sha256` (BR-06, BR-73). `sellos` es opcional: son los sellos diarios que el auditor conservó fuera del sistema (BR-75); para cada uno se comprueba que el evento `ultimoBitacoraId` exista y tenga ese hash, lo que detecta una cadena truncada o recalculada por completo. Si no se envían, se comparan los de `sello_bitacora`, lo que solo detecta alteraciones parciales. La verificación no modifica datos de negocio, pero inserta el evento `bitacora.verificar` con el resultado (BR-73).

**Respuesta `200` — cadena íntegra**

```json
{
  "datos": {
    "integra": true,
    "eventosVerificados": 152340,
    "ultimoEventoId": 152340,
    "primerEventoInvalido": null,
    "sellos": [ { "ultimoBitacoraId": 151900, "coincide": true } ],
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
    "sellos": [ { "ultimoBitacoraId": 151900, "coincide": false } ],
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
| `TRAMITACION` | `/documentos/{…}/:id/acciones/*` (enviar, aprobar, rechazar, devolver, reenviar, reasignar, archivar, anular), `/bandejas/administrativos`, `/bandejas/valor` |
| `SEGUIMIENTO` | `GET /documentos/{…}`, `GET /documentos/{…}/:id`, `/documentos/{…}/exportar`, `/seguimiento`, `/movimientos`, `/linea-tiempo`, descarga de adjuntos |
| `EXPEDIENTES` | `/expedientes/*` (la acción `VER_CONFIDENCIAL` no tiene ruta propia: amplía la visibilidad en todas las lecturas de documentos, BR-62) |
| `TIPOS_CAMPOS` | `/tipos-documento`, `/subtipos`, `/campos` |
| `ADMINISTRACION` | `/tipos-documento/:id/flujos`, `/flujos/*`, `/terceros`, `/monedas`, `/tipos-cambio`, `/feriados`, `/motivos`, `/parametros`, `/areas` |
| `SEGURIDAD` | `/usuarios`, `/roles`, `/permisos/catalogo` |
| `AUDITORIA` | `/auditoria/bitacora/*`, `/auditoria/sellos` |
| `SIG` | `/sig/indicadores/*` |
| (Sesión) | `/sesion`, `/notificaciones/*`, `/bandejas/resumen`, `GET /monedas`, `GET /areas`, `GET /motivos` (activos) |

## 8. Puntos abiertos

Estos puntos no los cierran [03-reglas-de-negocio.md](03-reglas-de-negocio.md) ni [04-modelo-de-datos.md](04-modelo-de-datos.md). El contrato usa el supuesto indicado hasta que se resuelvan con un PR sobre esos documentos.

| ID | Punto | Supuesto usado aquí |
| --- | --- | --- |
| API-01 | BR-32 no dice **quién envía** un documento a trámite | Quien lo tiene a su cargo en `REGISTRADO` (BR-52), con `TRAMITACION · ENVIAR` |
| API-02 | Al **devolver al registrador** no se define la etapa actual ni el plazo: BR-48 reinicia «el plazo de la etapa en la que entra», pero el registrador no es una etapa | `etapaActual` y `semaforo` quedan en `null` y no corre plazo hasta el reenvío |
| API-03 | Al devolver a una etapa no se define si el documento queda asignado a alguien | `responsable` queda en `null` (bandeja del área); la jefatura puede reasignarlo |
| API-04 | BR-41 no dice si se puede reasignar un documento `DEVUELTO` ni qué pasa si el área **no tiene jefe** | Se reasigna en `EN_TRAMITE` y en `DEVUELTO` a una etapa; solo el jefe del área de la etapa, sin subir al área padre |
| API-05 | BR-41 devuelve a la bandeja del área los documentos del usuario que se desactiva, pero no dice qué pasa con los documentos **devueltos al registrador** si el que se desactiva es él | Se exige resolverlos antes de desactivarlo: el `PATCH` responde `409` mientras tenga documentos devueltos a él como registrador |
| API-06 | El modelo guarda la moneda base dos veces: `moneda.es_base` y el parámetro `moneda_base`. Tampoco se define qué pasa con los tipos de cambio existentes si se cambia la moneda base | El parámetro manda y `es_base` se sincroniza en la misma transacción; cambiar la moneda base no recalcula los tipos de cambio |
| API-07 | BR-75 dice que el sello «se envía a los auditores», pero no define el canal, y `notificacion.tipo` no tiene un valor para sellos | El job guarda el sello y los destinatarios en `enviado_a`; los auditores lo descargan con `GET /auditoria/sellos`. El envío por correo queda fuera del MVP |
| API-08 | BR-81 impide **enviar** sin tipo de cambio, pero no menciona el reenvío si la moneda se cambió durante la devolución | También se exige al reenviar (§5.6) |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acciones de permiso definitivas (`ENVIAR`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `VERIFICAR`); acción `REASIGNAR` y `responsable`; motivos del catálogo en rechazar, devolver y anular; devolución al registrador; catálogos de motivos y parámetros; sellos de bitácora; feriados con `id` y `activo`; desvínculo de expedientes; `fechaVencimiento` y `claseValor`; exportaciones de listados; se eliminan las rutas `DELETE` |
