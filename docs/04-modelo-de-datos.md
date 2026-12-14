---
title: "SGD — Modelo de datos"
version: "0.14"
date: 2026-12-14
---

# Modelo de datos

Este es el modelo lógico para **PostgreSQL**, implementado con **Drizzle ORM**. Los nombres de tablas y columnas van en `snake_case` y en español. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md).

## 1. Convenciones

- **Claves primarias:** `id uuid` (UUID v7, ordenable en el tiempo), salvo en `parametro`, que usa su clave natural.
- **Columnas de auditoría** en toda tabla de negocio: `creado_en timestamptz`, `creado_por uuid → usuario`, `actualizado_en timestamptz`, `actualizado_por uuid → usuario` (BR-04).
- **Sin borrado físico** (BR-50): los catálogos, permisos y relaciones usan `activo boolean`, los documentos usan `estado` y no se usa `deleted_at`.
- **Excepción a las columnas de auditoría:** las tablas de solo inserción (`movimiento`, `bitacora`, `notificacion`, `sello_bitacora`) llevan solo `ocurrido_en`/`creada_en` y el usuario, porque nunca se actualizan.
- **Fechas** en `timestamptz` (UTC). Se presentan y se calculan (año, días hábiles) con la hora de Panamá (`America/Panama`, BR-90).
- **Montos** en `numeric(18,2)`, siempre en **balboas (B/.)** (BR-16). No hay columna de moneda.
- **Sin almacenamiento de archivos:** el PDF solo se usa para extraer datos (BR-06). La base guarda su hash y su nombre, nunca el archivo.
- **Enumeraciones** con `pgEnum` de Drizzle.

## 2. Diagrama entidad-relación

```mermaid
erDiagram
    TIPO_DOCUMENTO ||--o{ SUBTIPO_DOCUMENTO : "tiene (solo VALOR)"
    TIPO_DOCUMENTO ||--o{ CAMPO_DEFINICION : "define"
    TIPO_DOCUMENTO ||--o{ REGLA_EXTRACCION : "extrae del PDF"
    TIPO_DOCUMENTO ||--o{ FLUJO : "versiones"
    FLUJO ||--|{ ETAPA : "ordena"
    FLUJO ||--o{ UMBRAL_MONTO : "agrega etapa"
    ETAPA }o--|| AREA : "en"
    ETAPA }o--|| ROL : "responsable"

    DOCUMENTO }o--|| TIPO_DOCUMENTO : "es de"
    DOCUMENTO }o--o| SUBTIPO_DOCUMENTO : "subtipo"
    DOCUMENTO }o--o| TERCERO : "proveedor/acreedor"
    DOCUMENTO }o--o| FLUJO : "versión usada"
    DOCUMENTO }o--o| ETAPA : "etapa actual"
    DOCUMENTO ||--o{ MOVIMIENTO : "trámite"
    DOCUMENTO }o--o{ EXPEDIENTE : "documento_expediente"

    MOVIMIENTO }o--|| ETAPA : "en"
    MOVIMIENTO }o--|| USUARIO : "hecho por"
    MOVIMIENTO }o--o| MOTIVO : "motivo"
    DOCUMENTO }o--|| AREA : "oficina de origen"
    DOCUMENTO }o--|| AREA : "oficina actual"
    DOCUMENTO }o--o| USUARIO : "responsable"

    USUARIO }o--|| AREA : "pertenece"
    AREA ||--|| USUARIO : "jefe"
    USUARIO }o--o{ ROL : "usuario_rol"
    ROL ||--o{ PERMISO : "otorga"

    BITACORA }o--o| USUARIO : "actor"
```

## 3. Entidades

### 3.1 Catálogos de documento

**`tipo_documento`** (BR-11, BR-23)
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| categoria | enum `categoria_documento` (`ADMINISTRATIVO`, `VALOR`) | BR-10, inmutable |
| codigo | varchar(20) único | p. ej. `MEMO`, `OC` |
| clase_valor | enum `clase_valor` null (`ORDEN_COMPRA`, `COBRO`, `CONTRATO`, `OTRO`) | obligatoria si la categoría es `VALOR` (BR-24) |
| nombre | varchar(120) | |
| descripcion | text | |
| confidencial_por_defecto | boolean | |
| activo | boolean | |
| + auditoría | | |

**`subtipo_documento`** (BR-15): `id`, `tipo_documento_id → tipo_documento` (solo de categoría `VALOR`, validado en el dominio), `codigo`, `nombre`, `activo`, auditoría. Única: `(tipo_documento_id, codigo)`.

