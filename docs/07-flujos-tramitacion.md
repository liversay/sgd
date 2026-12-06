---
title: "SGD — Flujos de tramitación"
version: "0.2"
date: 2026-12-06
---

# Flujos de tramitación

Este documento describe cómo un documento recorre el flujo de su tipo: estados, acciones, validaciones, bandejas, plazos y casos borde. Las reglas citadas (`BR-xx`) están en [03-reglas-de-negocio.md](03-reglas-de-negocio.md) y las tablas y enumeraciones en [04-modelo-de-datos.md](04-modelo-de-datos.md). Cuando una regla no cubre un caso, el texto lo indica como **propuesta** y lo remite a la sección [11. Puntos abiertos](#11-puntos-abiertos).

## 1. Conceptos

| Concepto | Definición | Dónde vive |
| --- | --- | --- |
| **Flujo** | Recorrido que sigue todo documento de un tipo: etapas ordenadas 1..n. Cada tipo tiene **un flujo vigente** (BR-30) | `flujo` (`tipo_documento_id`, `version`, `vigente`) |
| **Versión de flujo** | Cada modificación de un flujo crea una versión nueva. El documento queda ligado a la versión con la que empezó y termina con ella (BR-31) | `flujo.version`; `documento.flujo_id` |
| **Etapa** | Paso del flujo. Indica área, rol responsable, plazo en días hábiles y validaciones: campos requeridos, adjunto requerido y comentario requerido (BR-30) | `etapa` (`orden`, `area_id`, `rol_id`, `plazo_dias_habiles`, `requiere_adjunto`, `requiere_comentario`, `campos_requeridos`, `es_adicional`) |
| **Umbral de monto** | Monto en moneda base a partir del cual (inclusive) un documento de valor pasa por una etapa adicional de aprobación (BR-38) | `umbral_monto` (`flujo_id`, `monto_desde`, `etapa_id`) |
| **Movimiento** | Registro inmutable de cada acción de tramitación: etapa, área, acción, usuario, motivo, comentario, fecha y hora (BR-39) | `movimiento` (enum `accion_tramite`; `area_id`, `motivo_id`, `etapa_destino_id`, `usuario_destino_id`) |
| **Motivo** | Entrada del catálogo de motivos que exigen rechazar, devolver y anular (BR-34, BR-35, BR-51) | `motivo` (`tipo`: `RECHAZO`, `DEVOLUCION`, `ANULACION`); `movimiento.motivo_id` |
| **Responsable asignado** | Usuario concreto al que la jefatura asigna el documento en una etapa de su área, o persona a cargo de un documento `DEVUELTO` (BR-35, BR-41) | `documento.responsable_usuario_id` |
| **Pasada** | Recorrido del flujo que empieza con `ENVIAR` o con `REENVIAR` y avanza por las etapas siguientes. Una devolución cierra la pasada y el reenvío abre una nueva (BR-35, BR-37) | Se deriva de la secuencia de `movimiento` |
| **Bandeja** | Vista de trabajo de un usuario con los documentos que le corresponden, separada por categoría (BR-10) | Consulta sobre `documento`, `etapa` y `movimiento` |

**Responsable de una etapa.** Por defecto la etapa no se asigna a una persona, sino a la combinación **rol + área**: puede actuar cualquier usuario activo que tenga el `rol_id` de la etapa, pertenezca a su `area_id` y tenga el permiso correspondiente (BR-36, BR-60). En ese caso la bandeja de la etapa es compartida. Si la jefatura **asignó** el documento a un usuario (`documento.responsable_usuario_id` no nulo), solo ese usuario puede actuar (BR-36, BR-41). La asignación vale para la etapa en que se hizo: cuando el documento cambia de etapa, `responsable_usuario_id` vuelve a `null` y el documento entra en la bandeja compartida de la nueva etapa.

**Etapas aplicables.** Una etapa con `es_adicional = false` se aplica siempre. Una etapa con `es_adicional = true` se aplica solo si el monto del documento, convertido a moneda base (BR-81), es **mayor o igual** al `monto_desde` del `umbral_monto` que la referencia (`monto_base >= monto_desde`, BR-38). La etapa adicional ocupa su propia posición (`orden`) y, cuando no aplica, se salta. Las etapas adicionales nunca se aplican a documentos `ADMINISTRATIVO`. La aplicabilidad se evalúa al enviar y se vuelve a evaluar al reenviar. En adelante, «etapa siguiente» y «etapa anterior» se refieren siempre a etapas **aplicables**, en el orden de `etapa.orden`.

## 2. Estados y acciones

Estados (`estado_documento`): `REGISTRADO`, `EN_TRAMITE`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO`, `ARCHIVADO`, `ANULADO`.
Acciones (`accion_tramite`): `REGISTRAR`, `ENVIAR`, `APROBAR`, `RECHAZAR`, `DEVOLVER`, `REENVIAR`, `REASIGNAR`, `ARCHIVAR`, `ANULAR`.

```mermaid
stateDiagram-v2
    [*] --> REGISTRADO : REGISTRAR
    REGISTRADO --> EN_TRAMITE : ENVIAR (primera etapa aplicable)
    EN_TRAMITE --> EN_TRAMITE : APROBAR (hay etapa siguiente aplicable)
    EN_TRAMITE --> EN_TRAMITE : REASIGNAR (jefatura del área)
    EN_TRAMITE --> FINALIZADO : APROBAR (última etapa aplicable)
    EN_TRAMITE --> RECHAZADO : RECHAZAR (motivo + comentario)
    EN_TRAMITE --> DEVUELTO : DEVOLVER (etapa anterior o registrador)
    DEVUELTO --> DEVUELTO : REASIGNAR (jefatura del área)
    DEVUELTO --> EN_TRAMITE : REENVIAR (entra en la etapa de destino)
    FINALIZADO --> ARCHIVADO : ARCHIVAR (con permiso)
    REGISTRADO --> ANULADO : ANULAR (motivo + comentario)
    EN_TRAMITE --> ANULADO : ANULAR (motivo + comentario)
    DEVUELTO --> ANULADO : ANULAR (motivo + comentario)
    RECHAZADO --> [*]
    ARCHIVADO --> [*]
    ANULADO --> [*]
```

- `RECHAZADO`, `ARCHIVADO` y `ANULADO` son **terminales** (BR-34, BR-40): no admiten ninguna acción más.
- `FINALIZADO` no es terminal: solo puede pasar a `ARCHIVADO` (BR-40). **No se puede anular** (BR-51).
- `REASIGNAR` no cambia el estado ni la etapa: solo cambia `documento.responsable_usuario_id` (BR-41).
- Durante `EN_TRAMITE`, y en `DEVUELTO` cuando el destino es una etapa, el documento tiene `etapa_actual_id`, `etapa_ingreso_en`, `etapa_vence_en` y `semaforo`. En `REGISTRADO` y en los estados de cierre esos campos quedan en `null`. Para el documento devuelto al registrador ver la sección 4.3 y PA-02.

## 3. Tabla de transiciones

Todas las acciones se ejecutan en **una sola transacción** que actualiza el documento, inserta el `movimiento` (BR-39) y el evento de `bitacora` con su hash encadenado (BR-70, BR-72). Las notificaciones se generan después del commit (ver [02-arquitectura.md §4](02-arquitectura.md)). Cada movimiento guarda `area_id` como foto del área de su etapa en ese momento; en `REGISTRAR`, `ARCHIVAR` y `ANULAR` `etapa_id` es `null`. «Plazo nuevo» significa: `etapa_ingreso_en = ahora`, `etapa_vence_en` calculado según la sección 8 y `semaforo = EN_TIEMPO`.

Los permisos se escriben `MÓDULO · ACCIÓN`. Los de las acciones `ENVIAR`, `REENVIAR`, `REASIGNAR` y `ARCHIVAR` existen en `accion_permiso`, pero las reglas no fijan su módulo; este documento usa `TRAMITACION`, igual que `ANULAR` (PA-01).

| # | Estado origen | Acción | Precondiciones y validaciones | Estado destino | Quién puede ejecutarla | Efectos | BR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | — | `REGISTRAR` | Campos base de la categoría (en `VALOR`, `fecha_vencimiento` es opcional) y campos adicionales obligatorios del tipo; tipo (y subtipo) activos; PDF válido si se carga | `REGISTRADO` | Usuario con `REGISTRO · CREAR` sobre la categoría o el tipo | Número `SGD-AAAA-NNNNNN`; `area_origen_id` = área del registrador; movimiento `REGISTRAR` (`etapa_id` null); bitácora `documento.registrar`; posible advertencia de duplicado en bitácora | BR-01 a BR-08, BR-13 a BR-17, BR-23, BR-32 |
| T2 | `REGISTRADO` | `ENVIAR` | El tipo tiene un flujo vigente; en `VALOR` con moneda distinta de la base, existe un `tipo_cambio` de esa moneda con `fecha` igual o anterior a la fecha de registro | `EN_TRAMITE` (primera etapa aplicable) | Usuario con `TRAMITACION · ENVIAR` sobre el tipo o la categoría (PA-01) | Se fija `flujo_id` = versión vigente; se evalúa el umbral; `etapa_actual_id` = primera etapa aplicable; plazo nuevo; movimiento `ENVIAR` con esa etapa; bitácora; notificación `ASIGNADO` a los responsables de la etapa | BR-23, BR-30, BR-31, BR-32, BR-38, BR-45, BR-47, BR-81 |
| T3 | `EN_TRAMITE` | `APROBAR` (hay etapa siguiente aplicable) | Validaciones de la etapa actual: `campos_requeridos` con valor, adjunto si `requiere_adjunto`, comentario si `requiere_comentario`; segregación de funciones | `EN_TRAMITE` (etapa siguiente) | Responsable de la etapa actual (rol + área, o el usuario asignado) con `TRAMITACION · APROBAR` sobre el tipo o la categoría; no puede ser quien aprobó la etapa anterior en la misma pasada ni, en `VALOR`, quien registró el documento | `etapa_actual_id` = siguiente etapa aplicable (puede ser la adicional por umbral); `responsable_usuario_id = null`; plazo nuevo; movimiento `APROBAR` con `duracion_etapa_seg` y `vencido`; bitácora; `ASIGNADO` a los responsables de la nueva etapa | BR-33, BR-36, BR-37, BR-38, BR-39, BR-45, BR-47 |
| T4 | `EN_TRAMITE` | `APROBAR` (última etapa aplicable) | Igual que T3 | `FINALIZADO` | Igual que T3 | `etapa_actual_id`, `responsable_usuario_id`, plazo y `semaforo` en `null`; movimiento `APROBAR`; bitácora; notificación `FINALIZADO` al registrador | BR-33, BR-36, BR-37, BR-39, BR-47 |
| T5 | `EN_TRAMITE` | `RECHAZAR` | Motivo del catálogo (`motivo.tipo = RECHAZO`) y comentario obligatorios | `RECHAZADO` (terminal) | Responsable de la etapa actual con `TRAMITACION · RECHAZAR` | Cierra el trámite; `etapa_actual_id`, `responsable_usuario_id`, plazo y `semaforo` en `null`; movimiento `RECHAZAR` con `motivo_id` y comentario; bitácora; notificación `RECHAZADO` al registrador | BR-34, BR-36, BR-39, BR-40, BR-47 |
| T6 | `EN_TRAMITE` | `DEVOLVER` | Motivo del catálogo (`motivo.tipo = DEVOLUCION`) y comentario obligatorios; destino: una etapa aplicable **anterior** a la actual o el **registrador**; desde la primera etapa aplicable el registrador es el único destino posible | `DEVUELTO` | Responsable de la etapa actual con `TRAMITACION · DEVOLVER` | Destino etapa: `etapa_actual_id` = etapa destino, `responsable_usuario_id = null`, **plazo nuevo** en la etapa destino. Destino registrador: `responsable_usuario_id` = registrador (`creado_por`), sin etapa ni plazo (propuesta, PA-02). Movimiento `DEVOLVER` con `motivo_id`, comentario y `etapa_destino_id` (null si va al registrador); bitácora; notificación `DEVUELTO` a quien queda a cargo | BR-35, BR-36, BR-39, BR-45, BR-47, BR-48 |
| T7 | `DEVUELTO` | `REENVIAR` | Correcciones hechas (edición permitida en `DEVUELTO`, BR-52); campos obligatorios de la categoría y el tipo; en `VALOR`, tipo de cambio disponible para la moneda (PA-07). No se aplican las validaciones de etapa ni BR-37: reenviar no es aprobar | `EN_TRAMITE` (etapa de destino) | Quien quedó a cargo: los responsables de la etapa destino (o el usuario asignado), o el registrador si el destino era él; con `TRAMITACION · REENVIAR` (PA-01) | Se reevalúa el umbral con el monto vigente; `etapa_actual_id` = etapa destino (o la primera etapa aplicable, si el destino era el registrador); `responsable_usuario_id = null`; **plazo nuevo**; empieza una pasada nueva; movimiento `REENVIAR`; bitácora; `ASIGNADO` a los responsables de la etapa | BR-35, BR-36, BR-37, BR-38, BR-47, BR-48, BR-52, BR-81 |
| T8 | `EN_TRAMITE`, `DEVUELTO` (con etapa) | `REASIGNAR` | El usuario de destino está activo, tiene el `rol_id` de la etapa actual y pertenece a su `area_id`; es distinto del asignado actual | Sin cambio | Jefatura del área de la etapa actual (`area.jefe_usuario_id`) con `TRAMITACION · REASIGNAR` (PA-01, PA-04) | `responsable_usuario_id` = usuario de destino; **el plazo no se reinicia**; movimiento `REASIGNAR` con `usuario_destino_id`; bitácora; notificación `ASIGNADO` al usuario de destino | BR-36, BR-37, BR-39, BR-41, BR-47 |
| T9 | `FINALIZADO` | `ARCHIVAR` | Ninguna adicional | `ARCHIVADO` (terminal) | Usuario con `TRAMITACION · ARCHIVAR` sobre el tipo o la categoría (PA-01) | Movimiento `ARCHIVAR` (`etapa_id` null); bitácora | BR-39, BR-40 |
| T10 | `REGISTRADO`, `EN_TRAMITE`, `DEVUELTO` | `ANULAR` | Motivo del catálogo (`motivo.tipo = ANULACION`) y comentario obligatorios | `ANULADO` (terminal) | Usuario con `TRAMITACION · ANULAR` con el alcance de la categoría o el tipo del documento | Guarda `motivo_anulacion` (PA-08); conserva el número; `etapa_actual_id`, `responsable_usuario_id`, plazo y `semaforo` en `null`; movimiento `ANULAR` (`etapa_id` null) con `motivo_id` y comentario; bitácora; notificación `ANULADO` al registrador | BR-03, BR-47, BR-50, BR-51 |

Una acción solicitada desde un estado que no aparece en la columna *Estado origen* (por ejemplo, anular un documento `FINALIZADO`) se rechaza con un error de transición inválida y no genera movimiento.

## 4. Detalle de las acciones

### 4.1 Aprobar

1. Se verifica que el documento esté `EN_TRAMITE` y que el usuario sea responsable de la etapa actual: el usuario asignado si lo hay, o si no, un usuario con el rol y el área de la etapa (BR-36).
2. **Validaciones de la etapa** (BR-33):
   - cada clave de `campos_requeridos` (campo base o adicional) tiene valor;
   - si `requiere_adjunto`, el documento tiene al menos un `adjunto`;
   - si `requiere_comentario`, la acción trae comentario.
3. **Segregación de funciones** (BR-37, ver sección 9).
4. Se calcula la **siguiente etapa aplicable** de la versión del flujo del documento (`documento.flujo_id`), considerando los umbrales (BR-38).
5. Si existe, el documento pasa a ella con plazo nuevo y sin usuario asignado (T3). Si no existe, pasa a `FINALIZADO` y se avisa al registrador (T4).
6. El movimiento guarda `area_id`, `duracion_etapa_seg` (desde `etapa_ingreso_en`) y `vencido = ahora > etapa_vence_en`, datos que usa el SIG.

### 4.2 Rechazar

Exige un **motivo del catálogo** (`motivo.tipo = RECHAZO`) más un **comentario** (BR-34), que se guardan en `movimiento.motivo_id` y `movimiento.comentario`. El trámite se cierra y el documento queda en `RECHAZADO`, estado terminal: no se puede reenviar ni reabrir. Si el asunto debe tramitarse otra vez, se registra un **documento nuevo**, que puede asociarse al mismo expediente con la relación `REFERENCIA`. Se avisa al registrador con `RECHAZADO` (BR-47). Rechazar no está sujeto a BR-37.

### 4.3 Devolver

1. Exige un **motivo del catálogo** (`motivo.tipo = DEVOLUCION`) y un **comentario** (BR-35).
2. **Elección del destino.** La interfaz ofrece las etapas aplicables con `orden` menor al de la etapa actual y el **registrador**. Por defecto propone la etapa inmediatamente anterior. En la primera etapa aplicable el único destino posible es el registrador.
3. **Destino etapa.** El documento queda en `DEVUELTO` con `etapa_actual_id` = etapa destino y `responsable_usuario_id = null`: queda a cargo de los responsables (rol + área) de esa etapa, y la jefatura puede asignarlo (T8). El movimiento registra `etapa_id` (origen) y `etapa_destino_id` (destino).
4. **Destino registrador.** El documento queda en `DEVUELTO` a cargo del registrador (`responsable_usuario_id = documento.creado_por`) y el movimiento lleva `etapa_destino_id = null`. Como el registrador no ocupa una etapa, **se propone** dejar `etapa_actual_id`, plazo y `semaforo` en `null` mientras el documento está con él (PA-02).
5. **Reinicio del plazo** (BR-48), cuando el destino es una etapa: `etapa_ingreso_en = ahora` y `etapa_vence_en` se calcula con el `plazo_dias_habiles` **completo** de la etapa destino, sin descontar el tiempo que el documento estuvo antes en ella. El `semaforo` vuelve a `EN_TIEMPO`.
6. Se notifica con tipo `DEVUELTO` a quien queda a cargo (BR-47).

### 4.4 Reenviar

Mientras está `DEVUELTO`, quien quedó a cargo puede **editar** los datos del documento y agregar adjuntos (BR-52; cada edición queda en la bitácora con antes y después). Al reenviar:

1. Se verifican los campos obligatorios de la categoría y el tipo. **No** se aplican las validaciones de la etapa (BR-33) ni la segregación de funciones (BR-37): reenviar no cuenta como aprobación.
2. Como el monto pudo cambiar, la aplicabilidad de las etapas adicionales se **reevalúa** con el monto vigente convertido a moneda base (BR-38, BR-81).
3. El documento vuelve a `EN_TRAMITE` **en la etapa de destino** (o en la primera etapa aplicable, si el destino era el registrador), con plazo nuevo (BR-48) y sin usuario asignado.
4. Empieza una **pasada nueva**: desde esa etapa el documento recorre de nuevo todas las etapas siguientes aplicables, aunque ya las hubiera aprobado antes de la devolución (BR-35).

### 4.5 Reasignar

La jefatura del área de la etapa actual asigna o reasigna el documento a un usuario concreto (BR-41), por ausencias, por carga de trabajo o porque BR-37 impide aprobar a los demás responsables.

- Solo sobre documentos `EN_TRAMITE` o `DEVUELTO` que estén en una etapa de su área.
- El usuario de destino debe estar activo, tener el rol de la etapa y pertenecer a su área (BR-36).
- Se actualiza `documento.responsable_usuario_id`; desde ese momento solo él puede actuar sobre la etapa (BR-36).
- Genera un movimiento `REASIGNAR` con `usuario_destino_id`, y el aviso `ASIGNADO` al nuevo responsable (BR-47).
- **No reinicia el plazo**: `etapa_ingreso_en`, `etapa_vence_en` y `semaforo` no cambian (BR-41).

### 4.6 Archivar

Solo desde `FINALIZADO` (BR-40). Es una acción **manual** que ejecuta un usuario con el permiso de archivar. Es un cierre administrativo: el documento deja de aparecer en las bandejas operativas y queda disponible en la consulta de expedientes. No modifica datos y no se notifica. El movimiento `ARCHIVAR` no tiene etapa (`etapa_id` null).

### 4.7 Anular

- Solo en `REGISTRADO`, `EN_TRAMITE` o `DEVUELTO`; nunca en `FINALIZADO` ni en un estado terminal (BR-51).
- Exige `TRAMITACION · ANULAR` con el alcance de la categoría o el tipo del documento, un **motivo del catálogo** (`motivo.tipo = ANULACION`) y un **comentario** (BR-51). El motivo se guarda en `movimiento.motivo_id` y el comentario en `movimiento.comentario`; `documento.motivo_anulacion` se completa como se indica en PA-08.
- El documento **no se borra** y conserva su número (BR-03, BR-50). Sus movimientos y adjuntos se mantienen.
- Si estaba `EN_TRAMITE` o `DEVUELTO`, sale de las bandejas y el job deja de recalcular su semáforo.
- Se avisa al registrador con `ANULADO` (BR-47).
- Los documentos anulados se excluyen de los indicadores de tiempos y cumplimiento del SIG y se informan en un contador propio (BR-82).

## 5. Configuración y versionado de flujos

### 5.1 Configuración

El administrador configura el flujo de cada tipo desde el módulo `ADMINISTRACION`, con el permiso `ADMINISTRACION · CONFIGURAR`, sin cambios de código. Por cada etapa define: `orden`, `nombre`, `area_id`, `rol_id`, `plazo_dias_habiles`, `requiere_adjunto`, `requiere_comentario`, `campos_requeridos` y `es_adicional` (BR-30). En los tipos `VALOR` define además los `umbral_monto` (BR-38).

Validaciones al guardar una versión (consistencia de la configuración):

- hay al menos una etapa, y los `orden` son 1..n sin repetirse (única `(flujo_id, orden)`); cada etapa adicional ocupa su propio `orden`;
- `plazo_dias_habiles` ≥ 1;
- el área y el rol de cada etapa están activos;
- las claves de `campos_requeridos` existen como campo base de la categoría o como `campo_definicion` activo del tipo;
- cada `umbral_monto.etapa_id` apunta a una etapa del **mismo** flujo con `es_adicional = true`, y cada etapa adicional tiene un umbral;
- no se definen umbrales ni etapas adicionales en tipos `ADMINISTRATIVO`;
- **propuesta:** advertir si alguna etapa no tiene ningún usuario activo con su rol en su área (ver sección 10.2).

### 5.2 Versionado (BR-31)

- Un flujo **no se edita en el lugar**. Guardar cambios crea un registro `flujo` con `version = n + 1` y copia de sus etapas y umbrales; en la misma transacción la versión nueva pasa a `vigente = true` y la anterior a `false`. Solo hay una vigente por tipo.
- El cambio queda en la bitácora con el antes y el después (BR-63, BR-70).
- `documento.flujo_id` se fija al **enviar** (T2). Por eso un documento `REGISTRADO` usa la versión vigente en el momento del envío, y un documento ya enviado termina con su versión aunque se publiquen otras (sección 10.3).
- Las versiones anteriores no se borran (BR-50): siguen siendo necesarias para los documentos que las usan y para la línea de tiempo.

### 5.3 Ejemplo: flujo de un tipo administrativo (Memorando, `MEMO`)

Flujo `MEMO`, versión 1. Sin umbrales.

| Orden | Nombre | Área | Rol | Plazo (días hábiles) | Validaciones |
| --- | --- | --- | --- | --- | --- |
| 1 | Revisión del área destinataria | Área destinataria (p. ej. Recursos Humanos) | `REVISOR` | 3 | `campos_requeridos`: `asunto`, `destinatario` |
| 2 | Visto bueno de jefatura | Recursos Humanos | `APROBADOR` | 2 | `requiere_comentario` |

Recorrido normal: `REGISTRADO` → `ENVIAR` → etapa 1 → `APROBAR` → etapa 2 → `APROBAR` → `FINALIZADO` → `ARCHIVAR` → `ARCHIVADO`.

### 5.4 Ejemplo: flujo de un tipo de valor (Orden de compra, `OC`)

Tipo `OC` con `clase_valor = ORDEN_COMPRA` (BR-24). Flujo `OC`, versión 1. Moneda base del ejemplo: USD.

| Orden | Nombre | Área | Rol | Plazo (días hábiles) | Validaciones | `es_adicional` |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Revisión de compras | Compras | `REVISOR` | 2 | `campos_requeridos`: `tercero_id`, `monto`, `centro_costo` (campo adicional) | no |
| 2 | Aprobación de jefatura de Compras | Compras | `APROBADOR` | 2 | `requiere_comentario` | no |
| 3 | Control presupuestario | Finanzas | `REVISOR` | 3 | `requiere_adjunto` (cotización o proforma) | no |
| 4 | Aprobación de Gerencia | Gerencia General | `APROBADOR` | 2 | `requiere_comentario` | **sí** |

Umbral: `umbral_monto { monto_desde: 10000.00, etapa_id: <etapa 4> }`. La etapa 4 aplica si `monto_base >= 10000.00`.

- Una OC de **USD 4 500** no alcanza el umbral: la etapa 4 se salta, recorre las etapas 1, 2 y 3 y al aprobar la etapa 3 pasa a `FINALIZADO`.
- Una OC de **USD 10 000,00** cumple el umbral (es igual): al aprobar la etapa 3 pasa a la etapa 4 (Gerencia).
- Una OC de **USD 18 000** supera el umbral: al aprobar la etapa 3 pasa a la etapa 4 y finaliza cuando Gerencia aprueba.
- Una OC en otra moneda se convierte a USD con el tipo de cambio vigente a la **fecha de registro** (el último `tipo_cambio` con `fecha` igual o anterior; `valor` = USD por unidad de la moneda) antes de compararla con el umbral. Si no hay ningún tipo de cambio para esa moneda, la OC no se puede enviar (BR-81).
- Si Finanzas devuelve a la etapa 1 una OC de USD 18 000 y en la corrección el monto baja a USD 9 000, al reenviar se reevalúa el umbral: la OC recorre de nuevo las etapas 1, 2 y 3 y la etapa 4 se salta (BR-35, BR-38).

## 6. Secuencia: orden de compra que alcanza el umbral

```mermaid
sequenceDiagram
    autonumber
    actor REG as Registrador (Compras)
    actor REV as Revisor (Compras)
    actor JEF as Aprobador (jefe de Compras)
    actor FIN as Revisor (Finanzas)
    actor GER as Aprobador (Gerencia General)
    participant API as SGD (API + casos de uso)
    participant DB as PostgreSQL (documento, movimiento, bitacora)

    REG->>API: POST registrar OC (monto USD 18 000, proveedor, centro_costo)
    API->>DB: número SGD-2026-000123, estado REGISTRADO, area_origen_id, movimiento REGISTRAR, bitácora
    API-->>REG: 201 Creado
    REG->>API: ENVIAR
    API->>API: tipo de cambio disponible (BR-81) y umbral 18 000 >= 10 000 (BR-38)
    API->>DB: flujo_id = OC v1, etapa 1, plazo nuevo, movimiento ENVIAR, bitácora
    API-->>REV: notificación ASIGNADO
    REV->>API: APROBAR (etapa 1)
    API->>API: valida campos requeridos (BR-33) y rol + área (BR-36)
    API->>DB: etapa 2, plazo nuevo, movimiento APROBAR, bitácora
    API-->>JEF: notificación ASIGNADO
    JEF->>API: APROBAR (etapa 2) con comentario
    API->>API: BR-37 - JEF no aprobó la etapa 1 en esta pasada ni registró la OC
    API->>DB: etapa 3, plazo nuevo, movimiento APROBAR, bitácora
    API-->>FIN: notificación ASIGNADO
    FIN->>API: APROBAR (etapa 3) con cotización adjunta
    API->>API: siguiente etapa aplicable - 18 000 >= 10 000 (BR-38) activa la etapa 4
    API->>DB: etapa 4 (adicional), plazo nuevo, movimiento APROBAR, bitácora
    API-->>GER: notificación ASIGNADO
    GER->>API: APROBAR (etapa 4) con comentario
    API->>API: BR-37 y validaciones, no quedan etapas aplicables
    API->>DB: estado FINALIZADO, movimiento APROBAR, bitácora
    API-->>GER: 200 OK (documento actualizado)
    API-->>REG: notificación FINALIZADO
```

## 7. Bandejas

Las bandejas están **separadas por categoría** (BR-10): el menú *Administrativos* y el menú *De valor* tienen cada uno su propia bandeja con las mismas pestañas. Para ver una bandeja se necesita `TRAMITACION · VER` sobre la categoría (o sobre los tipos que se mostrarán). Un documento **confidencial** aparece solo a quienes participan o participaron en su flujo (el registrador, los responsables de las etapas recorridas y de la actual, y los asignados) o tienen `EXPEDIENTES · VER_CONFIDENCIAL` (BR-62).

«A cargo del usuario» significa:
- si `documento.responsable_usuario_id` no es nulo, el usuario es ese responsable (BR-41, o el registrador en una devolución dirigida a él, BR-35);
- si es nulo, `etapa_actual_id` apunta a una etapa cuyo `rol_id` está entre los roles del usuario y cuyo `area_id` es el área del usuario (BR-36).

| Pestaña | Qué muestra | Orden |
| --- | --- | --- |
| **Pendientes** | Documentos `EN_TRAMITE` a cargo del usuario, con cualquier semáforo, y los documentos `REGISTRADO` que el usuario registró y aún no envía | 1) semáforo (`VENCIDO`, `POR_VENCER`, `EN_TIEMPO`); 2) `etapa_vence_en` ascendente; los `REGISTRADO` al final por `creado_en` |
| **Por vencer** | Subconjunto de Pendientes y Devueltos con `semaforo = POR_VENCER` | `etapa_vence_en` ascendente (el más próximo a vencer primero) |
| **Vencidos** | Subconjunto de Pendientes y Devueltos con `semaforo = VENCIDO` | `etapa_vence_en` ascendente (el más atrasado primero) |
| **Devueltos** | Documentos `DEVUELTO` a cargo del usuario (en una etapa o como registrador), con el motivo y el comentario de la devolución a la vista | 1) semáforo; 2) `etapa_vence_en` ascendente; las devoluciones al registrador al final por fecha de devolución |
| **Enviados** | Documentos sobre los que el usuario registró un movimiento `ENVIAR`, `APROBAR`, `REENVIAR`, `DEVOLVER`, `RECHAZAR` o `REASIGNAR`, con su estado, etapa y semáforo actuales. Solo lectura | Fecha del último movimiento del usuario (`ocurrido_en`) descendente |

La jefatura de un área tiene además la vista **Documentos del área**: los `EN_TRAMITE` y `DEVUELTO` en etapas de su área, con su responsable asignado (si lo hay), desde donde ejecuta `REASIGNAR` (BR-41).

Cada pestaña muestra su contador y las columnas número, tipo, asunto (administrativos) o proveedor y monto (de valor), etapa, responsable asignado, días en la etapa y semáforo. Las listas son paginadas y se apoyan en el índice `(etapa_actual_id, semaforo)`. Después de cada acción, TanStack Query invalida las bandejas ([02-arquitectura.md §4](02-arquitectura.md)).

## 8. Plazos y semáforo

### 8.1 Cálculo en días hábiles

- El plazo de cada etapa se cuenta en **días hábiles** desde que el documento entra en ella. Se excluyen sábados, domingos y los feriados activos de la tabla `feriado` (BR-45). El cálculo lo hace el puerto `CalendarioHabil`.
- **Zona horaria:** los límites de cada día se calculan en la zona horaria de la organización (parámetro `zona_horaria`, por defecto `America/Panama`, BR-90), aunque las fechas se guardan en UTC.
- **Convención de conteo:** el día de ingreso no cuenta. Si el documento entra el día *D*, el plazo de *N* días vence al **final del N-ésimo día hábil posterior a D** (BR-45). Ese instante se guarda en `etapa_vence_en`.
- **Días hábiles transcurridos:** cantidad de días hábiles completos desde el ingreso.
- **Umbral de aviso:** `floor(N × %)` días hábiles, con el porcentaje del parámetro `semaforo_porcentaje_aviso` (75 por defecto, BR-46, BR-90).
- **Semáforo** (BR-46): `EN_TIEMPO` mientras los días transcurridos son menores que el umbral; `POR_VENCER` desde el umbral hasta `etapa_vence_en`; `VENCIDO` después de `etapa_vence_en`.
- **Reinicio** (BR-48): devolver a una etapa y reenviar dan plazo nuevo en la etapa en la que entra el documento. Reasignar no lo reinicia (BR-41).

### 8.2 Ejemplo numérico

Etapa con plazo de **8 días hábiles**, porcentaje de aviso 75. Umbral = `floor(8 × 0,75)` = 6. Feriado configurado: martes 8 de diciembre de 2026.

| Fecha | Día | Día hábil n.º | Semáforo |
| --- | --- | --- | --- |
| Lun 7 dic, 10:00 | Ingreso a la etapa | — (no cuenta) | `EN_TIEMPO` |
| Mar 8 dic | Feriado | — | `EN_TIEMPO` |
| Mié 9 a mié 16 dic | Hábiles (sin el fin de semana 12–13) | 1 a 6 | `EN_TIEMPO` (transcurridos 0 a 5) |
| Jue 17 dic, 00:00 | Se completan 6 días (umbral) | 7 | `POR_VENCER` |
| Vie 18 dic, 23:59:59 | `etapa_vence_en` | 8 | `POR_VENCER` |
| Sáb 19 dic, 00:00 | Plazo superado | — | `VENCIDO` |

Todas las horas son de la zona horaria de la organización.

**Devolución con reinicio (BR-48).** Si el jueves 17 a las 15:00 el documento se devuelve a una etapa de plazo 3, el plazo empieza de nuevo: hábiles vie 18 (1), lun 21 (2) y mar 22 (3). `etapa_vence_en` = mar 22 dic 23:59:59; umbral = `floor(3 × 0,75)` = 2, así que pasa a `POR_VENCER` el mar 22 a las 00:00. Si el documento se reenvía el lunes 21, el plazo de esa etapa vuelve a empezar desde el lunes 21.

### 8.3 Job periódico

Un job programado dentro del proceso de la API ([02-arquitectura.md §5](02-arquitectura.md)), cada **15 minutos** (parámetro `job_plazos_minutos`, BR-90):

1. Toma un *advisory lock* para no ejecutarse dos veces al mismo tiempo.
2. Recorre los documentos `EN_TRAMITE` y `DEVUELTO` que tienen etapa y recalcula su `semaforo` con `etapa_ingreso_en`, `etapa_vence_en` y el calendario (BR-46).
3. Solo cuando el semáforo **cambia**:
   - actualiza `documento.semaforo` y registra el cambio en la bitácora con `usuario_id = null`, por ser un evento del sistema (BR-70);
   - pasa a `POR_VENCER`: crea una `notificacion` de tipo `POR_VENCER` para el responsable: el usuario asignado o, si no hay, cada usuario activo del área con el rol de la etapa (BR-47);
   - pasa a `VENCIDO`: crea una `notificacion` de tipo `VENCIDO` para el responsable y para la jefatura del área de la etapa (`area.jefe_usuario_id`); si el área no tiene jefe, para la jefatura del área padre (`area_padre_id`) (BR-47).
4. Es **idempotente**: como solo actúa ante un cambio de semáforo, una ejecución repetida no duplica avisos. Al cambiar de etapa o reiniciarse el plazo, el semáforo vuelve a `EN_TIEMPO` y los avisos pueden volver a generarse para la nueva estancia en la etapa.

Las notificaciones `ASIGNADO`, `DEVUELTO`, `FINALIZADO`, `RECHAZADO` y `ANULADO` no las genera el job: se generan al ejecutar la acción (BR-47). Como el job corre cada 15 minutos, un cambio de semáforo puede mostrarse con hasta 15 minutos de retraso; la pantalla de seguimiento puede calcularlo al vuelo para mostrar el valor exacto.

## 9. Segregación de funciones (BR-37)

1. **Misma pasada.** Una pasada empieza con `ENVIAR` o `REENVIAR` y termina con la siguiente devolución o con el cierre. Al aprobar la etapa *k*, se busca el movimiento `APROBAR` de la etapa aplicable inmediatamente anterior **dentro de la pasada actual**; si lo hizo el mismo usuario, la acción se rechaza. En la primera etapa de una pasada no hay aprobación anterior que comparar. Las etapas adicionales que no aplican no cuentan, así que en una OC bajo el umbral la etapa 3 es la última y no se compara con la 4.
2. **Registrador de un documento de valor.** En `VALOR`, quien registró el documento (`documento.creado_por`) no puede aprobarlo en **ninguna** etapa ni en ninguna pasada.
3. **Reenviar no es aprobar.** Un movimiento `REENVIAR` no cuenta como aprobación: quien reenvía puede aprobar después la etapa en que entra el documento, salvo que lo impida la regla 2.
4. **Historial.** La verificación usa los movimientos del documento, incluidos los de usuarios hoy desactivados.
5. **Interfaz.** Si la regla impide aprobar, la bandeja sigue mostrando el documento al usuario (es responsable de la etapa), pero el botón *Aprobar* aparece deshabilitado con el motivo; puede rechazar o devolver, porque BR-37 solo restringe la aprobación.
6. **Sin usuario habilitado.** Si ningún responsable disponible puede aprobar, la jefatura del área asigna el documento a un usuario habilitado con `REASIGNAR` (BR-37, BR-41).

## 10. Casos borde

### 10.1 Usuario desactivado con documentos pendientes

- Los documentos **asignados** al usuario (`responsable_usuario_id`) vuelven a la bandeja compartida del área: `responsable_usuario_id = null` (BR-41). El cambio queda en la bitácora; no reinicia el plazo.
- Los documentos sin asignar siguen en la bandeja compartida de los demás usuarios activos con el rol de la etapa en su área.
- Un usuario desactivado no inicia sesión, no recibe notificaciones nuevas y no se considera responsable. Sus movimientos anteriores se conservan y siguen contando para BR-37.
- Si era el **único** usuario con el rol de la etapa en el área, la jefatura no tiene a quién asignar (BR-41 exige el rol de la etapa). **Propuesta:** el administrador otorga el rol a otro usuario del área desde `SEGURIDAD`; el cambio queda en la bitácora (BR-63) y luego la jefatura reasigna.
- Los documentos `REGISTRADO` o devueltos al registrador cuyo registrador se desactiva no tienen una etapa ni una bandeja de área a la que volver (PA-03).

### 10.2 Área sin responsable

- **Área sin jefatura** (`jefe_usuario_id = null`): el aviso de `VENCIDO` va a la jefatura del área padre (BR-47). Si el área padre tampoco tiene jefe, o si el área no tiene padre, no hay destinatario (PA-04). Tampoco está definido quién reasigna en un área sin jefe (PA-04).
- **Área sin usuarios activos con el rol de la etapa:** nadie puede actuar. Se previene al configurar el flujo (advertencia de la sección 5.1) y, como **propuesta**, el job informa al administrador de las etapas con documentos y sin responsables activos. El documento sigue en su estado y el plazo sigue corriendo: el atraso queda reflejado en el SIG (PA-05).
- **Área desactivada** que figura en una etapa de una versión en uso: los documentos de esa versión no tienen cómo avanzar (PA-05).

### 10.3 Flujo modificado a mitad del trámite

- Por BR-31, el documento termina con la versión con que empezó (`documento.flujo_id`). Agregar, quitar o reordenar etapas, o cambiar plazos y umbrales en la versión nueva **no afecta** a los documentos en trámite.
- Las devoluciones, los reenvíos y la aplicabilidad de etapas adicionales se calculan siempre con las etapas y los umbrales de **la versión del documento**.
- Los documentos `REGISTRADO` aún no tienen versión: toman la vigente al enviarse.
- Un plazo modificado en la versión nueva solo rige para los documentos que entren a esa etapa con la versión nueva.

### 10.4 Tipo desactivado

- Un tipo desactivado no se ofrece para registros nuevos y los documentos existentes conservan su tipo (BR-23).
- Los documentos de ese tipo que están `EN_TRAMITE` o `DEVUELTO` **terminan su trámite** con su versión de flujo, que sigue existiendo.
- Los documentos `REGISTRADO` de un tipo desactivado **pueden enviarse** a trámite con el flujo vigente de su tipo (BR-23).
- Un tipo con documentos no se borra (BR-50); la desactivación queda en la bitácora (BR-63).

## 11. Puntos abiertos

Casos que las reglas v0.2 todavía no resuelven. Este documento propone una interpretación, pero cada punto requiere una decisión y, si corresponde, una nueva regla en [03-reglas-de-negocio.md](03-reglas-de-negocio.md).

| ID | Punto abierto | Propuesta de este documento |
| --- | --- | --- |
| PA-01 | `accion_permiso` incluye `ENVIAR`, `REENVIAR`, `REASIGNAR` y `ARCHIVAR`, pero ninguna regla fija su **módulo** (solo `ANULAR` está fijado en `TRAMITACION`, BR-51). Tampoco se dice si `ENVIAR` queda limitado al registrador o lo puede hacer cualquier usuario con el permiso, ni si `REASIGNAR` exige un permiso además de ser jefatura (BR-41). | Módulo `TRAMITACION` para las cuatro; `ENVIAR` para cualquier usuario con el permiso sobre el tipo o la categoría; `REASIGNAR` exige ser jefatura **y** tener el permiso. Debe alinearse con [06-seguridad-rbac.md](06-seguridad-rbac.md). |
| PA-02 | Devolución **al registrador**: BR-48 reinicia el plazo «de la etapa en la que entra», pero el registrador no ocupa una etapa. No se define `etapa_actual_id`, plazo ni semáforo mientras el documento está con él. Además, `movimiento.etapa_id` solo puede ser null en `REGISTRAR`, `ARCHIVAR` y `ANULAR`, así que no está claro qué etapa registra el `REENVIAR` del registrador. | `etapa_actual_id`, plazo y `semaforo` en null mientras está con el registrador; el `REENVIAR` registra como `etapa_id` la primera etapa aplicable, en la que entra, con `duracion_etapa_seg` null. |
| PA-03 | BR-41 devuelve los documentos de un usuario desactivado «a la bandeja del área», pero un documento `REGISTRADO` o devuelto al registrador no tiene etapa ni área de bandeja. | Dejarlos a cargo de los usuarios del área de origen (`area_origen_id`) con `REGISTRO · EDITAR` (BR-52). |
| PA-04 | BR-47 manda el aviso `VENCIDO` a la jefatura del área padre si el área no tiene jefe, pero no dice qué pasa si el padre tampoco lo tiene. BR-41 no dice quién asigna o reasigna en un área sin jefe. | Subir por `area_padre_id` hasta encontrar una jefatura; la misma jefatura puede reasignar. |
| PA-05 | No hay regla para una etapa sin usuarios activos con su rol ni para un área desactivada que figura en una versión de flujo en uso. | Advertencia al configurar y aviso del job al administrador (secciones 5.1 y 10.2). |
| PA-06 | BR-35 dice que al reenviar el documento entra en la etapa de destino, y BR-38 que el umbral se reevalúa al reenviar. Si la etapa de destino es una etapa adicional y el monto corregido ya no alcanza el umbral, las dos reglas chocan. | La etapa adicional se salta y el documento entra en la siguiente etapa aplicable. |
| PA-07 | BR-81 impide **enviar** un documento sin tipo de cambio, pero no dice qué pasa al **reenviar** si durante la devolución se cambió la moneda a una sin tipo de cambio. | Aplicar la misma condición al reenviar (T7). |
| PA-08 | El modelo conserva `documento.motivo_anulacion` (texto) además de `movimiento.motivo_id` y `movimiento.comentario`, y no define qué se guarda en esa columna. | Guardar en `motivo_anulacion` el comentario de la anulación, como copia de consulta rápida. |

## Historial del documento

| Versión | Fecha | Cambios |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Versión inicial |
| 0.2 | 2026-12-06 | Alineado con 03 y 04 v0.2: acción `REASIGNAR` y responsable asignado, devolución al registrador, reenvío a la etapa de destino con nueva pasada, segregación por pasada, umbral con ≥ y etapa adicional que se salta, catálogo de motivos, archivar con permiso, anular sin `FINALIZADO`, destinatarios de avisos y notificaciones de cierre, plazo al final del N-ésimo día hábil con `floor(N × %)` y zona horaria de la organización, tipo de cambio de la fecha de registro. «Vacíos pendientes» pasa a «Puntos abiertos» y solo conserva lo no resuelto |
