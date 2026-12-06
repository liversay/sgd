---
title: "SGD — Modelo de datos"
version: "0.2"
date: 2026-12-06
---

# Modelo de datos

Este es el modelo lógico para **PostgreSQL**, implementado con **Drizzle ORM**. Los nombres de tablas y columnas van en `snake_case` y en español. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md).

## 1. Convenciones

- **Claves primarias:** `id uuid` (UUID v7, ordenable en el tiempo), salvo en los catálogos pequeños con clave natural (`moneda.codigo`).
- **Columnas de auditoría** en toda tabla de negocio: `creado_en timestamptz`, `creado_por uuid → usuario`, `actualizado_en timestamptz`, `actualizado_por uuid → usuario` (BR-04).
- **Sin borrado físico** (BR-50): los catálogos, permisos y relaciones usan `activo boolean`, los documentos usan `estado` y no se usa `deleted_at`.
- **Excepción a las columnas de auditoría:** las tablas de solo inserción (`movimiento`, `bitacora`, `notificacion`, `sello_bitacora`) llevan solo `ocurrido_en`/`creada_en` y el usuario, porque nunca se actualizan.
- **Fechas** en `timestamptz` (UTC). Los **montos** en `numeric(18,2)`.
- **Enumeraciones** con `pgEnum` de Drizzle.

## 2. Diagrama entidad-relación