**`campo_definicion`**: campos adicionales por tipo (BR-18 a BR-22)
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| tipo_documento_id | uuid FK | |
| clave | varchar(50) | `snake_case`, inmutable, única por tipo, distinta de los campos base (BR-20) |
| etiqueta | varchar(120) | texto visible |
| tipo_dato | enum `tipo_dato_campo` | `texto`, `texto_largo`, `numero`, `decimal`, `fecha`, `booleano`, `lista`, `lista_multiple` (BR-19) |
| obligatorio | boolean | |
| orden | smallint | posición en el formulario |
| opciones | jsonb | `[{valor, etiqueta}]` para las listas |
| validacion | jsonb | `{min, max, longitudMax, regex}` |
| ayuda | varchar(255) | texto de ayuda |
| activo | boolean | BR-21 |
| + auditoría | | |

**`regla_extraccion`** (BR-25): cómo se obtiene del texto del PDF cada campo de un tipo.
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| tipo_documento_id | uuid FK | |
| campo | varchar(50) | nombre de columna de un campo base (BR-20) o clave de un campo adicional |
| metodo | enum `metodo_extraccion` (`ETIQUETA`, `PATRON`) | |
| etiqueta | varchar(120) null | texto que precede al valor, p. ej. `Asunto:` |
| patron | varchar(500) null | expresión regular con un grupo de captura |
| activo | boolean | |
| + auditoría | | |

Única: `(tipo_documento_id, campo)`.

**`tercero`**: proveedores y acreedores (BR-17): `id`, `tipo_identificacion`, `identificacion` (única), `razon_social`, `correo`, `telefono`, `activo`, auditoría.


### 3.2 Documento

**`documento`**: una sola tabla para ambas categorías, con columnas base fijas y los campos adicionales en `jsonb`.

| Columna | Tipo | ADM | VAL | Notas |
| --- | --- | :-: | :-: | --- |
| id | uuid PK | ✔ | ✔ | |
| numero | varchar(16) único | ✔ | ✔ | `SGD-AAAA-NNNNNN` (BR-01 a BR-03) |
| anio | smallint | ✔ | ✔ | para el correlativo |
| correlativo | integer | ✔ | ✔ | única `(anio, correlativo)` |
| categoria | enum | ✔ | ✔ | se copia del tipo, inmutable (BR-12) |
| tipo_documento_id | uuid FK | ✔ | ✔ | |
| subtipo_documento_id | uuid FK null | — | ✔ | BR-15 |
| remitente (de) | varchar(200) null | ✔ | — | BR-13 |
| destinatario (para) | varchar(200) null | ✔ | — | BR-13 |
| asunto | varchar(300) null | ✔ | — | BR-13 |
| monto | numeric(18,2) null | — | ✔ | en B/., > 0 (BR-16) |
| tercero_id | uuid FK null | — | ✔ | proveedor/acreedor (BR-17) |
| fecha_vencimiento | date null | — | ✔ | opcional (BR-14), para cobros y contratos |
| descripcion | text | ✔ | ✔ | |
| datos_extra | jsonb | ✔ | ✔ | `{clave: valor}` validado contra `campo_definicion` |
| confidencial | boolean | ✔ | ✔ | BR-08, BR-62 |
| pdf_origen_nombre | varchar(255) null | ✔ | ✔ | nombre del PDF del que se extrajeron los datos (BR-06) |
| pdf_origen_sha256 | char(64) null | ✔ | ✔ | hash del PDF de origen; el archivo no se guarda (BR-06, BR-07) |
| area_origen_id | uuid FK | ✔ | ✔ | oficina del registrador al registrar; es una foto y no cambia (BR-65, BR-83) |
| area_actual_id | uuid FK null | ✔ | ✔ | oficina donde está el documento: la de la etapa actual, o la de origen si se le devolvió; null en estados terminales |
| responsable_usuario_id | uuid FK null | ✔ | ✔ | usuario asignado (BR-41); null significa que está en la bandeja de la oficina |
| estado | enum `estado_documento` | ✔ | ✔ | `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO`. Nace `EN_TRAMITE` (BR-32) |
| flujo_id | uuid FK null | ✔ | ✔ | versión del flujo con que empezó (BR-31) |
| etapa_actual_id | uuid FK null | ✔ | ✔ | null si está devuelto a la oficina de origen o en un estado terminal |
| oficina_ingreso_en | timestamptz null | ✔ | ✔ | entrada a la oficina actual, base del plazo (BR-45) |
| oficina_vence_en | timestamptz null | ✔ | ✔ | fin del trigésimo día hábil; el job lo recalcula si cambian los feriados (BR-46) |
| semaforo | enum (`EN_TIEMPO`, `POR_VENCER`, `VENCIDO`) null | ✔ | ✔ | lo actualiza el job (BR-47) |
| + auditoría | | ✔ | ✔ | BR-04 |

**Restricciones `CHECK` por categoría** (BR-13, BR-14):
- `ADMINISTRATIVO` ⇒ `remitente`, `destinatario` y `asunto` NOT NULL; `monto`, `tercero_id`, `subtipo_documento_id` y `fecha_vencimiento` NULL.
- `VALOR` ⇒ `subtipo_documento_id`, `monto > 0` y `tercero_id` NOT NULL; `remitente`, `destinatario` y `asunto` NULL.

**Índices:** `(categoria, estado)`, `(tipo_documento_id)`, `(area_actual_id, semaforo)`, `(area_origen_id)`, `(pdf_origen_sha256)`, `(tercero_id)`, `(creado_en)`, GIN sobre `datos_extra` e índices trigrama (GIN con `gin_trgm_ops`) sobre `sgd_normalizar(numero)`, `sgd_normalizar(asunto)`, `sgd_normalizar(descripcion)`, `sgd_normalizar(remitente)` y `sgd_normalizar(destinatario)` para la búsqueda por texto. `sgd_normalizar(texto)` es una función `IMMUTABLE` de la migración `0013` que quita tildes (`unaccent`) y pasa a minúsculas: la búsqueda encuentra el texto en cualquier parte, sin distinguir tildes ni mayúsculas, y usa el índice. Las extensiones `pg_trgm` y `unaccent` las crea la misma migración.

> **Detalles de la implementación:** `documento`, `secuencia_documento`, `movimiento`, `flujo`, `etapa` y `umbral_monto` nacen en la migración `0008`. `sgd_app` puede `SELECT`, `INSERT` y `UPDATE` esas tablas, salvo `movimiento`, que solo admite `SELECT` e `INSERT` (BR-39). Los índices de §3.2 están; los trigrama nacen en la migración `0013`. `notificacion` nace en la migración `0009`: `sgd_app` puede `SELECT` e `INSERT`, y `UPDATE` solo de `leida`.

**`secuencia_documento`** (BR-02): `anio smallint PK`, `ultimo integer`. Se incrementa dentro de la transacción del registro con `INSERT INTO secuencia_documento (anio, ultimo) VALUES ($1, 1) ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_documento.ultimo + 1 RETURNING ultimo`. Así el año nuevo se crea sin carreras, y como un rollback deshace el incremento, no quedan huecos. El año se calcula con la hora de Panamá (BR-90).

**`expediente`**: `id`, `codigo` único, asignado por el sistema (`EXP-AAAA-NNNNNN`, con la secuencia anual `secuencia_expediente`, igual que `secuencia_documento`, BR-95), `titulo`, `descripcion`, `activo`, auditoría.
**`documento_expediente`**: `expediente_id`, `documento_id`, `relacion` (`PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`), `activo` (para desvincular sin borrar, BR-50; volver a vincular reactiva la fila, BR-95), auditoría. PK: `(expediente_id, documento_id)`.

### 3.3 Flujos y trámite

**`flujo`** (BR-30, BR-31): `id`, `tipo_documento_id`, `version smallint`, `vigente boolean` (solo uno vigente por tipo), auditoría. Única: `(tipo_documento_id, version)`.

**`etapa`**: `id`, `flujo_id`, `orden smallint`, `nombre`, `area_id`, `rol_id`, `requiere_comentario boolean`, `campos_requeridos jsonb` (nombres de columna de los campos base, p. ej. `tercero_id`, o claves de campos adicionales), `es_adicional boolean` (etapa que solo aplica si se alcanza un umbral, BR-38). Única: `(flujo_id, orden)`. No hay plazo por etapa: todas las oficinas usan el parámetro `plazo_oficina_dias` (BR-45).

**`umbral_monto`** (BR-38): `id`, `flujo_id`, `monto_desde numeric(18,2)` (en B/.; aplica si `monto >= monto_desde`), `etapa_id` (la etapa adicional, que ocupa su propio `orden`).