```mermaid
erDiagram
    TIPO_DOCUMENTO ||--o{ SUBTIPO_DOCUMENTO : "tiene (solo VALOR)"
    TIPO_DOCUMENTO ||--o{ CAMPO_DEFINICION : "define"
    TIPO_DOCUMENTO ||--o{ FLUJO : "versiones"
    FLUJO ||--|{ ETAPA : "ordena"
    FLUJO ||--o{ UMBRAL_MONTO : "agrega etapa"
    ETAPA }o--|| AREA : "en"
    ETAPA }o--|| ROL : "responsable"

    DOCUMENTO }o--|| TIPO_DOCUMENTO : "es de"
    DOCUMENTO }o--o| SUBTIPO_DOCUMENTO : "subtipo"
    DOCUMENTO }o--o| TERCERO : "proveedor/acreedor"
    DOCUMENTO }o--o| MONEDA : "moneda"
    DOCUMENTO }o--o| FLUJO : "versión usada"
    DOCUMENTO }o--o| ETAPA : "etapa actual"
    DOCUMENTO ||--o{ ADJUNTO : "PDF (versiones)"
    DOCUMENTO ||--o{ MOVIMIENTO : "trámite"
    DOCUMENTO }o--o{ EXPEDIENTE : "documento_expediente"

    MOVIMIENTO }o--|| ETAPA : "en"
    MOVIMIENTO }o--|| USUARIO : "hecho por"
    MOVIMIENTO }o--o| MOTIVO : "motivo"
    DOCUMENTO }o--|| AREA : "área de origen"
    DOCUMENTO }o--o| USUARIO : "responsable"

    USUARIO }o--|| AREA : "pertenece"
    USUARIO }o--o{ ROL : "usuario_rol"
    ROL ||--o{ PERMISO : "otorga"

    BITACORA }o--o| USUARIO : "actor"
    MONEDA ||--o{ TIPO_CAMBIO : "cotiza"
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

**`tercero`**: proveedores y acreedores (BR-17): `id`, `tipo_identificacion`, `identificacion` (única), `razon_social`, `correo`, `telefono`, `activo`, auditoría.

**`moneda`**: `codigo char(3)` PK (ISO 4217), `nombre`, `es_base boolean` (solo una), `activo`.
**`tipo_cambio`** (BR-81): `id`, `moneda_codigo`, `fecha`, `valor numeric(18,6)` (unidades de moneda base por 1 unidad de la moneda), auditoría. Única: `(moneda_codigo, fecha)`.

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
| monto | numeric(18,2) null | — | ✔ | > 0 (BR-16) |
| moneda_codigo | char(3) null | — | ✔ | |
| tercero_id | uuid FK null | — | ✔ | proveedor/acreedor (BR-17) |
| fecha_vencimiento | date null | — | ✔ | opcional (BR-14), para cobros y contratos |
| descripcion | text | ✔ | ✔ | |
| datos_extra | jsonb | ✔ | ✔ | `{clave: valor}` validado contra `campo_definicion` |
| confidencial | boolean | ✔ | ✔ | BR-08, BR-62 |
| area_origen_id | uuid FK | ✔ | ✔ | área del registrador al registrar; es una foto de ese momento y no cambia, para el SIG |
| responsable_usuario_id | uuid FK null | ✔ | ✔ | usuario asignado a la etapa actual o a cargo en `DEVUELTO` (BR-35, BR-41) |
| estado | enum `estado_documento` | ✔ | ✔ | `REGISTRADO`, `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO` |
| flujo_id | uuid FK null | ✔ | ✔ | versión del flujo con que empezó (BR-31) |
| etapa_actual_id | uuid FK null | ✔ | ✔ | |
| etapa_ingreso_en | timestamptz null | ✔ | ✔ | base del semáforo (BR-45) |
| etapa_vence_en | timestamptz null | ✔ | ✔ | se calcula al entrar en la etapa |
| semaforo | enum (`EN_TIEMPO`, `POR_VENCER`, `VENCIDO`) null | ✔ | ✔ | lo actualiza el job (BR-46) |
| motivo_anulacion | text null | ✔ | ✔ | BR-51 |
| + auditoría | | ✔ | ✔ | BR-04 |

**Restricciones `CHECK` por categoría** (BR-13, BR-14):
- `ADMINISTRATIVO` ⇒ `remitente`, `destinatario` y `asunto` NOT NULL; `monto`, `moneda_codigo`, `tercero_id`, `subtipo_documento_id` y `fecha_vencimiento` NULL.
- `VALOR` ⇒ `subtipo_documento_id`, `monto > 0`, `moneda_codigo` y `tercero_id` NOT NULL; `remitente`, `destinatario` y `asunto` NULL.

**Índices:** `(categoria, estado)`, `(tipo_documento_id)`, `(etapa_actual_id, semaforo)`, `(tercero_id)`, `(creado_en)`, GIN sobre `datos_extra` y un índice de texto (`to_tsvector('spanish', asunto || descripcion)`) para la búsqueda.

**`secuencia_documento`** (BR-02): `anio smallint PK`, `ultimo integer`. Se incrementa dentro de la transacción del registro con `INSERT INTO secuencia_documento (anio, ultimo) VALUES ($1, 1) ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_documento.ultimo + 1 RETURNING ultimo`. Así el año nuevo se crea sin carreras, y como un rollback deshace el incremento, no quedan huecos. El año se calcula con la zona horaria de la organización (BR-90).

**`adjunto`** (BR-06): `id`, `documento_id`, `version smallint`, `nombre_original`, `ruta_almacenamiento` (relativa al volumen de PDF), `tamano_bytes`, `sha256 char(64)`, `mime`, auditoría. Única: `(documento_id, version)`.

**`expediente`**: `id`, `codigo` único, asignado por el sistema (`EXP-AAAA-NNNNNN`, con su propia secuencia), `titulo`, `descripcion`, `activo`, auditoría.
**`documento_expediente`**: `expediente_id`, `documento_id`, `relacion` (`PRINCIPAL`, `ANEXO`, `RESPUESTA`, `REFERENCIA`), `activo` (para desvincular sin borrar, BR-50), auditoría. PK: `(expediente_id, documento_id)`.

### 3.3 Flujos y trámite

**`flujo`** (BR-30, BR-31): `id`, `tipo_documento_id`, `version smallint`, `vigente boolean` (solo uno vigente por tipo), auditoría. Única: `(tipo_documento_id, version)`.

**`etapa`**: `id`, `flujo_id`, `orden smallint`, `nombre`, `area_id`, `rol_id`, `plazo_dias_habiles smallint`, `requiere_adjunto boolean`, `requiere_comentario boolean`, `campos_requeridos jsonb` (nombres de columna de los campos base, p. ej. `tercero_id`, o claves de campos adicionales), `es_adicional boolean` (etapa que solo aplica si se alcanza un umbral, BR-38). Única: `(flujo_id, orden)`.

**`umbral_monto`** (BR-38): `id`, `flujo_id`, `monto_desde numeric(18,2)` (en moneda base; aplica si `monto_base >= monto_desde`), `etapa_id` (la etapa adicional, que ocupa su propio `orden`).

**`movimiento`** (BR-39): solo inserción.
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| documento_id | uuid FK | |
| etapa_id | uuid FK null | null en `REGISTRAR`, `ARCHIVAR` y `ANULAR` |
| area_id | uuid FK null | foto del área de la etapa en ese momento (para el SIG) |
| accion | enum `accion_tramite` | `REGISTRAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR` |
| etapa_destino_id | uuid null | en `DEVOLVER`; null si se devuelve al registrador |
| usuario_destino_id | uuid null | en `REASIGNAR` (BR-41) |
| motivo_id | uuid FK null | obligatorio en `RECHAZAR`, `DEVOLVER` y `ANULAR` |
| estado_anterior / estado_nuevo | enum | |
| comentario | text null | obligatorio en `RECHAZAR`, `DEVOLVER` y `ANULAR` |
| usuario_id | uuid FK | |
| ocurrido_en | timestamptz | |
| duracion_etapa_seg | integer null | tiempo en la etapa, para el SIG |
| vencido | boolean | si la acción ocurrió fuera de plazo |

Índices de `movimiento`: `(documento_id, ocurrido_en)`, `(area_id, accion, ocurrido_en)`, `(usuario_id, ocurrido_en)`.

**`motivo`**: catálogo de motivos (BR-34, BR-35, BR-51): `id`, `tipo` (`RECHAZO`, `DEVOLUCION`, `ANULACION`), `codigo`, `descripcion`, `activo`, auditoría. Permite agrupar los motivos en el SIG.

**`feriado`**: `id`, `fecha date` única, `descripcion`, `activo`, auditoría.

**`parametro`** (BR-90): `clave varchar(50) PK` (`zona_horaria`, `moneda_base`, `semaforo_porcentaje_aviso`, `pdf_max_mb`, `job_plazos_minutos`, `login_max_intentos`, `login_bloqueo_minutos`), `valor jsonb`, `descripcion`, auditoría.

### 3.4 Organización y seguridad

**`area`**: `id`, `codigo`, `nombre`, `area_padre_id null`, `jefe_usuario_id null`, `activo`, auditoría.

**`usuario`**: perfil de negocio vinculado a la tabla `user` de Better Auth: `id` (= `user.id`), `area_id`, `nombre_completo`, `cargo`, `activo`, `intentos_fallidos smallint`, `bloqueado_hasta timestamptz null` (BR-64), auditoría.
Las tablas **de Better Auth** (`user`, `session`, `account`, `verification`) las genera su CLI para Drizzle y no se modifican a mano.

**`rol`**: `id`, `codigo` (`REGISTRADOR`, `REVISOR`, `APROBADOR`, `CONSULTA`, `GERENCIA`, `ADMIN`, `AUDITOR`, o roles personalizados), `nombre`, `activo`.
**`usuario_rol`**: `usuario_id`, `rol_id`. PK compuesta.

**`permiso`** (BR-60):
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | uuid PK | |
| rol_id | uuid FK | |
| modulo | enum `modulo` | `REGISTRO`, `TRAMITACION`, `SEGUIMIENTO`, `EXPEDIENTES`, `TIPOS_CAMPOS`, `ADMINISTRACION`, `SEGURIDAD`, `AUDITORIA`, `SIG` |
| accion | enum `accion_permiso` | `VER`, `VER_CONFIDENCIAL`, `CREAR`, `EDITAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`, `EXPORTAR`, `VERIFICAR`, `CONFIGURAR` |
| categoria | enum null | alcance por categoría |
| tipo_documento_id | uuid null | alcance por tipo (más específico) |
| activo | boolean | para revocar sin borrar (BR-50) |

Si `categoria` y `tipo_documento_id` son ambos null, el alcance es *todos*. `CHECK (categoria IS NULL OR tipo_documento_id IS NULL)` (BR-60). Única: `UNIQUE NULLS NOT DISTINCT (rol_id, modulo, accion, categoria, tipo_documento_id)` (PostgreSQL 15 o superior).

**`notificacion`** (BR-47): `id`, `usuario_id`, `documento_id`, `tipo` (`ASIGNADO`, `POR_VENCER`, `VENCIDO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ANULADO`), `leida boolean`, `creada_en`.

### 3.5 Bitácora

**`bitacora`** (BR-70 a BR-74): solo inserción, con permisos de BD que impiden `UPDATE` y `DELETE`.
| Columna | Tipo | Notas |
| --- | --- | --- |
| id | bigserial PK | orden estricto de la cadena |
| ocurrido_en | timestamptz | |
| usuario_id | uuid null | null si el evento es del sistema (job) |
| accion | varchar(50) | p. ej. `documento.registrar`, `campo.desactivar`, `permiso.otorgar` |
| entidad | varchar(50) | tabla o agregado |
| entidad_id | varchar(64) | uuid o clave natural (p. ej. `USD`, `zona_horaria`) |
| documento_id | uuid null | para filtrar por documento |
| antes | jsonb null | |
| despues | jsonb null | |
| ip | inet null | |
| user_agent | varchar(255) null | |
| hash_anterior | char(64) | `'0'*64` en el primer evento |
| hash | char(64) | `SHA-256(hash_anterior ‖ JSON canónico del evento)` |

Para que la cadena sea consistente cuando hay escrituras concurrentes, la inserción toma un `pg_advisory_xact_lock` antes de leer el último hash.

**`sello_bitacora`** (BR-75): `id`, `generado_en`, `ultimo_bitacora_id`, `ultimo_hash`, `enviado_a` (jsonb). Es el registro de los anclajes diarios que se envían fuera del sistema.

## 4. Decisión: columnas base fijas + `jsonb` para los campos adicionales

Las alternativas eran un modelo **EAV puro** (una fila por valor) y una **tabla por tipo**. Se eligió:

- **Columnas fijas** para los campos base de cada categoría. Así se pueden aplicar restricciones `CHECK`, índices y consultas del SIG directas (monto, tercero, asunto).
- **`datos_extra jsonb`** para los campos que define el administrador. Se valida en la capa de aplicación con un esquema Zod que se genera dinámicamente a partir de `campo_definicion`, y se indexa con GIN.

**Resultado:** agregar un campo no requiere migraciones (outcome: *sin cambios de código*), y se evitan los joins costosos del modelo EAV.

## 5. Notas para Drizzle

- Esquema en `apps/api/src/infraestructura/db/schema/*.ts`, un archivo por agregado. Las migraciones se generan con `drizzle-kit generate` y se versionan en git.
- Los esquemas Zod derivados (`drizzle-zod`) viven en `packages/shared` y se reutilizan en el frontend.
- Las restricciones `CHECK`, el trigger que impide modificar la bitácora y los índices GIN o de texto se agregan como SQL dentro de la migración.