**`movimiento`** (BR-39): solo inserción.
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| documento_id | uuid FK | |
| etapa_id | uuid FK null | etapa en la que ocurrió la acción; en `REGISTRAR` es la primera etapa que aplica; null en `ARCHIVAR`, en `ANULAR` y en las acciones sobre un documento devuelto a la oficina de origen |
| area_id | uuid FK null | foto de la oficina donde ocurrió la acción (para el SIG y BR-65) |
| accion | enum `accion_tramite` | `REGISTRAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR` |
| etapa_destino_id | uuid null | en `DEVOLVER`; null si se devuelve a la oficina de origen |
| usuario_destino_id | uuid null | en `REASIGNAR` (BR-41) |
| motivo_id | uuid FK null | obligatorio en `RECHAZAR`, `DEVOLVER` y `ANULAR` |
| estado_anterior / estado_nuevo | enum | |
| comentario | text null | obligatorio en `RECHAZAR`, `DEVOLVER` y `ANULAR` |
| usuario_id | uuid FK | |
| ocurrido_en | timestamptz | |
| duracion_oficina_seg | integer null | tiempo que el documento estuvo en la oficina hasta esta acción, para el SIG |
| vencido | boolean | si la acción ocurrió fuera de plazo |

Índices de `movimiento`: `(documento_id, ocurrido_en)`, `(area_id, accion, ocurrido_en)`, `(usuario_id, ocurrido_en)`.

**`motivo`**: catálogo de motivos (BR-34, BR-35, BR-51): `id`, `tipo` (`RECHAZO`, `DEVOLUCION`, `ANULACION`), `codigo`, `descripcion`, `activo`, auditoría. Permite agrupar los motivos en el SIG.

**`feriado`** (BR-46): mantenimiento de días feriados: `id`, `fecha date` única, `descripcion`, `activo`, auditoría.

**`parametro`** (BR-90; la semilla de la migración `0006` carga los ocho valores por defecto de BR-90): `clave varchar(50) PK` (`zona_horaria`, `plazo_oficina_dias`, `semaforo_porcentaje_aviso`, `pdf_max_mb`, `job_plazos_minutos`, `login_max_intentos`, `login_bloqueo_minutos`, `sig_meta_a_tiempo`), `valor jsonb`, `descripcion`, auditoría. El dominio valida los rangos de BR-90.

### 3.4 Organización y seguridad

**`area`** (oficina): `id`, `codigo`, `nombre`, `area_padre_id null`, `jefe_usuario_id`, `activo`, auditoría. `CHECK (NOT activo OR jefe_usuario_id IS NOT NULL)` (BR-42).

**`usuario`**: perfil de negocio vinculado a la tabla `user` de Better Auth: `id` (= `user.id`), `area_id`, `nombre_completo`, `cargo`, `activo`, `intentos_fallidos smallint`, `bloqueado_hasta timestamptz null` (BR-64), `debe_cambiar_contrasena boolean` (verdadero con una contraseña temporal; docs/06 §2.4), auditoría.
Las tablas **de Better Auth** (`user`, `session`, `account`, `verification`) las genera su CLI para Drizzle y no se modifican a mano.

**`rol`**: `id`, `codigo` (`REGISTRADOR`, `REVISOR`, `APROBADOR`, `CONSULTA`, `GERENCIA`, `ADMIN`, `AUDITOR`, o roles personalizados), `nombre`, `activo`.
**`usuario_rol`**: `usuario_id`, `rol_id`, `activo` (quitar un rol lo desactiva, BR-50), auditoría. PK compuesta.

**`permiso`** (BR-60):
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| rol_id | uuid FK | |
| modulo | enum `modulo` | `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO`, `EXPEDIENTES`, `TIPOS_CAMPOS`, `ADMINISTRACION`, `SEGURIDAD`, `AUDITORIA`, `SIG` |
| accion | enum `accion_permiso` | `VER`, `VER_CONFIDENCIAL`, `CREAR`, `EDITAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `EXPORTAR`, `VERIFICAR`, `CONFIGURAR` |
| categoria | enum null | alcance por categoría |
| tipo_documento_id | uuid null FK | alcance por tipo (más específico); apunta a `tipo_documento` desde #18 |
| alcance_oficina | enum `alcance_oficina` (`TODAS`, `PROPIA`) | `PROPIA` limita a los datos de la oficina del usuario (BR-65) |
| activo | boolean | para revocar sin borrar (BR-50) |

Si `categoria` y `tipo_documento_id` son ambos null, el alcance es *todos*. `CHECK (categoria IS NULL OR tipo_documento_id IS NULL)` (BR-60). Única: `UNIQUE NULLS NOT DISTINCT (rol_id, modulo, accion, categoria, tipo_documento_id)` (PostgreSQL 15 o superior).

**`notificacion`** (BR-48, BR-75): `id`, `usuario_id`, `documento_id`, `tipo` (`ASIGNADO`, `POR_VENCER`, `VENCIDO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ANULADO`, `SELLO_BITACORA`, `CONFIG_FLUJO`), `documento_id` null para los avisos que no son de un documento, `sello_id` (solo `SELLO_BITACORA`), `etapa_id` (solo `CONFIG_FLUJO`, con un índice único por usuario y etapa para no repetir el aviso), `leida boolean`, `creada_en`.

### 3.5 Bitácora

**`bitacora`** (BR-70 a BR-74): solo inserción. `sgd_app` solo tiene `SELECT` e `INSERT` por columnas, sin la columna `id` (y `USAGE` en su secuencia), y un *trigger* rechaza `UPDATE`, `DELETE` y `TRUNCATE` aunque los intente el dueño. `usuario_id` y `documento_id` no tienen clave foránea: el evento sobrevive a lo que describe.
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | bigserial PK | orden estricto de la cadena |
| ocurrido_en | timestamptz | |
| usuario_id | uuid null | null si el evento es del sistema (job) |
| accion | varchar(50) | p. ej. `documento.registrar`, `campo.desactivar`, `permiso.otorgar` |
| entidad | varchar(50) | tabla o agregado |
| entidad_id | varchar(64) | uuid o clave natural (p. ej. `plazo_oficina_dias`) |
| documento_id | uuid null | para filtrar por documento |
| antes | jsonb null | |
| despues | jsonb null | |
| ip | inet null | |
| user_agent | varchar(255) null | |
| hash_anterior | char(64) | `'0'*64` en el primer evento; **`UNIQUE`**, para que la cadena no se pueda bifurcar |
| hash | char(64) | `SHA-256(hash_anterior ‖ JSON canónico del evento)`, en hexadecimal |

Para que la cadena sea consistente cuando hay escrituras concurrentes, la inserción toma un `pg_advisory_xact_lock` antes de leer el último hash. La transacción es `READ COMMITTED` y el candado dura hasta el `COMMIT`, así que el evento se registra al final. La cadena se recorre por `id` ascendente; los `id` pueden tener huecos (una transacción deshecha consume el número).

#### Contenido canónico

La verificación de integridad (#25) debe **reutilizar** `contenidoCanonico` y `calcularHash` (`apps/api/src/dominio/bitacora/cadena.ts`) y no escribir otra serialización.

- `hash` = SHA-256, en hexadecimal, de los bytes UTF-8 de `hash_anterior` seguido del texto canónico.
- El texto es JSON sin espacios, escapado como `JSON.stringify`, con las claves **ordenadas en todos los niveles por unidades de código UTF-16** (`Array.prototype.sort()` sin comparador, nunca según el idioma).
- Campos del primer nivel, en este orden: `accion`, `antes`, `despues`, `documento_id`, `entidad`, `entidad_id`, `ip`, `ocurrido_en`, `user_agent`, `usuario_id`. No incluye `id`, `hash_anterior` ni `hash`. Un valor ausente es `null`.

Los valores se normalizan **antes** de sellar y se guardan tal como se sellaron:

| Campo | Normalización |
| --- | --- |
| `ocurrido_en` | Del reloj de la aplicación (nunca `DEFAULT now()`), en ISO 8601 UTC con milisegundos: `2026-12-10T15:04:05.000Z` |
| `usuario_id`, `documento_id` | UUID en minúsculas |
| `accion`, `entidad`, `entidad_id` | Sin el carácter NUL; cada sustituto UTF-16 suelto se cambia por `U+FFFD` |
| `ip` | Forma canónica, sin puerto, corchetes ni zona; si no es una IP válida, `null`. Al verificar se lee la columna `inet` directamente, no con `ip::text`, que agrega la máscara (`/32`) |
| `user_agent` | Misma limpieza que los textos y recortado a 255 caracteres (puntos de código) |
| `antes`, `despues` | Solo un objeto, un arreglo o `null` (un texto, número o booleano suelto se rechaza). Se pasan por `JSON.stringify` y `JSON.parse`, y las claves y textos de todos los niveles se limpian como los demás textos |

**`sello_bitacora`** (BR-75, migración `0011`, solo inserción con trigger como la bitácora): `id`, `generado_en`, `ultimo_bitacora_id`, `ultimo_hash`, `notificados` (jsonb con los usuarios avisados). Es el registro de los sellos diarios de las 23:59, hora de Panamá, que los auditores descargan y guardan fuera del sistema.

## 4. Decisión: columnas base fijas + `jsonb` para los campos adicionales

Las alternativas eran un modelo **EAV puro** (una fila por valor) y una **tabla por tipo**. Se eligió:

- **Columnas fijas** para los campos base de cada categoría. Así se pueden aplicar restricciones `CHECK`, índices y consultas del SIG directas (monto, tercero, asunto).
- **`datos_extra jsonb`** para los campos que define el administrador. Se valida en la capa de aplicación con un esquema Zod que se genera dinámicamente a partir de `campo_definicion`, y se indexa con GIN.

**Resultado:** agregar un campo no requiere migraciones (outcome: *sin cambios de código*), y se evitan los joins costosos del modelo EAV.

## 5. Notas para Drizzle

- Esquema en `apps/api/src/infraestructura/db/schema/*.ts`, un archivo por agregado. Las migraciones se generan con `drizzle-kit generate` y se versionan en git.
- La extracción de PDF corre en memoria dentro de la API (infraestructura `ExtractorPdf`): lee el texto, aplica `regla_extraccion` y devuelve los valores propuestos. El archivo se descarta al terminar la petición.
- Los esquemas Zod derivados (`drizzle-zod`) viven en `packages/shared` y se reutilizan en el frontend.
- Las restricciones `CHECK`, el trigger que impide modificar la bitácora y los índices GIN o de texto se agregan como SQL dentro de la migración.

## Historial

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Motivos, parámetros, sello de bitácora, reasignación, clase de valor |
| 0.3 | 2026-12-08 | Sin `adjunto`, `moneda` ni `tipo_cambio`; montos en B/.; hash del PDF de origen y `regla_extraccion`; el documento nace `EN_TRAMITE`; plazo por oficina (parámetro) en lugar de por etapa; `area_actual_id`; `permiso.alcance_oficina`; `usuario_rol.activo`; jefe obligatorio por oficina |
| 0.4 | 2026-12-10 | Bitácora (§3.5, issue #34): privilegios y *trigger* de solo inserción, sin claves foráneas, `UNIQUE (hash_anterior)` y definición del contenido canónico que se sella |
| 0.5 | 2026-12-13 | `area`, `tercero` y la clave foránea `usuario.area_id` (issue #17); `usuario.debe_cambiar_contrasena` marca la contraseña temporal |
| 0.6 | 2026-12-13 | `tipo_documento`, `subtipo_documento` y `campo_definicion` (issue #18); `permiso.tipo_documento_id` pasa a ser clave foránea; `CHECK` que exige clase de valor solo en los tipos `VALOR`; sin `DELETE` para el rol de la aplicación (BR-21) |
| 0.7 | 2026-12-13 | `motivo`, `feriado` y `parametro` (issue #29), con la semilla de los parámetros por defecto; `motivo` único por `(tipo, codigo)`; sin `DELETE` para el rol de la aplicación |
| 0.8 | 2026-12-13 | `documento`, `secuencia_documento`, `movimiento`, `flujo`, `etapa` y `umbral_monto` (issue #19), con las restricciones `CHECK` por categoría, el índice GIN de `datos_extra` y `movimiento` solo con `SELECT` e `INSERT` para `sgd_app` |
| 0.9 | 2026-12-13 | `notificacion` (issue #22), de solo inserción salvo la columna `leida`, con el tipo `tipo_notificacion` y el índice `(usuario_id, leida, creada_en)` |
| 0.10 | 2026-12-13 | `notificacion.etapa_id` y el índice único `notificacion_config_flujo` (migración `0010`, issue #23) |
| 0.11 | 2026-12-13 | `sello_bitacora` y `notificacion.sello_id` (migración `0011`, issue #25) |
| 0.12 | 2026-12-13 | `expediente`, `documento_expediente`, `secuencia_expediente` y el tipo `relacion_expediente` (migración `0012`, issue #30); `sgd_app` no tiene `DELETE` sobre ellas |
| 0.13 | 2026-12-14 | Documentación al día ([13](13-plan-de-mejora.md) fase 2): la nota de §3.2 deja de remitir a issues cerrados y marca como pendiente el índice de texto |
| 0.14 | 2026-12-14 | §3.2: índices trigrama con `sgd_normalizar` (sin tildes ni mayúsculas) en lugar del índice `to_tsvector` que nunca se creó ([13](13-plan-de-mejora.md) fase 5) |
